import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { installLiveTalk, createLocalDispatcher } from '../routes/liveTalkTransport.js'

const dt='a'.repeat(64), st='b'.repeat(64), origin='https://test.example'
async function setup(t,{clock=Date.now,authenticateSpeaker,reauthorizeSpeaker,liveness,dispatch}={}){
  const calls=[]
  const server=http.createServer((req,res)=>{
    const chunks=[];req.on('data',b=>chunks.push(b));req.on('end',()=>{
      assert.equal(req.headers['x-device-key'],'test-api-key')
      calls.push({method:req.method,path:req.url,body:Buffer.concat(chunks).toString()})
      res.setHeader('Content-Type','application/json')
      if(req.url==='/api/network/device/command')res.end('{"command":null}')
      else if(req.url==='/api/rfid/scan'){res.statusCode=201;res.end('{"success":true}')}
      else res.end('{"success":true}')
    })
  })
  server.listen(0,'127.0.0.1');await once(server,'listening')
  const port=server.address().port
  const relay=installLiveTalk(server,{
    deviceToken:dt,browserOrigins:[origin],clock,
    authenticateSpeaker:authenticateSpeaker || (token=>token===st?{expiresAt:clock()+60000}:null),
    reauthorizeSpeaker,liveness,
    dispatch:dispatch||createLocalDispatcher(port,'test-api-key')
  })
  const sockets=[]
  t.after(async()=>{for(const s of sockets)s.terminate();relay.close();await new Promise(r=>server.close(r))})
  async function connect(role,token=role==='DEVICE'?dt:st,from=role==='SPEAKER'?origin:undefined,options={}){
    let ws=new WebSocket('ws://127.0.0.1:'+port+'/api/livetalk/socket',{...(from?{origin:from}:{}),...options})
    sockets.push(ws)
    const messages=[]
    ws.on('message',(data,binary)=>messages.push(binary?Buffer.from(data):String(data)))
    await once(ws,'open')
    ws.send('AUTH '+role+' '+token)
    return {ws,messages}
  }
  return {connect,calls}
}
async function until(fn,timeout=2500){
  const end=Date.now()+timeout
  while(Date.now()<end){let result=fn();if(result)return result;await new Promise(r=>setTimeout(r,5))}
  throw Error('Timed out waiting for message')
}
const has=(p,x)=>until(()=>p.messages.includes(x))
test('one device socket handles exact API methods and PCM while speech is live',async t=>{
  // Use controlled time to avoid depending on the speed of the CI machine.
  let now=Date.now()
  const {connect,calls}=await setup(t,{clock:()=>now})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('VOLUME 73');await has(b,'VOLUME 73')
  b.ws.send('START')
  await has(d,'START 1 73');d.ws.send('READY 1');await has(b,'STARTED')
  b.ws.send(Buffer.alloc(640,0x55))
  const audio=await until(()=>d.messages.find(Buffer.isBuffer))
  assert.deepEqual(audio,Buffer.alloc(640,0x55))
  d.ws.send('REQ 1 POST /api/sensors\n{"gas":80,"flame":false}')
  await has(d,'RES 1 200\n{"success":true}')
  d.ws.send('REQ 2 GET /api/network/device/command\n')
  await has(d,'RES 2 200\n{"command":null}')
  d.ws.send('REQ 3 POST /api/rfid/scan\n{"uid":"TEST"}')
  await has(d,'RES 3 201\n{"success":true}')
  assert.deepEqual(calls.map(c=>c.path),['/api/sensors','/api/network/device/command','/api/rfid/scan'])
  now+=100 // explicitly pass the relay's 80 ms volume rate limit
  b.ws.send('VOLUME 20');await has(d,'GAIN 1 20');await has(b,'VOLUME 20')
  d.ws.send('BLOCKED 1');await has(b,'BLOCKED');await has(d,'STOP 1')
  d.ws.send('REQ 4 POST /api/hazards\n{"eventId":"test"}')
  await has(d,'RES 4 200\n{"success":true}')
  assert.equal(calls.length,4)
})
test('reject wrong tokens, browser device authentication, and unauthorized API routes',async t=>{
  const {connect,calls}=await setup(t)
  const bad=await connect('SPEAKER','c'.repeat(64))
  await once(bad.ws,'close');assert.ok(!bad.messages.includes('AUTH_OK'))
  const browserDevice=await connect('DEVICE',dt,origin)
  await once(browserDevice.ws,'close');assert.ok(!browserDevice.messages.includes('AUTH_OK'))
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  d.ws.send('REQ 1 POST /api/auth/login\n{}')
  await once(d.ws,'close');assert.equal(calls.length,0)
})
test('speaker cannot use API RPC; only one speaker and device allowed',async t=>{
  const {connect,calls}=await setup(t)
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'AUTH_OK')
  const dup=await connect('DEVICE');await once(dup.ws,'close')
  const dup2=await connect('SPEAKER');await once(dup2.ws,'close')
  b.ws.send('REQ 1 POST /api/sensors\n{}');await once(b.ws,'close')
  assert.equal(calls.length,0)
  d.ws.send('REQ 2 POST /api/sensors\n{}');await has(d,'RES 2 200\n{"success":true}')
})
test('speaker disconnect and idle timeout stop live audio without closing device API',async t=>{
  const {connect}=await setup(t)
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  let b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50');d.ws.send('READY 1');await has(b,'STARTED')
  b.ws.close();await has(d,'STOP 1')
  b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 2 50');d.ws.send('READY 2');await has(b,'STARTED')
  await has(b,'TIMEOUT');await has(d,'STOP 2')
  d.ws.send('REQ 1 GET /api/network/device/command\n');await has(d,'RES 1 200\n{"command":null}')
})
test('invalid PCM frame closes speaker, then device API still works',async t=>{
  const {connect}=await setup(t)
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50');d.ws.send('READY 1');await has(b,'STARTED')
  b.ws.send(Buffer.alloc(100));await once(b.ws,'close');await has(d,'STOP 1')
  d.ws.send('REQ 1 GET /api/network/device/command\n');await has(d,'RES 1 200\n{"command":null}')
})

test('desired initial gain begins with START, including mute, and keeps legacy START support',async t=>{
  const {connect}=await setup(t)
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START 0');await has(d,'START 1 0');await has(b,'VOLUME 0')
  d.ws.send('READY 1');await has(b,'STARTED');b.ws.send('STOP');await has(d,'STOP 1')
  b.ws.send('START 100');await has(d,'START 2 100');await has(b,'VOLUME 100')
})
test('rapid slider changes coalesce to final gain; stale voice cannot play after blocked',async t=>{
  let now=Date.now()
  const {connect}=await setup(t,{clock:()=>now})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START 22');await has(d,'START 1 22');d.ws.send('READY 1');await has(b,'STARTED')
  b.ws.send('VOLUME 45');b.ws.send('VOLUME 68')
  await has(b,'VOLUME_PENDING 68');now+=100
  await has(d,'GAIN 1 68');assert.ok(!d.messages.includes('GAIN 1 45'))
  d.ws.send('BLOCKED 1');await has(b,'BLOCKED')
  b.ws.send(Buffer.alloc(640));b.ws.send('STOP');await has(b,'STOPPED')
  assert.equal(d.messages.filter(Buffer.isBuffer).length,0)
  assert.equal(d.ws.readyState,1)
})

test('async owner authentication denies unassigned accounts without touching device RPC',async t=>{
  const {connect,calls}=await setup(t,{authenticateSpeaker:async token=>{
    await new Promise(r=>setTimeout(r,25))
    return token===st ? {expiresAt:Date.now()+60000,robotId:'1'} : null
  }})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const wrong=await connect('SPEAKER','other-account')
  await once(wrong.ws,'close')
  assert.ok(!wrong.messages.includes('AUTH_OK'))
  assert.ok(!wrong.messages.includes('DEVICE_ONLINE'))
  const good=await connect('SPEAKER');await has(good,'DEVICE_ONLINE')
  d.ws.send('REQ 1 POST /api/sensors\n{}');await has(d,'RES 1 200\n{"success":true}')
  assert.equal(calls.length,1)
})
test('authorization revoked after login prevents START and preserves device socket',async t=>{
  const {connect}=await setup(t,{reauthorizeSpeaker:async()=>false})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START 30');await once(b.ws,'close')
  assert.equal(d.messages.some(x=>typeof x==='string'&&x.startsWith('START ')),false)
  assert.equal(d.ws.readyState,1)
})
test('STOP while async authorization is pending cannot cause a late broadcast',async t=>{
  let resolveCheck
  const {connect}=await setup(t,{reauthorizeSpeaker:()=>new Promise(r=>{resolveCheck=r})})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START 50');await until(()=>resolveCheck)
  b.ws.send('STOP');await has(b,'STOPPED')
  resolveCheck(true)
  await new Promise(r=>setTimeout(r,60))
  assert.equal(d.messages.some(x=>typeof x==='string'&&x.startsWith('START ')),false)
  assert.equal(d.ws.readyState,1)
})
test('periodic DB recheck stops live audio on revoked authorization',async t=>{
  let now=Date.now(), allowed=true
  const {connect}=await setup(t,{clock:()=>now,reauthorizeSpeaker:async()=>allowed})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(b,'STARTED')
  allowed=false
  // Keep audio timeout from firing before the authorization check.
  for(let i=0;i<4;i++){
    now+=800;b.ws.send(Buffer.alloc(640));await new Promise(r=>setTimeout(r,20))
  }
  await has(d,'STOP 1')
  await until(()=>b.ws.readyState===3)
  assert.equal(d.ws.readyState,1)
})


test('a delayed 640 ms burst of normal speech does not close the speaker',async t=>{
  let now=Date.now()
  const {connect}=await setup(t,{clock:()=>now})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(b,'STARTED')
  now+=640
  for(let i=0;i<32;i++)b.ws.send(Buffer.alloc(640,i))
  await until(()=>d.messages.filter(Buffer.isBuffer).length===32 || b.ws.readyState===3)
  assert.equal(b.ws.readyState,1)
  assert.equal(d.messages.filter(Buffer.isBuffer).length,32)
  now+=20;b.ws.send(Buffer.alloc(640,32))
  await until(()=>d.messages.filter(Buffer.isBuffer).length===33)
  d.ws.send('REQ 1 GET /api/network/device/command\n')
  await has(d,'RES 1 200\n{"command":null}')
  b.ws.send('STOP');await has(d,'STOP 1')
})


test('moderate burst overflow drops excess rather than ending speech, and flooding still closes only speaker',async t=>{
  let now=Date.now()
  const {connect}=await setup(t,{clock:()=>now})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(b,'STARTED')
  now+=800
  for(let i=0;i<45;i++)b.ws.send(Buffer.alloc(640,i))
  await until(()=>d.messages.filter(Buffer.isBuffer).length===40)
  assert.equal(b.ws.readyState,1)
  // Refill a little, then continue a normal 20 ms frame.
  now+=20;b.ws.send(Buffer.alloc(640,45))
  await until(()=>d.messages.filter(Buffer.isBuffer).length===41)
  // Repeated excessive frames without clock advancement trigger hard ingress cap.
  const closed=once(b.ws,'close')
  for(let i=0;i<80;i++)b.ws.send(Buffer.alloc(640))
  const [code,reason]=await closed
  assert.equal(code,1008);assert.equal(String(reason),'Audio rate exceeded')
  await has(d,'STOP 1')
  d.ws.send('REQ 1 GET /api/network/device/command\n')
  await has(d,'RES 1 200\n{"command":null}')
  assert.equal(d.ws.readyState,1)
})


const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
test('half-open device with mismatched pong expires; authenticated reconnect restores RPC without restart',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:500,pongTimeoutMs:350}})
  const dead=await connect('DEVICE',dt,undefined,{autoPong:false})
  await has(dead,'AUTH_OK')
  const badPongs=[]
  dead.ws.on('ping',payload=>{
    const wrong=Buffer.from(payload);wrong[0]^=1;badPongs.push(wrong);dead.ws.pong(wrong)
  })
  const speaker=await connect('SPEAKER');await has(speaker,'DEVICE_ONLINE')
  speaker.ws.send('START');await has(dead,'START 1 50')
  dead.ws.send('READY 1');await has(speaker,'STARTED')
  const closed=once(dead.ws,'close')
  const duplicate=await connect('DEVICE')
  const [code,reason]=await once(duplicate.ws,'close')
  assert.equal(code,1008);assert.equal(String(reason),'Device already connected')
  assert.equal(dead.ws.readyState,1)
  await closed;assert.ok(badPongs.length)
  await has(speaker,'DEVICE_OFFLINE')
  const recovered=await connect('DEVICE');await has(recovered,'AUTH_OK')
  recovered.ws.send('REQ 1 POST /api/sensors\n{"gas":42}')
  await has(recovered,'RES 1 200\n{"success":true}')
  recovered.ws.send('REQ 2 POST /api/rfid/scan\n{"uid":"TEST"}')
  await has(recovered,'RES 2 201\n{"success":true}')
  recovered.ws.send('REQ 3 POST /api/hazards\n{"eventId":"test"}')
  await has(recovered,'RES 3 200\n{"success":true}')
  recovered.ws.send('REQ 4 GET /api/network/device/command\n')
  await has(recovered,'RES 4 200\n{"command":null}')
  assert.equal(recovered.messages.some(x=>typeof x==='string'&&x.startsWith('START ')),false)
  assert.equal(recovered.messages.filter(Buffer.isBuffer).length,0)
})
test('valid and invalid duplicate credentials cannot replace healthy owners or interrupt active speech',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:120,pongTimeoutMs:500}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50');d.ws.send('READY 1');await has(b,'STARTED')
  const candidates=[
    ['DEVICE','c'.repeat(64),undefined],
    ['DEVICE',dt,origin],
    ['SPEAKER','wrong-user',origin],
    ['DEVICE',dt,undefined],
    ['SPEAKER',st,origin],
  ]
  for(const args of candidates){
    const c=await connect(...args);await once(c.ws,'close')
    assert.ok(!c.messages.includes('AUTH_OK'))
    assert.equal(d.ws.readyState,1);assert.equal(b.ws.readyState,1)
  }
  // Several matched native heartbeats, including incumbent probes.
  for(let i=0;i<5;i++){
    b.ws.send(Buffer.alloc(640,i));await sleep(100)
  }
  await until(()=>d.messages.filter(Buffer.isBuffer).length===5)
  assert.ok(!d.messages.includes('STOP 1'))
  d.ws.send('REQ 1 POST /api/network/device/status\n{"connected":true}')
  await has(d,'RES 1 200\n{"success":true}')
  b.ws.send('PING');await has(b,'PONG')
  b.ws.send('RELEASE');await has(d,'STOP 1')
})
test('native pongs alone cannot retain a device with no RPC; valid RPC renews the device lease',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:90,pongTimeoutMs:300,deviceIdleMs:550}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  let heartbeatCount=0;d.ws.on('ping',()=>heartbeatCount++)
  for(let i=1;i<=5;i++){
    d.ws.send('REQ '+i+' GET /api/network/device/command\n')
    await has(d,'RES '+i+' 200\n{"command":null}')
    await sleep(140)
  }
  assert.ok(heartbeatCount>=2);assert.equal(d.ws.readyState,1)
  await once(d.ws,'close')
  const recovered=await connect('DEVICE');await has(recovered,'AUTH_OK')
})
test('legacy abandoned permission and blocked speaker slots expire even if native pongs continue',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:100,pongTimeoutMs:350,speakerIdleMs:400,speakerReleaseMs:250}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const abandoned=await connect('SPEAKER');await has(abandoned,'DEVICE_ONLINE')
  const [,reason1]=await once(abandoned.ws,'close')
  assert.equal(String(reason1),'Speaker session expired')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('BLOCKED 1');await has(b,'BLOCKED');await has(d,'STOP 1')
  const [,reason2]=await once(b.ws,'close')
  assert.equal(String(reason2),'Speaker session expired')
  const next=await connect('SPEAKER');await has(next,'DEVICE_ONLINE')
  assert.equal(d.ws.readyState,1)
})
test('browser app heartbeat expiry terminates a stale live session despite native pongs and incoming PCM',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:90,pongTimeoutMs:350,speakerAppMs:450}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'CAPS HEARTBEAT_V1')
  b.ws.send('PING');await has(b,'PONG')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(b,'STARTED')
  // PING once, again later to establish a renewable lease, then no app PING.
  await sleep(220);b.ws.send('PING')
  await until(()=>b.messages.filter(x=>x==='PONG').length===2)
  const closed=once(b.ws,'close')
  for(let i=0;i<8&&b.ws.readyState===1;i++){
    b.ws.send(Buffer.alloc(640));await sleep(90)
  }
  const [,reason]=await closed
  assert.equal(String(reason),'Speaker session expired')
  await has(d,'STOP 1')
  const next=await connect('SPEAKER');await has(next,'DEVICE_ONLINE')
  assert.equal(d.ws.readyState,1)
  assert.ok(!d.messages.includes('START 2 50'))
})
test('RELEASE frees the slot before old TCP close; late close cannot remove new speaker',async t=>{
  const {connect}=await setup(t)
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const old=await connect('SPEAKER');await has(old,'DEVICE_ONLINE')
  old.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(old,'STARTED')
  const oldClosed=once(old.ws,'close')
  old.ws.pause()
  old.ws.send('RELEASE');await has(d,'STOP 1')
  const fresh=await connect('SPEAKER');await has(fresh,'DEVICE_ONLINE')
  fresh.ws.send('START 30');await has(d,'START 2 30')
  d.ws.send('READY 2');await has(fresh,'STARTED')
  old.ws.resume();await oldClosed
  fresh.ws.send(Buffer.alloc(640,0x24))
  assert.deepEqual(await until(()=>d.messages.find(Buffer.isBuffer)),Buffer.alloc(640,0x24))
  assert.equal(fresh.ws.readyState,1)
  fresh.ws.send('RELEASE');await has(d,'STOP 2')
})
test('released speaker pending DB authorization cannot start on a replacement connection',async t=>{
  let resolveCheck
  const {connect}=await setup(t,{reauthorizeSpeaker:()=>new Promise(r=>resolveCheck=r)})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const old=await connect('SPEAKER');await has(old,'DEVICE_ONLINE')
  old.ws.send('START');await until(()=>resolveCheck)
  const closed=once(old.ws,'close');old.ws.send('RELEASE');await closed
  const fresh=await connect('SPEAKER');await has(fresh,'DEVICE_ONLINE')
  resolveCheck(true);await sleep(80)
  assert.equal(d.messages.some(x=>typeof x==='string'&&x.startsWith('START ')),false)
  assert.equal(fresh.ws.readyState,1)
})
test('device loss cancels pending start so reconnection cannot implicitly broadcast',async t=>{
  let resolveCheck
  const {connect}=await setup(t,{reauthorizeSpeaker:()=>new Promise(r=>resolveCheck=r)})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('START');await until(()=>resolveCheck)
  d.ws.close();await has(b,'DEVICE_OFFLINE')
  const replacement=await connect('DEVICE');await has(replacement,'AUTH_OK')
  resolveCheck(true);await sleep(80)
  assert.equal(replacement.messages.some(x=>typeof x==='string'&&x.startsWith('START ')),false)
  replacement.ws.send('REQ 1 GET /api/network/device/command\n')
  await has(replacement,'RES 1 200\n{"command":null}')
})


test('a late device RPC result cannot be delivered to a replacement using the same request ID',async t=>{
  let resolveOld
  const {connect}=await setup(t,{dispatch:async(method,path,body)=>{
    if(body?.old)return await new Promise(r=>resolveOld=r)
    return {status:200,body:{fresh:true}}
  }})
  const old=await connect('DEVICE');await has(old,'AUTH_OK')
  old.ws.send('REQ 1 POST /api/sensors\n{"old":true}')
  await until(()=>resolveOld)
  const closed=once(old.ws,'close');old.ws.close();await closed
  const fresh=await connect('DEVICE');await has(fresh,'AUTH_OK')
  fresh.ws.send('REQ 1 POST /api/sensors\n{"old":false}')
  await has(fresh,'RES 1 200\n{"fresh":true}')
  resolveOld({status:200,body:{old:true}});await sleep(80)
  assert.equal(fresh.messages.filter(x=>typeof x==='string'&&x.startsWith('RES 1 ')).length,1)
})
test('a late initial authorization result cannot occupy a slot after auth timeout',async t=>{
  let resolveOld
  const {connect}=await setup(t,{liveness:{authTimeoutMs:350},authenticateSpeaker:token=>{
    if(token==='delayed')return new Promise(r=>resolveOld=r)
    return token===st?{expiresAt:Date.now()+60000}:null
  }})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const old=await connect('SPEAKER','delayed');await until(()=>resolveOld)
  const [,reason]=await once(old.ws,'close')
  assert.equal(String(reason),'Authentication timeout')
  const fresh=await connect('SPEAKER');await has(fresh,'DEVICE_ONLINE')
  resolveOld({expiresAt:Date.now()+60000});await sleep(80)
  fresh.ws.send('START');await has(d,'START 1 50')
  assert.equal(fresh.ws.readyState,1)
})


test('2495 paced frames survive native heartbeats, speaker keepalive and shared device RPC',async t=>{
  let now=Date.now()
  const {connect}=await setup(t,{clock:()=>now,liveness:{pingIntervalMs:100,pongTimeoutMs:1000}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const b=await connect('SPEAKER');await has(b,'DEVICE_ONLINE')
  b.ws.send('PING');await has(b,'PONG')
  b.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(b,'STARTED')
  let sent=0
  while(sent<2495){
    const n=Math.min(10,2495-sent);now+=n*20
    for(let i=0;i<n;i++)b.ws.send(Buffer.alloc(640,(sent+i)%256))
    sent+=n
    await until(()=>d.messages.filter(Buffer.isBuffer).length===sent)
    if(sent%250===0){
      b.ws.send('PING')
      const rpc=sent/250
      d.ws.send('REQ '+rpc+' GET /api/network/device/command\n')
      await has(d,'RES '+rpc+' 200\n{"command":null}')
    }
  }
  assert.equal(b.ws.readyState,1);assert.equal(d.ws.readyState,1)
  assert.equal(d.messages.filter(Buffer.isBuffer).length,2495)
  assert.ok(!d.messages.includes('STOP 1'))
  b.ws.send('RELEASE');await has(d,'STOP 1')
})


test('unresponsive speaker native heartbeat is reaped without interrupting device RPC',async t=>{
  const {connect}=await setup(t,{liveness:{pingIntervalMs:120,pongTimeoutMs:350}})
  const d=await connect('DEVICE');await has(d,'AUTH_OK')
  const stuck=await connect('SPEAKER',st,origin,{autoPong:false});await has(stuck,'DEVICE_ONLINE')
  stuck.ws.send('START');await has(d,'START 1 50')
  d.ws.send('READY 1');await has(stuck,'STARTED')
  await once(stuck.ws,'close')
  await has(d,'STOP 1')
  const fresh=await connect('SPEAKER');await has(fresh,'DEVICE_ONLINE')
  d.ws.send('REQ 1 POST /api/network/device/status\n{}')
  await has(d,'RES 1 200\n{"success":true}')
  assert.equal(d.ws.readyState,1);assert.equal(fresh.ws.readyState,1)
})
