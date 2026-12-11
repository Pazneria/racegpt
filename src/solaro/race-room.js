import {stages,track} from './motion.js';
import {Pack} from './pack.js';

export const paints=['#ff601f','#1ee3ff','#c890ff','#b7f439'];
export const names=['Ember','Lagoon','Violet','Lime'];
export const nickname=text=>String(text??'').normalize('NFKC').replace(/[^\p{L}\p{N} _.-]/gu,'').trim().slice(0,16);
const course=n=>Number.isInteger(n)&&!!stages[n];
const slot=n=>Number.isInteger(n)&&n>=0&&n<paints.length;
const driver=(id,name)=>({id,name:nickname(name)||names[id],ready:false,loaded:false,left:false,time:null});
const finite=Number.isFinite;
// One authoritative race per room. Every driver sends just their own controls.
export class Room {
 constructor({host,name,index,now=()=>performance.now(),send,event}){
   this.host=host;this.now=now;this.send=send;this.event=event;this.id=host?0:-1;
   this.players=host?[driver(0,name)]:[];this.index=index;this.round=0;
   this.phase='lobby';this.offset=0;this.bestPing=Infinity;this.pack=null;
   this.start=0;this.until=0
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
   this.phase='lobby';this.until=0;this.start=0;this.pack=null;this.sync()
 }
 prepare(){
   if(!this.canStart)return;
   this.round++;this.pack=new Pack(this,track(stages[this.index]));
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
   p.left=true;this.pack?.leave(id);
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
 receive(from,m){
   if(!m||typeof m!=='object')return;
   if(m.type==='field'||m.type==='input'){this.pack?.receive(from,m);return}
   if(this.host){
     const player=this.players.find(p=>p.id===from&&!p.left&&from!==0);
     if(!player)return;
     if(m.type==='ping'&&finite(m.at)){this.send(from,{type:'pong',at:m.at,server:this.now()});return}
     if(m.round!==this.round)return;
     if(m.type==='ready'&&this.phase==='lobby'){player.ready=m.value===true;this.sync()}
     if(m.type==='loaded'&&this.phase==='loading'){player.loaded=true;this.check()}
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
         this.pack=new Pack(this,track(stages[this.index]));this.ping()
       }
       if(m.phase==='lobby')this.pack=null;
       for(const p of this.players)if(p.left)this.pack?.leave(p.id);
       this.event(this.phase);return
     }
   }
 }
 standings(){
   return [...this.players].sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||Number(a.left)-Number(b.left)||a.id-b.id)
 }
}
