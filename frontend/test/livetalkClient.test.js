import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LiveTalkClient } from '../src/hooks/liveTalkClient.js'

const tick=()=>new Promise(resolve=>setImmediate(resolve))
function harness({mediaPromise, token='private-user-jwt'}={}){
  const sockets=[],contexts=[],tracks=[],nodes=[],changes=[],timers=new Map()
  let seq=0,mediaCalls=0
  class Socket{
    constructor(url){this.url=url;this.readyState=0;this.bufferedAmount=0;this.sent=[];sockets.push(this)}
    open(){this.readyState=1;this.onopen?.()}
    receive(data){this.onmessage?.({data})}
    send(data){if(this.readyState!==1)throw Error('socket closed');this.sent.push(data)}
    close(){this.readyState=3}
  }
  const track={stopped:false,stop(){this.stopped=true}}
  const stream={getTracks(){return [track]}}
  tracks.push(track)
  class Context{
    constructor(){this.closed=false;this.destination={};this.audioWorklet={addModule:async()=>{}};contexts.push(this)}
    resume(){return Promise.resolve()}
    close(){this.closed=true;return Promise.resolve()}
    createMediaStreamSource(){return {connect(node){return node},disconnect(){}}}
  }
  class AudioNode{
    constructor(){this.port={onmessage:null};this.disconnected=false;nodes.push(this)}
    connect(){return this}
    disconnect(){this.disconnected=true}
    frame(n=640){this.port.onmessage?.({data:{pcm:new ArrayBuffer(n),level:.2}})}
  }
  const p={
    isSecureContext:true,WebSocket:Socket,AudioContext:Context,AudioWorkletNode:AudioNode,
    navigator:{mediaDevices:{getUserMedia(){mediaCalls++;return mediaPromise||Promise.resolve(stream)}}},
    setTimeout(fn,ms){const id=++seq;timers.set(id,{fn,ms});return id},
    clearTimeout(id){timers.delete(id)}
  }
  const c=new LiveTalkClient({apiUrl:'https://nexus.example/api',workletUrl:'/livetalk-capture.js',
    platform:p,getToken:()=>token,onChange:s=>changes.push(s)})
  async function online({lease=false}={}){
    c.start()
    const ws=sockets.at(-1);ws.open();ws.receive('AUTH_OK');if(lease)ws.receive('CAPS HEARTBEAT_V1');ws.receive('DEVICE_ONLINE')
    await tick();await tick();return ws
  }
  function runTimers(ms){for(const [id,x] of [...timers])if(x.ms===ms){timers.delete(id);x.fn()}}
  return {c,sockets,contexts,tracks,nodes,changes,online,mediaCalls:()=>mediaCalls,stream,runTimers,timers}
}
test('deliberate click, secure URL, owner JWT in auth frame, initial gain and gated PCM',async()=>{
  const h=harness();h.c.setVolume(31)
  assert.equal(h.sockets.length,0);assert.equal(h.mediaCalls(),0)
  h.c.start();const ws=h.sockets[0]
  assert.equal(ws.url,'wss://nexus.example/api/livetalk/socket')
  assert.ok(!ws.url.includes('private-user-jwt'))
  assert.equal(h.mediaCalls(),0)
  ws.open();assert.deepEqual(ws.sent,['AUTH SPEAKER private-user-jwt'])
  ws.receive('AUTH_OK');assert.equal(h.mediaCalls(),0)
  ws.receive('DEVICE_ONLINE');await tick();await tick()
  assert.equal(h.mediaCalls(),1);assert.equal(ws.sent.at(-1),'START 31')
  h.nodes[0].frame();assert.equal(ws.sent.length,2)
  ws.receive('STARTED');h.nodes[0].frame()
  assert.equal(ws.sent.at(-1).byteLength,640)
  assert.equal(h.c.state.phase,'live')
  h.c.stop();assert.equal(ws.sent.at(-1),'STOP')
  assert.equal(h.c.state.phase,'idle');assert.ok(h.tracks[0].stopped&&h.contexts[0].closed&&h.nodes[0].disconnected)
  assert.equal(ws.readyState,3)
})
test('offline or missing token never engages microphone',()=>{
  const h=harness();h.c.start();const ws=h.sockets[0];ws.open();ws.receive('AUTH_OK');ws.receive('DEVICE_OFFLINE')
  assert.equal(h.mediaCalls(),0);assert.equal(h.c.state.phase,'idle');assert.ok(h.contexts[0].closed)
  const missing=harness({token:''});missing.c.start();assert.equal(missing.sockets.length,0)
})
test('warning preemption closes mic and socket; no automatic restart',async()=>{
  const h=harness();const ws=await h.online();ws.receive('STARTED');ws.receive('BLOCKED')
  assert.equal(h.c.state.phase,'idle');assert.match(h.c.state.message,/Warning audio/)
  assert.ok(h.tracks[0].stopped&&h.contexts[0].closed);assert.equal(h.sockets.length,1)
})
test('pending permission resolves after cancellation without leaking mic',async()=>{
  let resolve
  const promise=new Promise(r=>{resolve=r})
  const h=harness({mediaPromise:promise});const ws=await h.online()
  assert.equal(h.c.state.phase,'permission')
  h.c.stop();resolve(h.stream);await tick();await tick()
  assert.ok(h.tracks[0].stopped);assert.equal(h.nodes.length,0);assert.equal(ws.readyState,3)
})
test('latest volume wins; bounded audio backlog stops and disposes resources',async()=>{
  const h=harness();const ws=await h.online();ws.receive('STARTED')
  h.c.setVolume(30);h.c.setVolume(70);h.runTimers(150)
  assert.equal(ws.sent.at(-1),'VOLUME 70')
  ws.bufferedAmount=6401;h.nodes[0].frame()
  assert.equal(h.c.state.phase,'idle');assert.ok(h.tracks[0].stopped)
  assert.match(h.c.state.message,/too slow/)
})
test('disposing during pending connection prevents microphone start',()=>{
  const h=harness();h.c.start();const ws=h.sockets[0];h.c.dispose()
  ws.open();ws.receive('AUTH_OK');ws.receive('DEVICE_ONLINE')
  assert.equal(h.mediaCalls(),0);assert.ok(h.contexts[0].closed)
})


test('capability-negotiated heartbeat renews and RELEASE clears timers and capture',async()=>{
  const h=harness();const ws=await h.online({lease:true});ws.receive('STARTED')
  h.runTimers(5000);assert.equal(ws.sent.at(-1),'PING')
  ws.receive('PONG');h.runTimers(10000)
  assert.equal(h.c.state.phase,'live')
  h.runTimers(5000);assert.equal(ws.sent.at(-1),'PING')
  ws.receive('PONG')
  h.c.stop()
  assert.equal(ws.sent.at(-1),'RELEASE')
  assert.equal(h.timers.size,0)
  assert.equal(ws.readyState,3);assert.ok(h.tracks[0].stopped&&h.contexts[0].closed)
  assert.equal(h.sockets.length,1)
})
test('no PONG closes mic and socket without automatic reconnection',async()=>{
  const h=harness();const ws=await h.online({lease:true});ws.receive('STARTED')
  h.runTimers(5000);assert.equal(ws.sent.at(-1),'PING')
  h.runTimers(10000)
  assert.equal(h.c.state.phase,'idle');assert.match(h.c.state.message,/timed out/)
  assert.equal(ws.sent.at(-1),'RELEASE');assert.equal(ws.readyState,3)
  assert.ok(h.tracks[0].stopped&&h.contexts[0].closed)
  assert.equal(h.timers.size,0);assert.equal(h.sockets.length,1)
})
test('cancel pending permission releases authenticated slot and ignores late stream',async()=>{
  let resolve
  const promise=new Promise(r=>resolve=r)
  const h=harness({mediaPromise:promise});const ws=await h.online({lease:true})
  assert.equal(h.c.state.phase,'permission')
  h.c.stop();assert.equal(ws.sent.at(-1),'RELEASE')
  resolve(h.stream);await tick();await tick()
  assert.ok(h.tracks[0].stopped);assert.equal(h.nodes.length,0);assert.equal(h.timers.size,0)
})
test('legacy backend rollback still uses STOP with no new heartbeat commands',async()=>{
  const h=harness();const ws=await h.online();ws.receive('STARTED')
  h.runTimers(5000);h.runTimers(10000)
  assert.ok(!ws.sent.includes('PING'));assert.equal(h.c.state.phase,'live')
  h.c.stop();assert.equal(ws.sent.at(-1),'STOP');assert.ok(!ws.sent.includes('RELEASE'))
})
test('speaker busy close remains user-readable and never starts microphone',()=>{
  const h=harness();h.c.start();const ws=h.sockets[0];ws.open()
  ws.readyState=3;ws.onclose({code:1008,reason:'Speaker already connected'})
  assert.equal(h.c.state.phase,'idle');assert.match(h.c.state.message,/already in use/)
  assert.equal(h.mediaCalls(),0);assert.ok(h.contexts[0].closed)
  assert.equal(h.timers.size,0);assert.equal(h.sockets.length,1)
})
test('failure then explicit retry ignores stale callbacks from prior socket',async()=>{
  const h=harness();const old=await h.online({lease:true});old.receive('STARTED')
  const oldCallback=old.onmessage
  old.readyState=3;old.onclose({code:1006,reason:''})
  assert.equal(h.c.state.phase,'idle');assert.ok(h.tracks[0].stopped)
  const next=await h.online({lease:true});next.receive('STARTED')
  oldCallback({data:'BLOCKED'});assert.equal(h.c.state.phase,'live')
  h.c.stop();assert.equal(next.sent.at(-1),'RELEASE')
  assert.equal(h.timers.size,0)
})
