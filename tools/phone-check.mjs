// Optional integration check. Uses the SDK's loopback-only test relay and
// separate player session. Never contact Controller+ or Strada's private server.
import assert from 'node:assert/strict'
import {setTimeout as wait} from 'node:timers/promises'
import {networkRelay} from '../../sdk/tests/network-relay-fixture.mjs'
import {gravityFromOrientation,padTilt} from '../../sdk/web/surfaces.mjs'
import {Session} from '../../sdk/src/client.mjs'
import {parseJoinURL} from '../../sdk/src/protocol.mjs'
import {createRoom,NEUTRAL} from '../dist/phone-sdk.js'
import {Phone} from '../src/phone.js'
import {Drive} from '../src/drive.js'
import {LENGTH} from '../src/route.js'

async function until(check,label){
  for(let i=0;i<200;i++){
    if(check())return
    await wait(15)
  }
  assert.fail(label)
}
const relay=await networkRelay()
const menu={page:'phone',build(){},close(){this.page=''},show(page){this.page=page},go(page){this.show(page)}}
const state=new Drive(type=>{if(type==='finish')menu.show('finish')})
const phone=new Phone({state,menu,hud:{toast(){}}})
const join=parseJoinURL(relay.created.joinURL)
const client=resume=>new Session({...join,name:'Test driver',peer:false,reconnect:false,resume})
let player=client()
const read=()=>{
  const v={turn:0,throttle:0,brake:0,hand:0,look:0,back:0}
  phone.read(v)
  return v
}
function tick(n){
  for(let i=0;i<n&&!menu.page;i++)state.tick(read())
  return {metres:state.d,lane:state.l,kmh:state.kmh,time:state.runTime}
}
async function send(turn,buttons){
  const input=NEUTRAL()
  input.axes[0]=turn
  Object.assign(input.buttons,buttons)
  const received=Promise.withResolvers()
  const off=phone.room.on('input',({input:v})=>{
    if(Math.abs(v.axes[0]-turn)<.02&&v.buttons.every((b,i)=>Math.abs(b-input.buttons[i])<.02))received.resolve()
  })
  const timeout=setTimeout(()=>received.reject(Error('phone input timeout')),3000)
  try{player.input(input,true);await received.promise}
  finally{off();clearTimeout(timeout)}
}
async function arm(){
  await send(0,{0:1})
  await send(0,{})
  assert.equal(phone.mode,'drive')
  assert.equal(read().throttle,0)
}
try{
  await phone.connect(()=>({createRoom:options=>{
    assert.equal(options.maxPlayers,1)
    assert.equal(options.localControllers,false)
    return createRoom({...options,relay:relay.origin,fetchImpl:async()=>Response.json(relay.created)})
  }}))
  const host=phone.room
  await player.connect()
  await until(()=>phone.online,'join')
  const id=phone.id
  await arm()
  await send(0,{7:.8})
  const start=tick(150)
  // Synthetic orientation in landscape, passed through the web controller's tilt mapping.
  const turn=padTilt(gravityFromOrientation(-13.248,-90),90)
  assert.ok(Math.abs(turn+.28)<.001)
  await send(turn,{7:.65})
  console.log('Tilt with gas',read())
  const bend=tick(45)
  assert.ok(bend.lane<start.lane&&bend.kmh>start.kmh)
  await send(0,{6:.9,7:.05})
  const slowed=tick(70)
  assert.ok(slowed.kmh<bend.kmh)
  console.log({start,bend,slowed})
  await send(0,{7:.9})
  tick(24)
  const held=state.d
  const resume=player.resume
  relay.players.get(id).socket.terminate()
  await until(()=>!phone.online,'release')
  assert.equal(read().throttle,0)
  assert.equal(tick(60).metres,held)
  player.close()
  player=client(resume)
  await player.connect()
  await until(()=>phone.online,'resume')
  assert.equal(phone.id,id)
  await send(0,{7:1})
  assert.equal(read().throttle,0)
  await send(0,{})
  await arm()
  assert.equal(state.d,held)
  console.log('Same seat, distance preserved, neutral at',held)
  await send(0,{7:.6})
  tick(12)
  host.session.socket.close()
  await until(()=>!phone.online,'host drop')
  assert.equal(read().throttle,0)
  await until(()=>phone.online,'host reconnect')
  assert.equal(phone.id,id)
  await send(0,{})
  await arm()
  console.log('Host roster restored with neutral input')
  state.reset(LENGTH-6,'drive')
  await send(0,{7:1})
  console.log('Finish fixture',tick(360))
  read() // The next input poll follows the last physics tick.
  assert.equal(phone.mode,'finish')
  assert.equal(state.finished,true)
  await send(0,{})
  menu.close()
  state.reset(0,'drive')
  assert.equal(read().throttle,0)
  await send(0,{7:.55})
  assert.ok(tick(120).metres>0)
  player.event('controller-leave',{})
  await until(()=>!phone.room,'leave')
  assert.ok(host.closed&&!phone.id&&!read().throttle)
  console.log('Fresh drive and deliberate leave passed')
}finally{
  phone.stop()
  player.close()
  await relay.close()
}
