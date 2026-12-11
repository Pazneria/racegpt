import {stages,clamp,mix,record} from './motion.js';

export const paints=['#ff601f','#1ee3ff','#c890ff','#b7f439'];
export const names=['Ember','Lagoon','Violet','Lime'];
export const nickname=text=>String(text??'').normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,16);
const course=n=>Number.isInteger(n)&&!!stages[n];
const slot=n=>Number.isInteger(n)&&n>=0&&n<paints.length;
const driver=(id,name)=>({id,name:nickname(name)||names[id],ready:false,loaded:false,left:false,time:null});
const finite=Number.isFinite;
const validPose=(a,length)=>Array.isArray(a)&&a.length===9&&a.every(finite)&&a[0]>=0&&a[0]<length+1.5&&
 Math.abs(a[1])<=7.05&&a[2]>=0&&a[2]<=76&&a.slice(3,8).every(n=>Math.abs(n)<=1)&&a[8]>=0&&a[8]<250;

// The host sends the grid and start time. Each client runs its own car locally.
// All game messages travel over an ordered connection. A sender never chooses its slot.
export class Room {
 constructor({host,name,index,now=()=>performance.now(),send,event}){
   this.host=host;this.now=now;this.send=send;this.event=event;this.id=host?0:-1;
   this.players=host?[driver(0,name)]:[];this.index=index;this.round=0;
   this.phase='lobby';this.offset=0;this.bestPing=Infinity;this.history=new Map();
   this.start=0;this.until=0;this.lastSent=-Infinity
 }
 get me(){return this.players.find(p=>p.id===this.id)}
 get racers(){return this.players.filter(p=>!p.left)}
 get canStart(){return this.host&&this.phase==='lobby'&&this.players.length>1&&this.players.every(p=>!p.id||p.ready)}
 get length(){return stages[this.index].length}
 get elapsed(){return (this.now()+this.offset-this.start)/1000}
 grid(id=this.id){return (this.players.findIndex(p=>p.id===id)-(this.players.length-1)*.5)*3.12}
 message(type,fields={}){return {type,round:this.round,...fields}}
 admit(id,name){
   if(!this.host||this.phase!=='lobby'||!slot(id)||this.players.some(p=>p.id===id))return false;
   this.players.push(driver(id,name));this.players.sort((a,b)=>a.id-b.id);
   this.send(id,this.message('welcome',{id}));
   this.sync();return true
 }
 sync(){
   this.send(null,this.message('room',{index:this.index,phase:this.phase,players:this.players.map(p=>({...p})),start:this.start,until:this.until}));
   this.event(this.phase)
 }
 ready(){
   if(!this.host&&this.me&&this.phase==='lobby')this.send(0,this.message('ready',{value:!this.me.ready}))
 }
 change(index){
   if(!this.host||this.phase!=='lobby'||!course(index))return;
   this.index=index;for(const p of this.players)p.ready=false;this.sync()
 }
 reset(){
   if(!this.host)return;
   this.players=this.racers.map(p=>driver(p.id,p.name));
   this.phase='lobby';this.until=0;this.start=0;this.history.clear();this.sync()
 }
 prepare(){
   if(!this.canStart)return;
   this.round++;this.history.clear();this.lastSent=-Infinity;
   this.phase='loading';this.until=this.now()+35000;this.sync()
 }
 loaded(){
   if(this.phase!=='loading')return;
   if(this.host){this.me.loaded=true;this.check()}else this.send(0,this.message('loaded'))
 }
 drop(id){
   if(!this.host)return;
   const p=this.players.find(p=>p.id===id);
   if(!p||!id||p.left)return;
   p.left=true;this.history.delete(id);
   if(this.phase==='lobby')this.players=this.racers;
   if(this.phase==='loading'){this.reset();return}
   if(this.phase==='race'&&this.racers.length===1){this.end();return}
   this.sync();this.check()
 }
 check(){
   if(!this.host)return;
   if(this.phase==='loading'){
     if(this.now()>this.until){this.reset();return}
     if(this.players.every(p=>p.loaded)){
       this.phase='race';this.start=this.now()+3400;this.until=this.start+180000;this.sync()
     }
   }else if(this.phase==='race'){
     if(this.racers.every(p=>p.time!==null)||this.now()>=this.until)this.end()
   }
 }
 end(){
   this.phase='results';this.sync()
 }
 ping(){if(!this.host&&this.id!==-1)this.send(0,{type:'ping',at:this.now()})}
 // Sample the moving cars at 20 Hz. Finish packets are reliable and unthrottled.
 update(c){
   if(this.phase!=='race'||!this.me||this.me.time!==null||this.elapsed<0)return;
   if(c.s>=this.length){
     if(this.host)this.finish(0,c.age);
     else if(!this.sentFinish){
       this.sentFinish=true;this.send(0,this.message('finish',{time:c.age}))
     }
   }else if(this.now()-this.lastSent>=49){
     this.lastSent=this.now();
     this.send(this.host?null:0,this.message('move',{id:this.id,pose:record(c)}))
   }
 }
 finish(id,time){
   const p=this.players.find(p=>p.id===id);
   if(!p||p.left||p.time!==null||!finite(time)||time<this.length/100||time>this.elapsed+.5||time>181)return;
   p.time=time;this.until=Math.min(this.until,this.now()+45000);
   if(this.racers.every(p=>p.time!==null))this.end();else this.sync()
 }
 receive(from,m){
   if(!m||typeof m!=='object')return;
   if(this.host){
     const player=this.players.find(p=>p.id===from&&!p.left&&from!==0);
     if(!player)return;
     if(m.type==='ping'&&finite(m.at)){this.send(from,{type:'pong',at:m.at,server:this.now()});return}
     if(m.round!==this.round)return;
     if(m.type==='ready'&&this.phase==='lobby'){player.ready=m.value===true;this.sync()}
     if(m.type==='loaded'&&this.phase==='loading'){player.loaded=true;this.check()}
     if(m.type==='finish'&&this.phase==='race')this.finish(from,m.time)
   }else{
     if(from!==0)return;
     if(m.type==='welcome'&&slot(m.id)&&m.id&&this.id===-1){this.id=m.id;this.ping();return}
     if(m.type==='pong'&&finite(m.at)&&finite(m.server)){
       const rtt=this.now()-m.at;
       if(rtt>=0&&rtt<this.bestPing&&this.phase!=='race'){
         this.bestPing=rtt;this.offset=m.server-(this.now()-rtt*.5)
       }
       return
     }
     if(m.type==='room'){
       if(!course(m.index)||!Array.isArray(m.players)||m.players.length>4||!m.players.every(p=>p&&slot(p.id)&&typeof p.name==='string'&&(p.time===null||finite(p.time)))||
         new Set(m.players.map(p=>p.id)).size!==m.players.length||!m.players.some(p=>p.id===this.id)||
         !['lobby','loading','race','results'].includes(m.phase)||!finite(m.start)||!finite(m.until)||!Number.isInteger(m.round)||m.round<this.round)return;
       const transition=m.phase!==this.phase||m.round!==this.round;
       this.players=m.players.map(p=>({...driver(p.id,p.name),loaded:!!p.loaded,ready:!!p.ready,left:!!p.left,time:p.time}));
       this.index=m.index;this.phase=m.phase;this.round=m.round;
       this.start=m.start;this.until=m.until;
       if(transition&&m.phase==='loading'){
         this.sentFinish=false;this.history.clear();this.lastSent=-Infinity;this.ping()
       }
       this.event(this.phase);return
     }
   }
   if(m.type!=='move'||this.phase!=='race'||m.round!==this.round||!validPose(m.pose,this.length))return;
   const id=this.host?from:m.id;
   if(id===this.id||!this.racers.some(p=>p.id===id))return;
   const a=this.history.get(id)||[],prev=a.at(-1),v=m.pose;
   if(v[8]>this.elapsed+.6||prev&&prev[8]>=v[8])return;
   a.push(v);if(a.length>8)a.shift();this.history.set(id,a);
   if(this.host)this.send(null,this.message('move',{id,pose:v}),id)
 }
 // A short interpolation window hides normal network jitter. Extrapolation
 // ends after 120 ms so a lost connection can't drive a car around the course.
 sample(p){
   const f=this.history.get(p.id)||[],time=Math.max(0,this.elapsed-.086);
   let i=f.findIndex(a=>a[8]>time);
   if(i<0)i=f.length;
   const a=f[i-1]||f[0]||[0,this.grid(p.id),0,0,0,0,0,0,0],b=f[i]||a;
   const t=clamp((time-a[8])/Math.max(.001,b[8]-a[8]),0,1),q=k=>mix(a[k],b[k],t);
   return {id:p.id,name:p.name,s:p.time===null?Math.min(this.length,q(0)+q(2)*clamp(time-b[8],0,.12)):this.length,
     d:q(1),v:q(2),yaw:q(3),roll:q(4),pitch:q(5),brake:q(6),steer:q(7),age:time,done:p.time!==null}
 }
 others(){return this.racers.filter(p=>p.id!==this.id).map(p=>this.sample(p))}
 standings(){
   return [...this.players].sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||Number(a.left)-Number(b.left)||a.id-b.id)
 }
}
