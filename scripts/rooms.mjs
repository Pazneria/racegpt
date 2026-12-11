import assert from 'node:assert/strict';
import {Room,nickname} from '../src/solaro/race-room.js';
import {stages,track,car,pilot,advance} from '../src/solaro/motion.js';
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
   const r=track(stage),cars=clients.map(c=>({...car(),d:c.grid()}));
   const drive=clients.map((_,id)=>pilot(r,(id+1)%3));
   while(host.elapsed<87&&host.phase!=='results'){
     tick(4);
     for(let j=0;j<n;j++){
       let c=cars[j],client=clients[j];
       while(c.age+1/120<=client.elapsed&&c.s<r.length)advance(c,r,drive[j](c));
       client.update(c);
       if(client.elapsed>5&&client.elapsed<10){
         assert.equal(client.others().length,n-1);
         for(const p of client.others())assert.ok(Math.abs(p.s-cars[p.id].s)<11)
       }
     }
   }
   tick(30);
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
 host.receive(1,{type:'move',round:host.round,pose:[NaN,0,0,0,0,0,0,0,0]});assert.equal(host.history.size,0);
 host.receive(1,{type:'finish',round:host.round,time:45});assert.equal(host.players[1].time,null);
 host.drop(1);assert.equal(host.phase,'results');host.reset();assert.equal(host.players.length,1)
}
{
 const {clients:[host,a,b],tick}=group(3);
 a.ready();b.ready();tick(20);host.prepare();tick(20);host.loaded();a.loaded();b.loaded();tick(10500);
 host.finish(1,46);host.drop(2);tick(9100);
 assert.equal(host.phase,'results');assert.equal(a.standings()[0].id,1)
}
console.log('Ready gates, disconnects, timeouts and malformed packets passed');
