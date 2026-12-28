// One authenticated Upper ESP32 socket: bounded API RPC + low-latency PCM.
// The dashboard uses its own browser socket. No second TLS connection on Upper.
import { createHash, timingSafeEqual } from 'node:crypto'
import { WebSocketServer } from 'ws'

export const DEVICE_API = new Set([
  'POST /api/sensors', 'POST /api/hazards', 'POST /api/rfid/scan',
  'POST /api/network/device/status', 'GET /api/network/device/command',
  'POST /api/network/device/result',
])
const FRAME = 640, MAX_RPC_IN = 8192, MAX_RPC_OUT = 2048, MAX_BACKLOG = 6400
// TCP and browser scheduling can deliver many 20 ms frames together. Allow
// up to 800 ms of arrival jitter, not 800 ms of extra relay buffering.
// Healthy speech averages 50 frames/s. Enforce a separate hard ingress cap.
const AUDIO_BURST = 40, AUDIO_RATE = 0.060
const INGRESS_BURST = 64, INGRESS_RATE = 0.080
const same = (a,b) => timingSafeEqual(createHash('sha256').update(a).digest(),createHash('sha256').update(b).digest())
const tokenValid = t => typeof t === 'string' && /^[a-f0-9]{64}$/.test(t)

export function installLiveTalk(server, {
  deviceToken, authenticateSpeaker, reauthorizeSpeaker = null, browserOrigins, dispatch, clock = Date.now,
}) {
  if (!tokenValid(deviceToken) || typeof authenticateSpeaker !== 'function' ||
      typeof dispatch !== 'function' || !browserOrigins?.length) throw Error('Invalid LiveTalk configuration')
  const origins = new Set(browserOrigins)
  const wss = new WebSocketServer({ noServer:true, maxPayload:MAX_RPC_IN+128, perMessageDeflate:false })
  const peers = new Map()
  let device=null, speaker=null, phase='idle', session=0, started=0, lastFrame=0
  let rateTime=0, allowance=AUDIO_BURST, gain=50, lastGainAt=0, pendingGain=null
  let received=0, forwarded=0, rateDropped=0, maxGap=0
  function send(ws, msg, audio=false) {
    if (!ws || ws.readyState!==1) return false
    // Never build a long queue of stale voice; keep the API channel available.
    if (audio && ws.bufferedAmount > MAX_BACKLOG) return false
    if (ws.bufferedAmount > MAX_BACKLOG*3) { ws.terminate(); return false }
    try { ws.send(msg,{binary:Buffer.isBuffer(msg)},e=>{if(e)ws.terminate()}); return true }
    catch { ws.terminate(); return false }
  }
  function stop(reason='STOPPED',cause=reason) {
    if (phase==='idle') return
    // Only fixed internal reason labels and metrics; no tokens, audio or user data.
    console.info('[LiveTalk] stop',JSON.stringify({session,phase,reason,cause,
      received,forwarded,rateDropped,maxGapMs:maxGap,
      lastFrameGapMs:phase==='live'?Math.max(0,clock()-lastFrame):null}))
    phase='idle';send(device,'STOP '+session);send(speaker,reason)
  }
  function detach(ws,cause='socket-closed') {
    if (!peers.delete(ws)) return
    if (ws===speaker) { speaker=null;pendingGain=null;stop('STOPPED',cause) }
    if (ws===device) { device=null;stop('DEVICE_OFFLINE',cause);send(speaker,'DEVICE_OFFLINE') }
  }
  function reject(ws,reason) {
    console.info('[LiveTalk] reject',JSON.stringify({role:peers.get(ws)?.role||'pending',reason}))
    detach(ws,'rejected: '+reason);ws.close(1008,reason)
  }
  function acknowledgeDevice(ws, message) {
    const m=/^(READY|BLOCKED|IDLE) ([1-9][0-9]{0,9})$/.exec(message)
    if(!m) return false
    if(Number(m[2])!==session || phase==='idle')return true
    if(m[1]==='READY' && phase==='starting'){
      phase='live';started=lastFrame=rateTime=clock();allowance=AUDIO_BURST;send(speaker,'STARTED')
    } else if(m[1]==='BLOCKED') stop('BLOCKED')
    else if(m[1]==='IDLE') stop('STOPPED','device-idle')
    return true
  }
  async function rpc(ws,p,msg) {
    const line=msg.indexOf('\n')
    if(line<0 || line>120)return reject(ws,'Invalid request')
    const m=/^REQ ([1-9][0-9]{0,9}) (GET|POST) (\/api\/[a-z/]+)$/.exec(msg.slice(0,line))
    if(!m || !DEVICE_API.has(m[2]+' '+m[3]))return reject(ws,'Forbidden route')
    if(p.busy)return send(ws,'RES '+m[1]+' 409\n{}')
    const raw=msg.slice(line+1)
    if(Buffer.byteLength(raw)>MAX_RPC_IN || (m[2]==='GET' && raw.length))return reject(ws,'Invalid request body')
    let body
    try {
      body=m[2]==='POST'?JSON.parse(raw):undefined
      if(body!==undefined && (!body || typeof body!=='object' || Array.isArray(body)))throw Error()
    } catch {return send(ws,'RES '+m[1]+' 400\n{}')}
    p.busy=true
    try {
      const result=await dispatch(m[2],m[3],body)
      if(!Number.isInteger(result.status)||result.status<100||result.status>599)throw Error()
      let data=typeof result.body==='string'?result.body:JSON.stringify(result.body??{})
      let status=result.status
      if(Buffer.byteLength(data)>MAX_RPC_OUT){data='{}';status=502}
      if(peers.get(ws)===p)send(ws,'RES '+m[1]+' '+status+'\n'+data)
    }catch{
      if(peers.get(ws)===p)send(ws,'RES '+m[1]+' 502\n{}')
    }finally{p.busy=false}
  }
  function applyGain(nextGain) {
    lastGainAt=clock();gain=nextGain
    if(phase!=='idle')send(device,'GAIN '+session+' '+gain)
    send(speaker,'VOLUME '+gain)
  }
  // The owner lookup is asynchronous in V7. No audio or RPC is accepted
  // until the role is authenticated; a late DB result cannot revive a socket.
  async function refreshSpeaker(ws, p) {
    if (!reauthorizeSpeaker) return true
    try { return Boolean(await reauthorizeSpeaker(p.auth)) }
    catch { return false }
  }
  function beginStart(ws, p, command) {
    if (speaker !== ws || peers.get(ws) !== p || phase !== 'idle') return
    if (clock() >= p.expiresAt) return reject(ws, 'Authentication expired')
    if (!device) return send(ws, 'DEVICE_OFFLINE')
    pendingGain=null
    if(command[1]!==undefined)gain=Number(command[1])
    phase='starting';started=clock();session=(session%2147483647)+1
    received=forwarded=rateDropped=maxGap=0
    lastGainAt=clock()
    send(ws,'VOLUME '+gain)
    if(!send(device,'START '+session+' '+gain))stop('DEVICE_OFFLINE')
  }
  function receive(ws,data,binary) {
    const p=peers.get(ws);if(!p)return
    if(binary){
      if(ws!==speaker || clock()>=p.expiresAt || data.length!==FRAME)return reject(ws,'Invalid audio')
      const now=clock()
      // An independent, per-peer hard cap rejects sustained flooding, even
      // before START. Modest excess at the playback rate is dropped safely.
      p.ingress=Math.min(INGRESS_BURST,p.ingress+Math.max(0,now-p.ingressAt)*INGRESS_RATE)
      p.ingressAt=now
      if(p.ingress<1)return reject(ws,'Audio rate exceeded')
      p.ingress--
      // A few in-flight frames can arrive after a local warning blocked the
      // session. Discard them instead of forwarding or losing the reason.
      if(phase!=='live')return
      received++
      maxGap=Math.max(maxGap,Math.max(0,now-lastFrame))
      lastFrame=now
      allowance=Math.min(AUDIO_BURST,allowance+Math.max(0,now-rateTime)*AUDIO_RATE);rateTime=now
      if(allowance<1){rateDropped++;return}
      allowance--
      if(!send(device,Buffer.from(data),true))stop('TIMEOUT','device-backpressure')
      else forwarded++
      return
    }
    const msg=String(data)
    if(!p.role){
      if(p.authenticating || clock()>p.deadline || msg.length>4096)return reject(ws,'Authentication required')
      if(!p.origin && msg.startsWith('AUTH DEVICE ') && same(msg.slice(12),deviceToken)){
        if(device)return reject(ws,'Device already connected')
        p.role='device';device=ws;send(ws,'AUTH_OK');send(speaker,'DEVICE_ONLINE');return
      }
      if(origins.has(p.origin)&&msg.startsWith('AUTH SPEAKER ')){
        p.authenticating=true
        void Promise.resolve().then(()=>authenticateSpeaker(msg.slice(13))).then(auth=>{
          if(peers.get(ws)!==p)return
          if(clock()>p.deadline || !auth || !Number.isFinite(auth.expiresAt) || auth.expiresAt<=clock())
            return reject(ws,'Authentication failed')
          if(speaker)return reject(ws,'Speaker already connected')
          p.auth=auth;p.role='speaker';p.expiresAt=auth.expiresAt;p.validatedAt=clock();speaker=ws
          send(ws,'AUTH_OK');send(ws,device?'DEVICE_ONLINE':'DEVICE_OFFLINE');send(ws,'VOLUME '+gain)
        }).catch(()=>{if(peers.get(ws)===p)reject(ws,'Authentication failed')})
        return
      }
      return reject(ws,'Authentication failed')
    }
    if(ws===device){
      if(msg.startsWith('REQ ')){void rpc(ws,p,msg);return}
      if(acknowledgeDevice(ws,msg))return
      return reject(ws,'Invalid device message')
    }
    if(ws===speaker){
      if(clock()>=p.expiresAt)return reject(ws,'Authentication expired')
      const startCommand=/^START(?: (100|[0-9]{1,2}))?$/.exec(msg)
      if(startCommand){
        if(!device)return send(ws,'DEVICE_OFFLINE')
        if(phase!=='idle')return
        // Recheck assignment after a possibly long browser microphone prompt.
        // STOP/disconnect during lookup invalidates this pending request.
        if(!reauthorizeSpeaker){beginStart(ws,p,startCommand);return}
        if(p.pendingStart)return
        const attempt={at:clock()}
        p.pendingStart=attempt
        void refreshSpeaker(ws,p).then(ok=>{
          if(peers.get(ws)!==p || p.pendingStart!==attempt)return
          p.pendingStart=null
          if(!ok)return reject(ws,'Robot access unavailable')
          p.validatedAt=clock()
          beginStart(ws,p,startCommand)
        })
      }else if(msg==='STOP'){
        p.pendingStart=null
        if(phase==='idle')send(ws,'STOPPED');else stop('STOPPED','speaker-request')
      }else if(/^VOLUME (?:100|[0-9]{1,2})$/.test(msg)){
        const nextGain=Number(msg.slice(7))
        // Coalesce rapid updates while keeping the last requested position.
        // This bounds device traffic without silently losing the final value.
        if(clock()-lastGainAt<80){pendingGain=nextGain;send(ws,'VOLUME_PENDING '+nextGain);return}
        pendingGain=null;applyGain(nextGain)
      }else reject(ws,'Invalid command')
    }
  }
  const upgrade=(req,socket,head)=>{
    if(req.url!=='/api/livetalk/socket'){socket.destroy();return}
    const origin=req.headers.origin||''
    if((origin && !origins.has(origin)) || peers.size>=12){socket.destroy();return}
    wss.handleUpgrade(req,socket,head,ws=>{
      peers.set(ws,{role:null,origin,deadline:clock()+5000,alive:true,busy:false,ingress:INGRESS_BURST,ingressAt:clock()})
      ws.on('message', (data,binary)=>receive(ws,data,binary))
      ws.on('pong',()=>{const p=peers.get(ws);if(p)p.alive=true})
      ws.on('close',code=>detach(ws,'socket-close-'+code));ws.on('error',()=>detach(ws,'socket-error'))
    })
  }
  server.on('upgrade',upgrade)
  const tick=setInterval(()=>{
    const now=clock()
    for(const [ws,p] of peers){
      if(!p.role&&now>p.deadline)reject(ws,'Authentication timeout')
      if(p.role==='speaker'){
        if(now>=p.expiresAt){reject(ws,'Authentication expired');continue}
        if(p.pendingStart&&now-p.pendingStart.at>4000){reject(ws,'Authorization timeout');continue}
        if(reauthorizeSpeaker&&now-p.validatedAt>=3000){
          if(p.rechecking){
            if(now-p.validatedAt>=6000)reject(ws,'Authorization timeout')
          } else {
            p.rechecking=true
            void refreshSpeaker(ws,p).then(ok=>{
              if(peers.get(ws)!==p)return
              p.rechecking=false
              if(!ok)return reject(ws,'Robot access unavailable')
              p.validatedAt=clock()
            })
          }
        }
      }
    }
    if(speaker&&pendingGain!==null&&now-lastGainAt>=80){const next=pendingGain;pendingGain=null;applyGain(next)}
    if(phase==='starting'&&now-started>3000)stop('DEVICE_TIMEOUT')
    if(phase==='live'&&now-lastFrame>1200)stop('TIMEOUT','relay-frame-idle')
    else if(phase==='live'&&now-started>300000)stop('TIMEOUT','session-limit')
  },100);tick.unref()
  const heart=setInterval(()=>{
    for(const [ws,p] of peers){
      if(!p.alive){detach(ws,'heartbeat-timeout');ws.terminate();continue}
      p.alive=false;try{ws.ping()}catch{detach(ws,'heartbeat-error');ws.terminate()}
    }
  },10000);heart.unref()
  return {close(){clearInterval(tick);clearInterval(heart);server.off('upgrade',upgrade);for(const ws of peers.keys())ws.terminate();peers.clear();wss.close()}}
}

// Local loopback calls invoke the existing Express routes and device-auth
// middleware. Fixed allowlist and fixed loopback destination prevent proxying
// arbitrary URLs, browser auth, admin endpoints, or arbitrary HTTP methods.
export function createLocalDispatcher(port,deviceKey){
  if(typeof deviceKey!=='string'||!deviceKey)throw Error('Missing device API key')
  const n=Number(port)
  if(!Number.isInteger(n)||n<1||n>65535)throw Error('Invalid port')
  return async(method,path,body)=>{
    if(!DEVICE_API.has(method+' '+path))throw Error('Forbidden route')
    const response=await fetch('http://127.0.0.1:'+n+path,{
      method,redirect:'error',signal:AbortSignal.timeout(4500),
      headers:{'x-device-key':deviceKey,'content-type':'application/json'},
      ...(method==='POST'?{body:JSON.stringify(body)}:{})
    })
    let size=0;const chunks=[]
    for await(const chunk of response.body??[]){
      size+=chunk.length;if(size>MAX_RPC_OUT)throw Error('Oversize API response')
      chunks.push(Buffer.from(chunk))
    }
    return {status:response.status,body:Buffer.concat(chunks).toString('utf8')}
  }
}
