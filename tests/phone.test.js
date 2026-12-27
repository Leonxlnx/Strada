import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive} from '../src/drive.js'
import {Phone,phoneView} from '../src/phone.js'

const neutral=()=>({throttle:0,brake:0,turn:0,hand:0,look:0,back:0})
function driver(){
  const state=new Drive(),actions=[]
  const menu={page:'phone',build(){},show(page){this.page=page},go(page){this.show(page)},close(){this.page=''},
    key(code){actions.push(code)}}
  const phone=new Phone({state,menu,hud:{toast(){}},action:name=>actions.push(name)})
  Object.assign(phone,{room:{view(){},close(){}},online:true,id:'seat'})
  function send(axes=0,buttons={},extra={}){
    const input={axes:[axes,0,0,0],buttons:Object.assign(Array(16).fill(0),buttons)}
    phone.receive({playerId:'seat',input,...extra})
  }
  function sample(v=neutral()){phone.read(v);return v}
  function arm(){send(0,{0:1});send()}
  return {phone,state,menu,actions,send,sample,arm}
}

test('P1 wheel keeps analogue channels independent and local controls available',()=>{
  const {send,sample,arm}=driver()
  send(.45,{7:.7})
  assert.deepEqual(sample(),neutral())
  send();arm()
  send(-.35,{7:.6,6:.12,0:1,1:1})
  assert.deepEqual(sample(),{...neutral(),turn:-.35,throttle:.6,brake:.12,hand:1,back:1})
  const local={...neutral(),turn:1,throttle:1,brake:.3}
  assert.deepEqual(sample({...local}),{...local,hand:1,back:1})
  send(1,{7:1},{playerId:'other'})
  assert.equal(sample().turn,-.35)
  send()
  assert.deepEqual(sample(),neutral())
})

test('Drive responds to gas, steering, braking and reverse across solo modes',()=>{
  const {state,send,sample,arm}=driver()
  arm()
  const step=n=>{for(let i=0;i<n;i++)state.tick(sample())}
  for(const mode of ['drive','trial','race']){
    state.reset(0,mode)
    send(0,{7:.8});step(180)
    assert.ok(state.started&&state.d>2&&state.kmh>15,mode)
    const lane=state.l
    send(-.35,{7:.6});step(45)
    assert.ok(state.l<lane-.02,mode)
    const speed=state.vel
    send(0,{6:.94});step(75)
    assert.ok(state.vel<speed-2,mode)
    send()
  }
  state.reset(100,'drive')
  send(0,{7:.6});step(60)
  send(0,{6:1});step(260)
  assert.ok(state.vel<0&&state.gear<0)
})

test('Stale refresh, drop, held gas and arm cannot restart throttle',()=>{
  const {phone,send,sample,arm,state,menu}=driver()
  arm()
  send(.5,{7:.4},{recovered:true})
  send(.5,{7:.42})
  assert.equal(sample().throttle,0)
  send();send(0,{7:1})
  state.tick(sample())
  const time=state.runTime
  phone.drop()
  assert.equal(menu.page,'phone')
  assert.deepEqual(sample(),neutral())
  assert.equal(phone.id,'seat')
  phone.online=true
  send(0,{0:1,7:1})
  assert.equal(phone.armed,false)
  send();arm()
  assert.deepEqual(sample(),neutral())
  assert.equal(state.runTime,time)
  send(0,{7:.35})
  assert.equal(sample().throttle,.35)
  phone.stop()
  assert.deepEqual(sample(),neutral())
  assert.equal(phone.id,null)
})

test('Actions use press edges, menu input is separate, invitations stay local',()=>{
  const {send,arm,actions,menu,phone}=driver()
  arm()
  for(const i of [2,3,4,5,9]){
    send(0,{[i]:1});send(.2,{[i]:1});send()
  }
  assert.deepEqual(actions,['recover','camera','downshift','upshift','pause'])
  menu.show('finish')
  send(0,{13:1});send();send(0,{0:1});send()
  assert.equal(phone.mode,'finish')
  assert.deepEqual(actions.slice(-2),['ArrowDown','Enter'])
  menu.show('lobby')
  send(0,{0:1})
  assert.equal(actions.length,7)
  assert.equal(phoneView('finish').layout,'compact')
  assert.equal(phoneView('drive').modes[0],'wheel')
})

test('Missing SDK and cancellation release the local driver and close late rooms',async()=>{
  const {phone,sample}=driver()
  phone.stop()
  await phone.connect(async()=>{throw Error('offline')})
  assert.equal(phone.status,'Could not connect')
  let resolve,closed=false
  const pending=phone.connect(()=>({createRoom:()=>new Promise(done=>resolve=done)}))
  await Promise.resolve()
  phone.stop()
  resolve({close(){closed=true}})
  await pending
  assert.ok(closed)
  assert.equal(phone.status,'Connect')
  assert.deepEqual(sample(),neutral())
})

test('Cancel aborts room creation without invalidating a retry',async()=>{
  const {phone}=driver()
  phone.stop()
  const signals=[],on=()=>()=>{}
  const room={players:new Map(),session:{on},on,close(){}}
  const load=()=>({createRoom:({signal})=>{
    signals.push(signal)
    if(signals.length>1)return room
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))
  }})
  const pending=phone.connect(load)
  await Promise.resolve()
  assert.equal(signals[0]?.aborted,false)
  phone.stop()
  assert.ok(signals[0].aborted)
  await Promise.all([pending,phone.connect(load)])
  assert.equal(signals[1].aborted,false)
  assert.equal(phone.room,room)
  assert.equal(phone.status,'Scan to pair')
})

test('Manual shifts, handbrake and repair reach the drive simulation',()=>{
  const {state,phone,send,sample,arm}=driver()
  phone.app.action=name=>{
    if(name==='recover')state.recover()
    else state.paddle(name==='upshift'?1:-1)
  }
  state.manual=true
  const tick=n=>{for(let i=0;i<n;i++)state.tick(sample())}
  arm()
  send(0,{7:.85});tick(150)
  assert.equal(state.gear,1)
  send(0,{5:1,7:.65});tick(40)
  assert.equal(state.gear,2)
  send();tick(10)
  send(0,{4:1});tick(40)
  assert.equal(state.gear,1)
  const before=state.vel
  send(0,{0:1});tick(65)
  assert.ok(state.vel<before)
  state.engineDamage=.6
  send(0,{2:1})
  assert.equal(state.engineDamage,0)
})
