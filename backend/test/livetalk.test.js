import assert from 'node:assert/strict'
import http from 'node:http'
import { test } from 'node:test'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { installLiveTalk, createLocalDispatcher } from '../routes/liveTalkTransport.js'

const dt='a'.repeat(64), st='b'.repeat(64), origin='https://test.example'
async function setup(t,{clock=Date.now,authenticateSpeaker,reauthorizeSpeaker}={}){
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
    reauthorizeSpeaker,
    dispatch:createLocalDispatcher(port,'test-api-key')
  })
  const sockets=[]
  t.after(async()=>{for(const s of sockets)s.terminate();relay.close();await new Promise(r=>server.close(r))})
  async function connect(role,token=role==='DEVICE'?dt:st,from=role==='SPEAKER'?origin:undefined){
    let ws=new WebSocket('ws://127.0.0.1:'+port+'/api/livetalk/socket',from?{origin:from}:{})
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
