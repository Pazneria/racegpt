import {STEP,clamp} from './motion.js';
import {gridCar,tickCars} from './contact.js';

const idle={turn:0,gas:0,brake:0,slide:false};
const fields=['s','d','v','u','yaw','roll','pitch','steer','impact','hits','collision','age','hitX','hitZ','silentUntil','brake','throttle','skid','top'];
const quant=x=>Math.round(x*10000)/10000;
const controls=({turn=0,gas=0,brake=0,slide=false})=>[quant(turn),quant(gas),quant(brake),+!!slide];
function unpack(a){
 if(!Array.isArray(a)||a.length!==4||!a.every(Number.isFinite)||Math.abs(a[0])>1||
    a[1]<0||a[1]>1||a[2]<0||a[2]>1||![0,1].includes(a[3]))return null;
 return {turn:a[0],gas:a[1],brake:a[2],slide:!!a[3]}
}
function decode(row,id,limit){
 if(!Array.isArray(row)||row.length!==fields.length+4||row[0]!==id)return;
 const input=unpack(row[1]);
 if(!input||!Number.isSafeInteger(row[2])||row[2]<0||typeof row[3]!=='boolean')return;
 const c=gridCar({id},0);
 for(let i=0;i<fields.length;i++){
   const v=row[i+4];if(!Number.isFinite(v)||Math.abs(v)>5000)return;
   c[fields[i]]=v
 }
 if(c.s<0||c.s>limit+2||Math.abs(c.d)>7.04||c.v<0||c.v>75||Math.abs(c.u)>22||c.age<0||c.age>181)return;
 c.done=row[3];return {c,input,ack:row[2]}
}

// The host owns all cars, contacts and finish times. Clients predict the whole
// field from the latest snapshot, replaying local controls still in flight.
export class Pack {
 constructor(room,route){
   this.room=room;this.route=route;
   this.cars=room.players.map(p=>gridCar(p,room.grid(p.id)));
   this.inputs=Array(4).fill(idle);this.ack=[0,0,0,0];this.changed=[0,0,0,0];
   this.tick=0;this.revision=-1;this.nextSend=0;this.sequence=0;
   this.pending=[];this.previous='';this.fixes=new Map();this.lastPaint=0
 }
 get mine(){return this.cars.find(c=>c.id===this.room.id)}
 get target(){return clamp(Math.floor(this.room.elapsed/STEP+1e-7),0,21600)}
 leave(id){
   const c=this.cars.find(p=>p.id===id);if(c)c.left=true
 }
 receive(from,m){
   const room=this.room;
   if(room.phase!=='race'||m.round!==room.round)return;
   if(room.host){
     if(!from||m.type!=='input'||!Number.isSafeInteger(m.seq)||m.seq<=this.ack[from]||
        !room.racers.some(p=>p.id===from&&p.time===null))return;
     const input=unpack(m.keys);if(!input)return;
     this.inputs[from]=input;this.ack[from]=m.seq;this.changed[from]=this.target;
     return
   }
   if(from!==0||m.type!=='field'||!Number.isInteger(m.tick)||m.tick<=this.revision||
     m.tick>this.target+60||!Array.isArray(m.rows)||m.rows.length!==this.cars.length)return;
   const rows=m.rows.map((row,i)=>decode(row,this.cars[i].id,this.route.length));
   if(rows.some(r=>!r))return;
   const before=this.cars;
   this.cars=rows.map(({c,input,ack},i)=>{
     this.inputs[c.id]=input;this.ack[c.id]=ack;c.left=before[i].left;return c
   });
   this.revision=this.tick=m.tick;
   this.pending=this.pending.filter(q=>q.seq>this.ack[room.id]);
   this.simulate(this.target,true);
   // Only the visual offsets are eased. Never feed them into collision physics.
   this.cars.forEach((c,i)=>{
     const last=before[i],fix=this.fixes.get(c.id)||{s:0,d:0};
     this.fixes.set(c.id,{s:clamp(last.s+fix.s-c.s,-.85,.85),d:clamp(last.d+fix.d-c.d,-.32,.32)})
   })
 }
 simulate(target,replay=false){
   let j=0;
   if(target-this.tick>120){
     // Avoid seconds of stale acceleration if a browser suspended the host tab.
     this.inputs.fill(idle);this.tick=target-120;
     for(const c of this.cars)if(!c.done)c.age=this.tick*STEP
   }
   while(this.tick<target){
     if(replay)while(j<this.pending.length&&this.pending[j].tick<=this.tick)
       this.inputs[this.room.id]=this.pending[j++].input;
     tickCars(this.cars,this.route,this.inputs);this.tick++
   }
 }
 field(){
   return this.room.message('field',{tick:this.tick,rows:this.cars.map(c=>
     [c.id,controls(this.inputs[c.id]),this.ack[c.id],c.done,...fields.map(k=>quant(c[k]))])})
 }
 drive(keys){
   const r=this.room,id=r.id,target=this.target;
   if(r.phase!=='race'||r.elapsed<0)return;
   const input=r.me.time===null?keys:idle;
   this.inputs[id]=input;
   if(!r.host){
     const packet=controls(input),sig=packet.join(',');
     if((sig!==this.previous&&target>=this.nextSend)||target>=this.nextSend+10){
       this.previous=sig;this.nextSend=target+2;
       this.pending.push({seq:++this.sequence,tick:this.tick,input});
       if(this.pending.length>90)this.pending.shift();
       r.send(0,r.message('input',{seq:this.sequence,keys:packet}))
     }
   }else{
     for(const p of r.racers)if(p.id&&target-this.changed[p.id]>60)this.inputs[p.id]=idle
   }
   this.simulate(target);
   if(!r.host)return;
   const finished=this.cars.filter(c=>!c.left&&c.done&&r.players.find(p=>p.id===c.id)?.time===null);
   if(target>=this.nextSend||finished.length){
     this.nextSend=target+4;r.send(null,this.field())
   }
   if(finished.length){
     for(const c of finished)r.players.find(p=>p.id===c.id).time=c.age;
     r.until=Math.min(r.until,r.now()+45000);
     if(r.racers.every(p=>p.time!==null))r.end();else r.sync()
   }
 }
 view(){
   const t=this.room.now(),decay=Math.exp(-Math.max(0,t-this.lastPaint)/42);
   this.lastPaint=t;
   return this.cars.filter(c=>!c.left).map(c=>{
     const p=this.room.players.find(p=>p.id===c.id),fix=this.fixes.get(c.id);
     const shown={...c,name:p.name,done:p.time!==null};
     if(fix){shown.s+=fix.s*=decay;shown.d+=fix.d*=decay}
     return shown
   })
 }
}
