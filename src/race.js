import {climate} from './climate.js'
import {damp,resetChassis,setRatio,stepChassis,suspension} from './chassis.js'
import {barrierContact,vehicleContact} from './contact.js'
import {lineup,paint} from './motor.js'
import {LENGTH,clamp,curve,smooth} from './route.js'

const {abs,cos,sin,max,min,sign,sqrt}=Math
// 0.1 mile: the distance the HUD shows to the car behind.
const CHASE_RANGE=80.4672,ONCOMING_NEAR=110,SURGE=1.2,GRIP_SURGE=1
export const difficultyNames=['Club','Pro','Ultra']
export const raceGrid=[
  {name:'G. Serra',carId:1,tint:1},
  {name:'L. Riva',carId:0,tint:4},
  {name:'N. Bellini',carId:2,tint:3},
  {name:'M. Gallo',carId:1,tint:2},
  {name:'A. Costa',carId:0,tint:6}
]

// Reaction time in s, throttle limit, cornering and braking acceleration
// in m/s², terminal speed in m/s. Pace depends only on the driver, road,
// surface and car. A slower player doesn't slow a clear road ahead.
const drivers=[
  {reaction:.24,power:.693,grip:7.18,brake:5.11,top:48.6,phase:1.6},
  {reaction:.17,power:.757,grip:7.37,brake:5.36,top:48.1,phase:5.8},
  {reaction:.32,power:.859,grip:7.27,brake:5.22,top:46.5,phase:3.3},
  {reaction:.36,power:.769,grip:7.48,brake:5.47,top:50.1,phase:4.7},
  {reaction:.41,power:.708,grip:7.15,brake:5.31,top:49.3,phase:.1}
]

function weather(s,t){
  if(s.weather!=null)climate(t,s.weather,t.d)
  else{
    t.rain=s.rain
    t.wetness=s.wetness
    t.cover=s.cover||0
  }
  t.sampleWater=s.sampleWater
}

// Use the same engine, tyres, gearbox, brakes, active aero and suspension
// as Drive. The speed alias exposes the ordinary traffic collision API.
class Opponent {
  constructor(s,i,level){
    const driver=this.driver=drivers[i]
    const entry=raceGrid[i]
    this.name=entry.name
    this.grid=i+1
    this.variant=this.id=this.carId=entry.carId
    this.tint=entry.tint
    this.car=lineup[this.id]
    this.railPaint=paint(this.tint).toArray()
    this.side=i%2?1:-1
    this.l=this.targetLane=this.lane=this.side*1.67
    this.d=this.before=(2-(i>>1))*17.5
    this.time=this.delay=this.travel=this.commit=0
    this.repairs=0
    // At most one pending independent collision per entrant. Cars outside
    // the camera need no render-time allocation or particle simulation.
    this.lastImpact=null
    this.phase=driver.phase
    this.sign=1
    this.active=true
    this.passed=false
    this.finished=false
    this.finishTime=null
    this.assist='tour'
    this.autopilot=true
    this.manual=false
    const reactionScale=[.71,.52,.34][level]
    const powerBonus=[0,.217,.31][level]
    const speedBonus=[0,12.6,21.5][level]

    this.reaction=driver.reaction*reactionScale
    this.power=min(1,driver.power+powerBonus)
    this.desired=driver.top+speedBonus
    this.targetSpeed=0
    this.input={throttle:0,turn:0,brake:0,hand:0}
    weather(s,this)
    resetChassis(this)
  }
  get speed(){return this.vel}
  set speed(v){this.vel=v}
  get kmh(){return abs(this.vel)*3.6}
  setRatio(snap){return setRatio(this,snap)}
  event(){}
}

function entry(name,grid,carId,tint,d,car){
  return {name,grid,carId,tint,d,car,player:!car,place:grid,finishTime:null}
}

export function resetRace(s){
  const level=clamp(s.difficulty,0,2)
  const order=[]
  s.traffic=[]
  s.l=1.67
  for(let i=0;i<raceGrid.length;i++){
    const t=new Opponent(s,i,level)
    s.traffic.push(t)
    order.push(entry(t.name,t.grid,t.id,t.tint,t.d,t))
  }
  const player=entry('You',6,s.carId,null,s.d,null)
  order.push(player)
  s.race={order,player,difficulty:level,total:order.length,place:order.length,
    gap:order[0].d-s.d,ahead:0,behind:null,leaderGapTime:null,elapsed:0,nextPlan:0}
}

// Look ahead far enough to brake for the next turn. Braking distance
// combines the driver's reserve, current grip and a short reaction time.
function pace(t,level,boost=1){
  const p=t.driver,u=max(0,t.speed)
  const dampness=t.wetness*(1-.53*t.lamps)
  const gripBonus=[0,2.18,3.55][level]
  const brakeBonus=[0,2.12,3.2][level]

  const grip=boost*(p.grip+gripBonus)*
    (1.077-.085*dampness-.025*t.rain)

  const decel=boost*(p.brake+brakeBonus)*
    (1.06-.078*dampness)
  const margin=9.7+u*.247
  let limit=(t.desired*boost)**2
  for(let i=0;i<=246;i+=6){
    const d=t.d+i,k=abs(curve(d))
    if(k<.001)continue
    const style=1+.049*sin(p.phase+d*.00634)+.031*sin(p.phase*2.7+d*.0184)
    limit=min(limit,grip*style/k+2*decel*max(0,i-margin))
  }
  return sqrt(limit)
}

function leadingSpeed(t){
  return t.vel*cos(t.yaw)-t.sideVel*sin(t.yaw)
}
function clearance(other){
  return 2.26+min(.95,1.58*abs(sin(other.yaw)))
}

// Everything an opponent has to steer around: the other racers and, in
// Ultra, the ordinary road cars. Road cars get a world-space velocity.
function bodies(s){
  const list=s.raceBodies??(s.raceBodies=[])
  list.length=0
  const all=s.raceBodiesAll??(s.raceBodiesAll=[])
  all.length=0
  const ultra=s.race.difficulty===2
  // In Ultra opponents never give way to the player: the player is not an
  // obstacle for their lane or speed planning (see the block in plan()).
  for(const row of s.race.order){
    if(row.car||!ultra)list.push(row.car||s)
    all.push(row.car||s)
  }
  if(ultra){
    for(const t of s.raceTraffic){
      if(!t.active)continue
      t.road=true
      t.vel=t.speed*t.sign
      list.push(t)
      all.push(t)
    }
  }
  return list
}

// Seconds before an oncoming road car reaches us, against how long the
// pass needs (see plan). A pass may only start if it finishes with margin.
function oncomingFree(t,b,dz,need,margin){
  return dz<-5||dz>ONCOMING_NEAR&&dz/max(1,t.vel-b.vel)>need*margin[0]+margin[1]
}
// Spare time wanted when starting a pass: need*[0]+[1] seconds.
const START_MARGIN=[1.4,1.2]

function openSide(s,t,side,gap,leader,bodies,need){
  for(const b of bodies){
    if(b===t||b===leader||b.finished)continue
    const dz=b.d-t.d
    if(b.road&&b.sign<0){
      // Oncoming cars are judged on arrival time, not on distance.
      if(dz>400||oncomingFree(t,b,dz,need,START_MARGIN))continue
    }else if(dz< -12-max(0,b.vel-t.vel)*1.3||dz>min(86,gap+14))continue
    if(dz< -5.3&&b.vel<2&&b.l*side<.4)continue
    if(b.l*side<-.68&&(b===s||b.road||b.side!==side))continue
    if(abs(b.l)<.68&&dz>5.6&&abs(b.l-t.l)<2.78)continue
    return false
  }
  return true
}

function plan(s,t){
  const race=s.race,u=max(0,t.speed)
  // Ultra: once the leading player is within 0.1 mile, opponents drop
  // their pace limits to close in. Each one was given a 50% chance to pass.
  const chase=t.chasing
  const free=pace(t,race.difficulty,chase?1+t.relax:1)
  // Rubber band: a catch-up car also gains drive force, as grip and
  // pace limits alone cannot make it accelerate hard enough to close in.
  t.surge=chase?1+t.relax*SURGE:1
  t.gripSurge=chase?1+t.relax*GRIP_SURGE:1
  // A passer has to see the player to steer round it.
  const others=chase&&t.passer?s.raceBodiesAll:s.raceBodies
  let target=free,side=t.side,leader=null,gap=Infinity,close=false
  for(const b of others){
    if(b===t||b.finished)continue
    const dz=b.d-t.d
    if(dz< -45||dz>132)continue
    const margin=clearance(b)
    if(dz> -21&&dz<44)close=true
    if(dz>0&&dz<gap&&abs(t.l-b.l)<margin+.21){
      leader=b
      gap=dz
    }
  }

  // Commit before drawing alongside. The occupied lane check includes
  // approaching cars from behind and the intended side of other passers.
  // A stopped car or wreck can be passed from close behind: a car stuck
  // nose to tail would otherwise never be able to steer round it.
  // Time the pass takes: close the gap at the speed we can really reach,
  // clear the car, then move back. Without a leader, just a lane return.
  const lv=leader?leadingSpeed(leader):0
  const need=leader?(gap+16)/max(4,min(free,u+9)-lv)+1.6:2.2
  const stopped=leader&&(leader.wrecked||leadingSpeed(leader)<1.6)
  if(leader&&t.time>t.commit&&t.d>34&&gap>(stopped?1.2:5.7)){
    const v=leadingSpeed(leader),closure=max(0,u-v)
    if(gap<min(125,40+closure*2.07)&&
        (v<free-.86||closure>1.2||leader.wrecked||leader.delay>.12)){
      const choice=abs(leader.l)>.56?-sign(leader.l):side
      if(openSide(s,t,choice,gap,leader,others,need)){
        side=choice
        t.commit=t.time+2.42
      }
    }
  }

  // On open road move from the outside entry towards the apex. When
  // someone is alongside, hold a predictable line and leave a car width.
  const apex=curve(t.d+9)*144-curve(t.d+69)*78
  const line=clamp(apex,-1,1)*1.39+.29*side
  const paired=close||t.d<72||t.time<t.commit
  let lane=paired?1.87*side:line
  if(!paired&&abs(t.l)>.83)side=sign(t.l)
  let low=-2.87,high=2.87,keep=-Infinity
  for(const b of others){
    if(b===t||b.finished)continue
    const dz=b.d-t.d
    if(dz< -10||dz>(b.road&&b.sign<0?ONCOMING_NEAR:96))continue
    // An oncoming car that arrives after we're done doesn't limit the lane.
    if(b.road&&b.sign<0&&dz>ONCOMING_NEAR)continue
    const v=leadingSpeed(b)
    const margin=clearance(b)
    const overlap=abs(t.l-b.l)
    // A wreck or stopped car behind can't be hit, so it never boxes us in.
    if(dz<-2&&(b.wrecked||v<1.6))continue
    if(dz<8&&dz> -9.8&&overlap>.69){
      // Beside a car, move away from it. Behind a wreck or stopped car, go
      // round on the side with room: the far side of the road can't clear it.
      const blocker=dz>0&&(b.wrecked||v<1.6)
      side=blocker&&abs(b.l)>.56?-sign(b.l):sign(t.l-b.l)
      lane=side*1.9
      t.commit=max(t.commit,t.time+.64)
      if(side>0)low=max(low,b.l+margin+.3)
      else high=min(high,b.l-margin-.3)
    }else if(dz>0&&(abs(b.l)<.79||b.road)&&v<free-1){
      if(b.road&&b.sign<0){
        low=max(low,b.l+margin+.34)
        keep=max(keep,b.l+margin+.34)
      }
      else if(side>0)low=max(low,b.l+margin+.34)
      else high=min(high,b.l-margin-.34)
    }
  }
  // Keep the entire open corridor when two cars split around a stopped
  // vehicle. Neither driver should steer back into it to make room for
  // the car passing on its far side.
  if(low<=high)lane=clamp(lane,low,high)
  // Ultra: an opponent just ahead of the player holds the player's line to
  // stop a pass. This outranks the racing line, but not the oncoming-car rule.
  if(race.difficulty===2&&!s.finished){
    const ahead=t.d-s.d
    if(ahead>1.5&&ahead<40){
      // Do not hold a lane that is already blocked by slower traffic.
      const held=clamp(s.l,-2.87,2.87)
      let blocked=false
      for(const b of s.raceBodies){
        if(b===t||b.finished)continue
        const dz=b.d-t.d
        if(dz>0&&dz<45&&abs(b.l-held)<clearance(b)&&leadingSpeed(b)<u-1)blocked=true
      }
      if(!blocked)lane=held
    }
  }
  // Never stay in the path of an oncoming car: fall in behind the traffic
  // beside it instead; the following logic below then brakes for that car.
  lane=max(lane,keep)
  lane=clamp(lane,-2.87,2.87)
  for(const b of others){
    if(b===t||b.finished)continue
    const dz=b.d-t.d
    if(dz<=0||dz>139)continue
    const v=leadingSpeed(b),margin=clearance(b),overlap=abs(t.l-b.l)
    const onLine=abs(lane-b.l)<margin
    if(overlap>margin+.08&&!onLine)continue
    // Oncoming road cars are avoided by lane; only brake if still in the way.
    if(b.road&&b.sign<0&&overlap>margin-.2&&!onLine)continue
    // A following driver's service brake retains space for an emergency
    // stop, but releases progressively once a new lane is actually clear.
    const parked=1-smooth(1.6,6,v)
    const delta=dz-5.67-8.12*parked
    const stop=sqrt(max(0,max(0,v)**2+15.2*max(0,delta-u*.28)))
    const follow=max(0,v+(delta-.275*u)*.986)
    // Reserve room to steer from rest. A queued car can creep forward
    // once the other lane clears, even if the obstacle never moves.
    let room=dz-5.25-2.37*max(0,margin+.08-overlap)
    // Creep out of a tight spot behind a wreck, or the car can't steer clear.
    if(b.wrecked&&parked>0&&!onLine&&dz>1.2)room=max(room,2.2)
    const creep=v>=0&&!onLine&&parked>0?clamp(room*.93,0,4.35)*parked:0
    target=min(target,max(creep,min(stop,follow)))
  }
  if(chase&&!t.passer&&!s.finished){
    // Those that lost the roll catch up but sit behind the player.
    const dz=s.d-t.d
    if(dz>0&&dz<120)target=min(target,max(0,s.vel+(dz-9)*.35))
  }
  // Nose to tail with a wreck, a car can't turn from rest: reverse a little
  // to open the gap, then steer round it.
  if(stopped&&gap<6&&u<.4){
    t.stuck=(t.stuck||0)+.078
    if(t.stuck>1.4){
      t.backup=t.time+1.3
      t.stuck=0
    }
  }else t.stuck=0
  t.side=side
  t.targetSpeed=target
  t.targetLane=lane
}

function navigate(t,dt){
  t.delay=max(0,t.delay-dt)
  const u=t.speed
  const input=t.input
  t.lane=damp(t.lane,t.targetLane,3.8,dt)
  if(t.wrecked){
    t.wreckTime+=dt
    if(t.wreckTime>3.1&&abs(u)<2)t.yaw=damp(t.yaw,0,3.14,dt)
    // Repairs happen at rest where the car actually came to a stop.
    if(t.wreckTime>=5&&abs(u)<.55){
      resetChassis(t)
      t.repairs++
      t.lastImpact=null
      t.delay=.25
      t.commit=t.time+.91
    }
  }
  const lost=abs(t.yaw)>.42||abs(t.sideVel)>3.42
  const want=lost?min(8.9,t.targetSpeed):t.targetSpeed
  const deficit=want-u
  const waiting=t.time<t.reaction||t.delay>0||t.wrecked
  if(t.backup>t.time&&!t.wrecked){
    // Holding the brake from rest engages reverse.
    input.turn=0
    input.throttle=0
    input.brake=1
    stepChassis(t,input,dt)
    t.travel+=t.vel*dt
    return
  }
  input.turn=clamp((t.lane-t.l)*.466-t.lat*.108,-.963,.963)
  // Launch at the traction limit, then settle into each driver's own pace.
  const throttle=t.power+(1-t.power)*(1-smooth(42,104,t.d))
  input.throttle=waiting?0:clamp(.19+deficit*.364,0,throttle)
  input.brake=waiting?(u>.1 ? .44:.25):want<.4&&u<1 ? .36:clamp(-deficit*.173,0,.91)
  stepChassis(t,input,dt)
  t.travel+=t.vel*dt
}

function runOff(t,dt){
  // Let the car coast out of the visible finish chute rather than stop
  // on the line. The official distance and time are already locked.
  t.d+=max(1,t.vel)*dt
  t.travel+=t.vel*dt
  t.yaw=damp(t.yaw,0,3.6,dt)
  t.roll=damp(t.roll,0,5.2,dt)
  t.steer=damp(t.steer,0,5.2,dt)
  if(t.d>LENGTH+68)t.active=false
}

function visible(s,roads=null){
  const near=s.nearby
  near.length=0
  for(const t of s.traffic)if(t.active&&abs(t.d-s.d)<=462)near.push(t)
  // Ultra: ordinary road cars must stay in the list or they are never drawn.
  if(roads)for(const t of roads)if(t.active&&abs(t.d-s.d)<=462)near.push(t)
  near.sort((a,b)=>abs(a.d-s.d)-abs(b.d-s.d))
}

export function stepRace(s,dt){
  const r=s.race
  if(!s.started||!dt){
    if(!dt)standings(s)
    visible(s)
    return
  }
  if(r.elapsed>=r.nextPlan){
    r.nextPlan=r.elapsed+.078
    // Ultra rubber band, per opponent: n is the player's lead over that
    // car in units of 0.1 mile, and its limits relax by 0.6n (60% at 0.1 mi,
    // 100% from about 0.17 mi). It starts once the lead reaches 0.1 mile,
    // whatever the standings, and lasts until the opponent draws level.
    for(const row of r.order){
      const t=row.car
      if(!t)continue
      const lead=s.d-t.d
      if(r.difficulty!==2||s.finished||t.finished||lead<=0)t.chasing=false
      else if(!t.chasing&&lead>=CHASE_RANGE){
        t.chasing=true
        t.passer=Math.random()<1
      }
      // Ratchet: the peak is kept until the opponent passes the player, so
      // closing in never weakens it. Passing switches the chase off.
      t.relax=t.chasing?max(t.relax||0,.5,.5*lead/CHASE_RANGE):0
    }
    bodies(s)
    for(const row of r.order){
      if(row.player||row.finishTime!=null)continue
      weather(s,row.car)
      plan(s,row.car)
    }
  }
  const list=s.traffic
  for(const t of list){
    if(!t.active)continue
    t.before=t.d
    t.time=r.elapsed+dt
    if(t.finished)runOff(t,dt)
    else navigate(t,dt)
  }
  // Opponents remain fully simulated even kilometres outside the camera.
  for(let i=0;i<list.length;i++){
    const t=list[i]
    if(t.finished)continue
    for(let j=0;j<i;j++){
      const b=list[j]
      if(!b.finished&&abs(t.d-b.d)<5.5)vehicleContact(b,t,false)
    }
    barrierContact(t,false,s.rails)
    suspension(t,dt)
  }
  visible(s)
}

function crossing(body,from,start,dt){
  const speed=max(.01,leadingSpeed(body)/(1-body.l*curve(from)))
  return start+clamp((LENGTH-from)/speed,0,dt)
}

function byPlace(a,b){
  if(a.finishTime!=null||b.finishTime!=null){
    if(a.finishTime==null)return 1
    if(b.finishTime==null)return -1
    return a.finishTime-b.finishTime||a.grid-b.grid
  }
  return b.d-a.d||a.grid-b.grid
}
function standings(s){
  const r=s.race,order=r.order
  for(const row of order)row.d=row.finishTime==null?clamp((row.car||s).d,0,LENGTH):LENGTH
  order.sort(byPlace)
  for(let i=0;i<order.length;i++)order[i].place=i+1
  const i=r.player.place-1
  r.place=i+1
  r.gap=max(0,order[0].d-r.player.d)
  r.ahead=i>0?max(0,order[i-1].d-r.player.d):null
  r.behind=i+1<r.total?max(0,r.player.d-order[i+1].d):null
}

// Commit the standings only after resolving the player and barrier
// impulses, so a last-metre contact is reflected in the result.
export function scoreRace(s,before,dt){
  const r=s.race,order=r.order
  for(const row of order){
    const t=row.car||s
    if(row.finishTime!=null)continue
    if(t.d>=LENGTH&&!t.wrecked){
      row.finishTime=crossing(t,row.player?before:t.before,r.elapsed,dt)
      if(!row.player){
        t.finished=true
        t.finishTime=row.finishTime
      }
    }
  }
  r.elapsed+=dt
  standings(s)
  if(r.player.finishTime!=null){
    r.elapsed=s.runTime=r.player.finishTime
    r.leaderGapTime=max(0,s.runTime-order[0].finishTime)
  }
  for(const t of s.traffic){
    const gain=s.d-t.d
    if(gain< -5.2)t.passed=false
    if(!t.passed&&gain>1.34&&s.d>3&&s.vel>t.speed&&abs(s.l-t.l)>1.84){
      t.passed=true
      s.passes++
      s.event('pass',abs(s.l-t.l))
    }
  }
  visible(s,s.race.difficulty===2?s.raceTraffic:null)
}
