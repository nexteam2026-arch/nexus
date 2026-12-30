// LiveTalk browser transport. A fresh speaker socket is opened only on a
// deliberate microphone click and closed on stop, navigation or backgrounding.
// Never put auth tokens in URLs, logs, bundled environment variables or audio.
const FRAME_BYTES=640, MAX_BUFFERED=6400
const HEARTBEAT_INTERVAL=5000, HEARTBEAT_TIMEOUT=10000
const closeMessages=new Map([
  ['Speaker already connected','LiveTalk is already in use or clearing a previous connection. Try again shortly.'],
  ['Speaker session expired','LiveTalk session expired. Tap to reconnect.'],
  ['Authentication expired','Your sign-in expired. Sign in again.'],
  ['Robot access unavailable','Robot access is no longer available.'],
  ['Authorization timeout','Robot authorization timed out. Try again.'],
  ['Audio rate exceeded','Voice transport overloaded. Tap to retry.'],
])
const initial={phase:'idle',message:'Tap to speak through NEXUS.',level:0,volume:50}

export class LiveTalkClient {
  constructor({apiUrl,workletUrl,getToken,onChange,platform=globalThis}){
    this.apiUrl=apiUrl;this.workletUrl=workletUrl;this.getToken=getToken
    this.onChange=onChange;this.p=platform;this.state={...initial}
    this.generation=0;this.ws=null;this.ctx=null;this.stream=null
    this.source=null;this.node=null;this.timer=null;this.volumeTimer=null
    this.disposed=false;this.authenticated=false;this.online=false
    this.micStarting=false
    this.leaseSupported=false;this.heartbeatTimer=null;this.awaitingPong=false
  }
  update(patch){
    this.state={...this.state,...patch}
    if(!this.disposed)this.onChange({...this.state})
  }
  clearTimer(){if(this.timer!==null){this.p.clearTimeout(this.timer);this.timer=null}}
  deadline(generation,ms,message){
    this.clearTimer()
    this.timer=this.p.setTimeout(()=>{if(this.generation===generation)this.stop(message)},ms)
  }
  send(value){if(this.ws?.readyState!==1)return false;try{this.ws.send(value);return true}catch{return false}}
  clearHeartbeat(){
    if(this.heartbeatTimer!==null)this.p.clearTimeout(this.heartbeatTimer)
    this.heartbeatTimer=null;this.awaitingPong=false
  }
  scheduleHeartbeat(generation){
    this.clearHeartbeat()
    if(!this.leaseSupported||!this.authenticated)return
    this.heartbeatTimer=this.p.setTimeout(()=>{
      if(this.generation!==generation||!this.authenticated)return
      this.heartbeatTimer=null
      this.awaitingPong=true
      if(!this.send('PING')){this.stop('Connection lost. Tap to reconnect.');return}
      this.heartbeatTimer=this.p.setTimeout(()=>{
        if(this.generation===generation&&this.awaitingPong)this.stop('LiveTalk connection timed out. Tap to reconnect.')
      },HEARTBEAT_TIMEOUT)
    },HEARTBEAT_INTERVAL)
  }
  setVolume(value){
    const gain=Math.max(0,Math.min(100,Math.round(Number(value))))
    if(!Number.isFinite(gain))return
    this.update({volume:gain})
    if(this.volumeTimer!==null)this.p.clearTimeout(this.volumeTimer)
    // When actively speaking, debounce rapid slider drags and transmit the
    // latest value rather than flooding the relay.
    if(['live','starting'].includes(this.state.phase)){
      const generation=this.generation
      this.volumeTimer=this.p.setTimeout(()=>{
        this.volumeTimer=null
        if(this.generation===generation && ['live','starting'].includes(this.state.phase)){
          if(!this.send('VOLUME '+this.state.volume))this.stop('Connection lost.')
        }
      },150)
    }
  }
  start(){
    if(this.disposed||this.state.phase!=='idle')return
    const token=this.getToken()
    if(!token){this.update({message:'Please sign in again.'});return}
    if(!this.p.isSecureContext || !this.p.navigator?.mediaDevices?.getUserMedia){
      this.update({message:'Microphone access requires HTTPS and a supported browser.'});return
    }
    let url
    try{
      url=new URL(this.apiUrl)
      if(url.protocol!=='https:'||url.username||url.password)throw Error()
      url.protocol='wss:';url.pathname='/api/livetalk/socket';url.search='';url.hash=''
    }catch{this.update({message:'LiveTalk requires the configured secure NEXUS backend.'});return}
    const generation=++this.generation
    this.authenticated=false;this.online=false;this.micStarting=false;this.leaseSupported=false
    this.clearHeartbeat()
    this.update({phase:'connecting',message:'Connecting to NEXUS…',level:0})
    try{
      // Create/resume AudioContext synchronously in the user click to preserve
      // mobile browser user activation. No microphone is acquired yet.
      const AudioContext=this.p.AudioContext||this.p.webkitAudioContext
      if(!AudioContext||!this.p.AudioWorkletNode)throw Error('Audio worklets unavailable')
      const ctx=new AudioContext()
      this.ctx=ctx
      Promise.resolve(ctx.resume()).catch(()=>{
        if(this.generation===generation)this.stop('Could not enable microphone audio.')
      })
      const ws=new this.p.WebSocket(url.href)
      this.ws=ws
      this.deadline(generation,15000,'NEXUS connection timed out. Try again.')
      ws.onopen=()=>{
        if(this.generation!==generation)return
        if(!this.send('AUTH SPEAKER '+token))this.stop('Connection failed.')
      }
      ws.onmessage=event=>{
        if(this.generation!==generation||typeof event.data!=='string')return
        const msg=event.data
        if(msg==='AUTH_OK'){this.authenticated=true;return}
        // Capability negotiation preserves compatibility if the backend is
        // rolled back to V8. Never send new commands to an old relay.
        if(msg==='CAPS HEARTBEAT_V1'&&this.authenticated){
          if(!this.leaseSupported){this.leaseSupported=true;this.scheduleHeartbeat(generation)}
          return
        }
        if(msg==='PONG'&&this.leaseSupported&&this.awaitingPong){
          this.scheduleHeartbeat(generation);return
        }
        if(msg==='DEVICE_ONLINE'){
          this.online=true
          if(this.authenticated&&!this.micStarting&&this.state.phase==='connecting'){
            this.micStarting=true;void this.prepareMic(generation,ctx)
          }
          return
        }
        if(msg==='DEVICE_OFFLINE'){this.stop('NEXUS is offline.');return}
        if(msg==='STARTED'&&this.state.phase==='starting'){
          this.clearTimer()
          this.update({phase:'live',message:'Broadcasting · tap to stop.'});return
        }
        if(msg==='BLOCKED'){this.stop('Warning audio has priority. Tap again after it finishes.');return}
        if(msg==='STOPPED'){this.stop('Broadcast stopped.');return}
        if(msg==='TIMEOUT'||msg==='DEVICE_TIMEOUT'){this.stop('Voice session timed out. Tap to retry.');return}
        // VOLUME acknowledgements never overwrite the user's newer slider
        // selection; current gain travels with START and debounced updates.
      }
      ws.onerror=()=>{if(this.generation===generation)this.stop('Secure connection failed. Try again.')}
      ws.onclose=event=>{
        if(this.generation!==generation)return
        // Only display recognized protocol reasons, never arbitrary text.
        this.stop(closeMessages.get(event?.reason)||
          (this.authenticated?'Connection closed. Tap to reconnect.':'LiveTalk access unavailable. Sign in or try again.'))
      }
    }catch{this.stop('This browser could not start LiveTalk.')}
  }
  async prepareMic(generation,ctx){
    this.update({phase:'permission',message:'Allow microphone access…'})
    this.deadline(generation,30000,'Microphone request timed out.')
    try{
      const stream=await this.p.navigator.mediaDevices.getUserMedia({
        audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}
      })
      if(this.generation!==generation){stream.getTracks().forEach(t=>t.stop());return}
      this.stream=stream
      for(const t of stream.getTracks())t.onended=()=>{if(this.generation===generation)this.stop('Microphone disconnected.')}
      await ctx.audioWorklet.addModule(this.workletUrl)
      if(this.generation!==generation)return
      await ctx.resume()
      if(this.generation!==generation)return
      this.source=ctx.createMediaStreamSource(stream)
      this.node=new this.p.AudioWorkletNode(ctx,'pcm16-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]})
      this.node.port.onmessage=({data})=>{
        if(this.generation!==generation||this.state.phase!=='live')return
        if(!data?.pcm||data.pcm.byteLength!==FRAME_BYTES)return
        if(this.ws?.readyState!==1||this.ws.bufferedAmount>MAX_BUFFERED){
          this.stop('Connection too slow. Broadcast stopped.');return
        }
        if(!this.send(data.pcm)){this.stop('Connection lost.');return}
        const level=Math.max(0,Math.min(100,Number(data.level||0)*350))
        this.update({level})
      }
      this.source.connect(this.node).connect(ctx.destination) // worklet output is silence
      this.update({phase:'starting',message:'Waiting for NEXUS…'})
      this.deadline(generation,5000,'NEXUS did not acknowledge the microphone.')
      if(!this.send('START '+this.state.volume))this.stop('Connection lost.')
    }catch(error){
      if(this.generation===generation)this.stop(error?.name==='NotAllowedError'?'Microphone permission denied.':'Microphone could not start.')
    }
  }
  stop(message='Broadcast stopped.'){
    ++this.generation;this.clearTimer();this.clearHeartbeat()
    if(this.volumeTimer!==null){this.p.clearTimeout(this.volumeTimer);this.volumeTimer=null}
    const ws=this.ws
    if(ws?.readyState===1&&this.authenticated){
      // RELEASE frees the server slot even if the TCP close handshake stalls
      // and also cancels pending permission/authorization. Legacy relay: STOP.
      try{
        if(this.leaseSupported)ws.send('RELEASE')
        else if(['live','starting'].includes(this.state.phase))ws.send('STOP')
      }catch{}
    }
    this.ws=null;this.authenticated=false;this.online=false;this.micStarting=false;this.leaseSupported=false
    if(this.node){this.node.port.onmessage=null;try{this.node.disconnect()}catch{};this.node=null}
    if(this.source){try{this.source.disconnect()}catch{};this.source=null}
    if(this.stream){for(const t of this.stream.getTracks()){t.onended=null;t.stop()}this.stream=null}
    if(this.ctx){try{Promise.resolve(this.ctx.close()).catch(()=>{})}catch{};this.ctx=null}
    if(ws){ws.onopen=ws.onmessage=ws.onerror=ws.onclose=null;try{ws.close(1000)}catch{}}
    this.update({phase:'idle',level:0,message})
  }
  dispose(){this.disposed=true;this.stop()}
}
