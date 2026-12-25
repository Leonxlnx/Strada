import {scanCode} from './invite-qr.js'

const identity={title:'Strada · P1 Phone',playerLabel:'P1 Phone',playerColor:'#ffbf31'}
const directions=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
const actions={2:'recover',3:'camera',4:'downshift',5:'upshift',9:'pause'}
const labels=(south,east,west,north)=>({
  'face.south':south,'face.east':east,'face.west':west,'face.north':north
})
export function phoneView(mode){
  if(mode!=='drive'){
    const select=mode==='arm'?'Drive':mode==='finish'?'Choose':'Select'
    return {kind:'gamepad',...identity,layout:'compact',modes:['gamepad'],move:'dpad',
      buttons:[{id:'face.south',label:select},{id:'face.east',label:'Back'}],
      instruments:{lcd:['STRADA  P1 PHONE',mode==='arm'?'RELEASE PEDALS':'MENU',select.toUpperCase()]}}
  }
  return {kind:'gamepad',...identity,modes:['wheel','gamepad'],motion:'steering',completeControls:true,
    faceLabels:labels('HAND','REAR','REPAIR','CAMERA'),
    captions:{'stick.left':'Steer','trigger.left':'Brake / Rev','trigger.right':'Gas',
      'shoulder.left':'Gear -','shoulder.right':'Gear +','menu.start':'Pause'},
    instruments:{lcd:['STRADA  P1 PHONE','L - GEAR + R','START FOR MENU']}}
}

const level=x=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):0
export class Phone {
  constructor(app){
    this.app=app
    this.down=[]
    this.status='Connect'
    this.off=[]
    this.clear()
  }
  clear(){
    this.sample=null
    this.driving=false
    this.blocked=this.down.some(Boolean)
    this.pedalLock=!!this.pedals
  }
  update(status){
    this.status=status
    const {menu,hud}=this.app
    if(menu.page==='phone'){menu.index=0;menu.build()}
    else if(menu.page==='controls')menu.build()
    else if(!menu.page)hud.toast('P1 Phone · '+status,3)
  }
  panel(row){
    const {room,status}=this
    let info='Controller+ is an external service. Connect to send controller input through controller.plus. Anyone with your code can control P1. No account or app needed.'
    let buttons=row('phoneConnect',status==='Connect'?'Connect':'Retry','controls')
    if(status==='Connecting…')buttons=row('phoneStop','Cancel','close')
    if(room){
      buttons=row('phoneStop',this.id?'Disconnect':'Cancel','close')
      if(this.online){
        info=(this.armed?'':'Release the pedals and tap Drive. ')+'Drag the wheel or enable tilt. Slide up for more gas or brake. Hold brake to reverse. L / R shift in Paddles mode.'
        buttons=row('phoneDrive','Drive','resume')+buttons
      }else if(this.id)info='Open the same controller tab to rejoin. Release both pedals before tapping Drive.'
      else if(status==='Scan to pair'){
        info=scanCode(room.joinURL,'Scan to drive as P1')+'<p>Scan with your phone camera'+
          (room.joinCode?' or open controller.plus and enter <strong id="phoneCode"></strong>':'.')+'</p>'
      }
    }
    return '<div class="stack"><b class="phoneStatus" role="status">P1 Phone · '+status+'</b><div class="detail">'+info+'</div>'+buttons+'</div>'
  }
  stop(status='Connect'){
    this.attempt=null
    this.abort?.abort()
    this.abort=null
    clearTimeout(this.timer);this.timer=null
    for(const off of this.off)off()
    this.off=[]
    const room=this.room
    this.room=this.id=this.mode=null
    this.online=this.armed=this.pedals=false
    this.down=[]
    this.clear()
    room?.close()
    this.update(status)
  }
  async connect(load=()=>import(/* @vite-ignore */ new URL('phone-sdk.js',document.baseURI).href)){
    if(this.room||this.attempt)return
    const token=this.attempt={}
    const {signal}=this.abort=new AbortController()
    this.update('Connecting…')
    try{
      const {createRoom}=await load()
      if(signal.aborted)return
      const room=await createRoom({game:{id:'strada',name:'Strada'},maxPlayers:1,peer:false,
        localControllers:false,relay:'https://controller.plus',
        fetchImpl:(url,options)=>fetch(url,{...options,referrerPolicy:'no-referrer',credentials:'omit',
          signal:options.signal&&AbortSignal.any?AbortSignal.any([signal,options.signal]):signal})})
      if(this.attempt!==token){room.close();return}
      this.room=room
      // Host reconnect can restore a roster without another join.
      const reconcile=()=>{
        const seat=this.id||[...room.players.keys()][0]
        if(!seat)return
        const player=room.players.get(seat)
        if(!player){this.stop('Seat expired');return}
        this.id=seat
        if(!player.connected){this.drop();return}
        if(this.online)return
        this.online=true
        this.pedals=false
        this.down=[]
        this.mode=null
        this.update('Paired')
        this.sync()
      }
      this.off.push(
        room.session.on('state',reconcile),
        room.session.on('disconnected',()=>{
          this.drop('Reconnecting…')
          if(!this.timer)this.timer=setTimeout(()=>this.stop('Connection lost'),30000)
        }),
        room.session.on('welcome',()=>{
          clearTimeout(this.timer);this.timer=null
          if(!this.id)this.update('Scan to pair')
        }),
        room.on('reconnect',e=>{if(e.playerId===this.id)this.drop()}),
        room.on('disconnect',e=>{if(e.playerId===this.id)this.drop()}),
        room.on('removed',e=>{if(e.playerId===this.id)this.stop('Phone left')}),
        room.on('event',e=>{if(e.playerId===this.id&&e.event==='controller-leave')this.stop('Phone left')}),
        room.on('error',e=>{if(e.code)this.stop('Service unavailable')}),
        room.on('input',e=>this.receive(e))
      )
      this.update('Scan to pair')
      reconcile()
    }catch{
      if(this.attempt===token)this.stop('Could not connect')
    }
  }
  drop(status='Rejoin'){
    const {state,menu}=this.app
    if(this.armed&&state.started&&!state.pair&&!menu.page&&this.driving){
      menu.show('pause')
      menu.go('phone')
    }
    this.online=this.armed=false
    this.clear()
    this.update(status)
  }
  arm(){
    if(!this.online)return
    if(!this.armed&&this.pedals)return
    this.armed=true
    if(this.app.menu.page==='phone')this.app.menu.close()
    this.sync()
  }
  sync(){
    if(!this.online)return
    const page=this.app.menu.page
    const next=!this.armed?'arm':!page?'drive':page==='finish'?'finish':'menu'
    if(next===this.mode)return
    this.mode=next
    this.clear()
    this.room.view(this.id,phoneView(next))
  }
  receive({playerId,input,recovered}){
    if(playerId!==this.id||!this.online||globalThis.document?.hidden||this.app.lost||this.app.saving)return
    const {app}=this,{menu}=app
    this.sync()
    const b=input.buttons
    const prev=this.down
    this.down=b.map(x=>x>.5)
    this.pedals=level(b[6])>.01||level(b[7])>.01
    // A recovered sample is not a fresh press. Require release first.
    if(recovered){this.clear();return}
    if(!this.pedals)this.pedalLock=false
    if(!this.down.some(Boolean))this.blocked=false
    const pressed=i=>!this.blocked&&this.down[i]&&!prev[i]
    if(!this.armed){
      if(pressed(0))this.arm()
      else if(pressed(1)&&menu.page==='phone')menu.back()
      return
    }
    if(menu.page){
      const arrow=directions.find((_,i)=>pressed(i+12))
      const key=arrow||(pressed(1)||pressed(9)?'Escape':pressed(0)?'Enter':null)
      // Host-only actions include pairing, private invitations and file exports.
      const item=menu.items?.[menu.index]?.dataset.action||''
      if(!key||['lobby','exitPair','duoFinish'].includes(menu.page))return
      if(key==='Enter'&&(/^(phoneConnect|phoneStop|duo-|lobby|exitPair)/.test(item)||menu.page==='photo'))return
      menu.key(key)
      this.sync()
      return
    }
    this.sample=input
    for(const i of [9,2,3,4,5])if(pressed(i)){app.action(actions[i]);break}
    this.sync()
  }
  read(v){
    this.sync()
    if(!this.sample||this.app.menu.page||this.blocked)return
    const {axes,buttons:b}=this.sample
    const turn=level(axes[0])-level(-axes[0])
    if(Math.abs(turn)>.03&&Math.abs(turn)>Math.abs(v.turn))v.turn=turn
    if(!this.pedalLock){
      v.throttle=Math.max(v.throttle,level(b[7]))
      v.brake=Math.max(v.brake,level(b[6]))
    }
    if(this.pedals||Math.abs(turn)>.03||b[0])this.driving=true
    v.hand=Math.max(v.hand,level(b[0]))
    v.back=Math.max(v.back,level(b[1]))
  }
}
