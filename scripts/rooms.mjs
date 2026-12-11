import assert from 'node:assert/strict';
import {Room,nickname} from '../src/solaro/race-room.js';
import {stages,track,pilot} from '../src/solaro/motion.js';
import {tickCars,gridCar} from '../src/solaro/contact.js';
import {codeFrom} from '../src/solaro/link.js';

assert.equal(codeFrom('https://pazneria.github.io/racegpt/#room=Abcde-fghjk'),'ABCDEFGHJK');
assert.equal(codeFrom('BAD!CODE!1'),'');
assert.ok(!nickname('<script>').includes('<'));

function group(n){
 let ms=5000;
 const queue=[],clients=[],skew=[0,-2100,9108,-3400];
 function send(from,to,message,except){
   for(let i=0;i<n;i++)if(i!==from&&i!==except&&(to===null||i===to))
     queue.push({from,to:i,msg:structuredClone(message),at:ms+35})
 }
 for(let i=0;i<n;i++){
   clients.push(new Room({host:!i,name:'Car '+i,index:0,now:()=>ms+skew[i],send:(...args)=>send(i,...args),event(){}}))
 }
 const tick=(steps=1)=>{
   while(steps--){
     ms+=5;
     while(queue[0]?.at<=ms){
       const {from,to,msg}=queue.shift();clients[to].receive(from,msg)
     }
     clients[0].check()
   }
 };
 for(let i=1;i<n;i++)assert.ok(clients[0].admit(i,'Car '+i));
 tick(40);
 return {clients,tick}
}
for(const n of [2,3,4]){
 const {clients,tick}=group(n),host=clients[0];
 assert.ok(!host.canStart);
 assert.ok(!host.admit(1,'Duplicate'));
 for(const [i,c] of clients.entries()){
   assert.equal(c.id,i);assert.equal(c.players.length,n);assert.equal(c.me.name,'Car '+i);
   if(i)c.ready()
 }
 tick(20);assert.ok(host.canStart);
 for(const [i,stage] of stages.entries()){
   host.change(i);tick(16);
   assert.ok(!host.canStart);
   for(const c of clients.slice(1))c.ready();
   tick(16);host.prepare();tick(16);
   assert.ok(!host.admit(3,'Late arrival'));
   assert.ok(clients.every(c=>c.phase==='loading'));
   clients.slice(0,-1).forEach(c=>c.loaded());tick(510);
   assert.equal(host.phase,'loading');
   clients.at(-1).loaded();tick(25);
   assert.ok(clients.every(c=>c.phase==='race'&&c.elapsed===host.elapsed));
   assert.equal(new Set(clients.map(c=>c.grid())).size,n);
   const r=track(stage),cars=host.pack.cars;
   const drive=clients.map((_,id)=>pilot(r,(id+1)%3));
   while(host.elapsed<87&&host.phase!=='results'){
     tick(4);
     for(let j=0;j<n;j++){
       const client=clients[j];
       client.pack.drive(drive[j](client.pack.mine));
       if(client.elapsed>5&&client.elapsed<10){
         assert.equal(client.pack.view().length,n);
         for(const p of client.pack.view())assert.ok(Math.abs(p.s-cars[p.id].s)<11)
       }
     }
   }
   tick(30);
   assert.ok(cars.every(c=>c.done));
   const times=cars.map(c=>c.age).sort((a,b)=>a-b);
   for(const c of clients){
     assert.equal(c.phase,'results');
     assert.deepEqual(c.standings().map(p=>p.time),times)
   }
   host.reset();tick(20);
   assert.ok(clients.every(c=>c.phase==='lobby'&&!c.me.ready))
 }
 console.log(n,'drivers completed 3 races with 70 ms RTT, clock skew, staggered loading, and identical results')
}
{
 const {clients:[host,guest],tick}=group(2);
 guest.ready();tick(20);host.prepare();tick(7200);assert.equal(host.phase,'lobby');
 guest.ready();tick(20);host.prepare();tick(20);host.loaded();guest.loaded();tick(750);
 host.receive(1,{type:'input',round:host.round,seq:5,keys:[NaN,1,1,1]});assert.equal(host.pack.ack[1],0);
 host.receive(1,{type:'finish',round:host.round,time:45});assert.equal(host.players[1].time,null);
 host.drop(1);assert.equal(host.phase,'results');host.reset();assert.equal(host.players.length,1)
}
{
 const {clients:[host,a,b],tick}=group(3);
 a.ready();b.ready();tick(20);host.prepare();tick(20);host.loaded();a.loaded();b.loaded();tick(10500);
 host.pack.cars[1].age=46;host.pack.cars[1].done=true;host.pack.drive({});host.drop(2);tick(9100);
 assert.equal(host.phase,'results');assert.equal(a.standings()[0].id,1)
}
console.log('Ready gates, disconnects, timeouts and malformed packets passed');

// Contact regression: a car can catch and push a slower driver, even with delay.
for(const hitter of [0,1]){
 const {clients,tick}=group(2),[host,guest]=clients;
 guest.ready();tick(20);host.prepare();tick(20);host.loaded();guest.loaded();tick(687);
 assert.equal(host.elapsed,0);
 const lead=host.pack.cars[1-hitter],rear=host.pack.cars[hitter];
 Object.assign(lead,{s:54,d:0,v:9});Object.assign(rear,{s:34,d:0,v:74});
 let closest=Infinity;
 for(let i=0;i<42;i++){
   tick(4);for(const client of clients)client.pack.drive({});
   closest=Math.min(closest,lead.s-rear.s);
   assert.ok(lead.s-rear.s>=4.4799);
   if(i>6)assert.ok(guest.pack.view().every(c=>Math.abs(host.pack.cars[c.id].s-c.s)<.95))
 }
 assert.ok(closest<4.7&&lead.v>45&&rear.v<35);
 assert.equal(rear.hits,1);assert.equal(lead.hits,1);
 assert.ok(guest.pack.cars.every(c=>c.hits===1));
 const field=host.pack.field();field.rows[0][4]=Infinity;field.tick+=2;
 const rev=guest.pack.revision;guest.receive(0,field);assert.equal(guest.pack.revision,rev)
}
{
 const r=track(stages[0]);
 const a=gridCar({id:0},-1.2),b=gridCar({id:1},1.2);
 Object.assign(a,{v:45,u:11});b.v=45;
 for(let i=0;i<12;i++)tickCars([a,b],r,[]);
 assert.ok(b.u>3&&b.d-a.d>=2.2199&&a.hits===1&&b.hits===1);
 const cars=[.20,2.42,4.64,6.86].map((d,id)=>({...gridCar({id},d),v:15}));
 for(let i=0;i<240;i++){
   tickCars(cars,r,cars.map((c,j)=>({turn:j===0?1:0,gas:1})));
   assert.ok(cars.every(c=>Math.abs(c.d)<=7.03));
   // The rail slows the outside car, so it can drop behind the others.
   for(const a of cars)for(const b of cars)if(a.id<b.id&&Math.abs(a.s-b.s)<3.8)
     assert.ok(Math.abs(a.d-b.d)>2.16)
 }
 const pass=[{...gridCar({id:0},-1.35),v:70},{...gridCar({id:1},1.35),v:20,s:10}];
 for(let i=0;i<62;i++)tickCars(pass,r,[]);
 assert.ok(pass[0].s>pass[1].s&&pass.every(c=>!c.hits))
}
console.log('Rear impacts, sideswipes, rail squeezes, clean overtakes and field validation passed');
