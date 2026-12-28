import assert from 'node:assert/strict'
import {test} from 'node:test'
import {configuredDeviceId,normalizeNexId,initPhysicalDevice,bindPhysicalDevice,
  changeRobotMode,findBoundRobotForUser,physicalDeviceOfficeMode,
  createBoundSpeakerAuthenticator} from '../routes/robotBinding.js'

function fakeDb({assigned=null,mode='Home',physical='NEXUS-DEVICE-001'}={}) {
  let slot={device_id:physical,robot_id:assigned}
  const robots=[{id:1,nex_id:'NEX-001',mode,user_id:1,username:'Test Home'},
    {id:2,nex_id:'NEX-002',mode:'Office',user_id:2,username:'Test Office'}]
  let pending=true
  const calls=[]
  const query=async(sql,args=[])=>{
    const q=sql.replace(/\s+/g,' ').trim()
    calls.push({q,args})
    if(q.startsWith('CREATE TABLE')||q.startsWith('INSERT INTO nexus_physical_device')) return {affectedRows:1}
    if(q.startsWith('SELECT device_id FROM nexus_physical_device'))return [{device_id:slot.device_id}]
    if(q.startsWith('SELECT device_id, robot_id FROM'))return [{...slot}]
    if(q.startsWith('SELECT r.id, r.nex_id, r.mode FROM robots r'))return robots.filter(r=>r.nex_id===args[0]).map(r=>({...r}))
    if(q.startsWith('UPDATE nexus_physical_device')){slot.robot_id=args[0];return {affectedRows:1}}
    if(q.startsWith('SELECT r.id, r.nex_id, r.mode, u.id'))return robots.filter(r=>r.nex_id===args[0]).map(r=>({...r}))
    if(q.startsWith('UPDATE robots SET mode')){robots.find(r=>r.id===args[1]).mode=args[0];return {affectedRows:1}}
    if(q.startsWith('UPDATE rfid_registration_state')){if(args[0]==='1')pending=false;return {affectedRows:1}}
    if(q.startsWith('SELECT r.id, r.nex_id, r.mode FROM nexus_physical_device')){
      return robots.filter(r=>args[0]===slot.device_id&&r.id===slot.robot_id&&String(r.user_id)===args[1]&&r.nex_id===args[2])
    }
    if(q.startsWith('SELECT r.mode FROM nexus_physical_device')){
      return robots.filter(r=>args[0]===slot.device_id&&r.id===slot.robot_id).map(r=>({mode:r.mode}))
    }
    throw Error('Unexpected query: '+q)
  }
  const conn={query,beginTransaction:async()=>calls.push('begin'),commit:async()=>calls.push('commit'),
    rollback:async()=>calls.push('rollback'),release:()=>calls.push('release')}
  return {query,getConnection:async()=>conn,calls,robots,get slot(){return slot},get pending(){return pending}}
}
const id='NEXUS-DEVICE-001'
test('device identity is fixed; missing config does not create database state',async()=>{
  assert.equal(configuredDeviceId({}),null)
  assert.equal(configuredDeviceId({NEXUS_DEVICE_ID:id}),id)
  assert.throws(()=>configuredDeviceId({NEXUS_DEVICE_ID:'invalid id'}))
  assert.equal(normalizeNexId(' nex-001 '),'NEX-001')
  assert.equal(normalizeNexId('NEX-id'),null)
  const db=fakeDb()
  await initPhysicalDevice(db,null)
  assert.equal(db.calls.length,0)
  await initPhysicalDevice(db,id)
  await assert.rejects(initPhysicalDevice(db,'NEXUS-DEVICE-002'),/identity does not match/)
})
test('one-time physical robot assignment preserves existing account and rejects a different customer',async()=>{
  const db=fakeDb()
  const first=await bindPhysicalDevice(db,id,'nex-001')
  assert.equal(first.nex_id,'NEX-001')
  assert.equal(db.slot.robot_id,1)
  await bindPhysicalDevice(db,id,'NEX-001') // idempotent
  await assert.rejects(bindPhysicalDevice(db,id,'NEX-002'),err=>err.status===409)
  assert.equal(db.slot.robot_id,1)
  assert.ok(db.calls.includes('rollback'))
  await assert.rejects(bindPhysicalDevice(db,id,'NEX-888'),err=>err.status===404)
})
test('same robot changes Home/Office without changing physical assignment or credentials',async()=>{
  const db=fakeDb({assigned:1})
  assert.equal(await physicalDeviceOfficeMode(db,id),false)
  assert.equal((await changeRobotMode(db,'NEX-001','Office')).mode,'Office')
  assert.equal(await physicalDeviceOfficeMode(db,id),true)
  assert.equal((await changeRobotMode(db,'NEX-001','Home')).mode,'Home')
  assert.equal(await physicalDeviceOfficeMode(db,id),false)
  assert.equal(db.slot.robot_id,1)
  assert.equal(db.robots[1].mode,'Office')
  assert.equal(db.pending,false)
  assert.equal(await physicalDeviceOfficeMode(db,null),true) // unchanged old deployment
  await assert.rejects(changeRobotMode(db,'NEX-001','Admin'),err=>err.status===400)
  await assert.rejects(changeRobotMode(db,'NEX-888','Home'),err=>err.status===404)
})
test('verified JWT plus exact user/robot database join authorizes only the assigned account',async()=>{
  const db=fakeDb({assigned:1})
  const verify=token=>{
    if(token==='good')return {id:'1',nexId:'NEX-001',role:'user',exp:Date.now()/1000+60}
    if(token==='other')return {id:'2',nexId:'NEX-002',role:'user',exp:Date.now()/1000+60}
    if(token==='mismatch')return {id:'2',nexId:'NEX-001',role:'user',exp:Date.now()/1000+60}
    if(token==='tech')return {id:'1',nexId:'NEX-001',role:'technician',exp:Date.now()/1000+60}
    throw Error('bad JWT')
  }
  const auth=createBoundSpeakerAuthenticator(id,verify,user=>findBoundRobotForUser(db,id,user))
  assert.equal((await auth('good')).robotId,'1')
  for(const token of ['other','mismatch','tech','bad'])assert.equal(await auth(token),null)
  await changeRobotMode(db,'NEX-001','Office')
  assert.equal((await auth('good')).robotId,'1')
  const unavailable = createBoundSpeakerAuthenticator(id,verify,async()=>{throw Error('db unavailable')})
  assert.equal(await unavailable('good'),null)
  const unbound=fakeDb()
  assert.equal(await findBoundRobotForUser(unbound,id,{id:'1',nexId:'NEX-001'}),null)
  assert.equal(await physicalDeviceOfficeMode(unbound,id),false)
})
