import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {STEP,car,track,stages,drive,playback,timeAt,advance,resetAt,pilot,clock} from '../src/solaro/motion.js';
import {scenery} from '../src/solaro/coast.js';
import {makeCar} from '../src/solaro/berlinetta.js';
import {recorder,personal,pbKey,save} from '../src/solaro/records.js';
import {transmission} from '../src/solaro/motor.js';

const memory=new Map();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:key=>memory.get(key),setItem:(key,value)=>memory.set(key,value)
}});
globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){}})})};
const index=fs.readFileSync('index.html','utf8');
assert.doesNotMatch(index,/classic|start\.ts/i);
assert.ok(index.includes('/src/solaro/entry.js'));
assert.doesNotMatch(fs.readFileSync('src/solaro/entry.js','utf8'),/start\.ts|\?classic/);
for(const name of ['hud','game']){
 const source=fs.readFileSync('src/solaro/'+name+'.js','utf8');
 for(const [,id] of source.matchAll(/el\('([a-zA-Z0-9]+)'\)/g)){
   assert.ok(index.includes('id="'+id+'"')||['dismiss','rewind'].includes(id),'Missing '+id)
 }
}

for(const stage of stages){
 const r=track(stage),times=[];
 assert.ok(r.table.every(p=>Object.values(p).every(Number.isFinite)));
 for(let i=0;i<3;i++){
   const run=drive(r,i);times.push(run.time);
   assert.equal(run.hits,0);
   assert.equal(run.splits.length,2);
   assert.ok(run.time<90&&run.frames.at(-1)[0]>=r.length);
   for(let j=0;j<2;j++)assert.ok(Math.abs(timeAt(run,r.splits[j])-run.splits[j])<=STEP+.0001);
   for(let s=4;s<r.length-1;s+=6){
     const t=timeAt(run,s),p=playback(run,t);
     assert.ok(Math.abs(p.s-s)<.012);
     assert.ok(Math.abs(p.d)<=7.03)
   }
   const c=car(),log=recorder(c,r),auto=pilot(r,i);
   let acc=0;
   for(let frame=0;c.s<r.length&&frame<20000;frame++){
     acc+=1/[24,30,60,144][frame%4];
     while(acc>=STEP&&c.s<r.length){advance(c,r,auto(c));log.tick();acc-=STEP}
   }
   const record=log.finish();
   assert.equal(record.time,run.time);
   assert.deepEqual(record.splits,run.splits);
   assert.deepEqual(record.frames,run.frames);
   assert.ok(save(pbKey(r),JSON.stringify(record)));
   assert.deepEqual(personal(r),JSON.parse(JSON.stringify(record)));
   record.frames[4][0]=-42;
   save(pbKey(r),JSON.stringify(record));assert.equal(personal(r),null);
   log.invalidate();assert.equal(log.finish(),null);
   resetAt(c,r.splits[1]);assert.equal(c.s,r.splits[1]);assert.equal(c.age,run.time)
 }
 assert.ok(times[0]>times[1]&&times[1]>times[2]);
 const idle=car();
 for(let i=0;i<120;i++)advance(idle,r,{});
 assert.equal(idle.s,0);
 for(let i=0;i<220;i++)advance(idle,r,{gas:1});
 const speed=idle.v;advance(idle,r,{brake:1});assert.ok(speed>idle.v);
 const wide=car();
 while(wide.s<r.length&&wide.age<100)advance(wide,r,{gas:1});
 assert.ok(wide.hits>0&&wide.age>times[0]);
 const scene=new T.Scene(),sky=new T.Texture(),env=scenery(scene,r,sky);
 const camera=new T.PerspectiveCamera();
 for(const ghost of [false,true]){
   const body=makeCar(sky,r.id==='luna',ghost);scene.add(body.group);
   const run=drive(r,2);
   for(let i=0;i<run.time;i+=.15){
     const c=playback(run,i),p=r.pose(c.s,c.d);
     body.update(p,c,env.shade(c.s),.5,.6);env.update(camera,c.s,i);
     assert.ok(transmission(c.v).rev<=1)
   }
 }
 scene.updateMatrixWorld();
 scene.traverse(m=>{
   assert.ok(m.matrixWorld.elements.every(Number.isFinite));
   if(m.geometry)for(const a of Object.values(m.geometry.attributes))assert.ok(a.array.every(Number.isFinite))
 });
 assert.ok(env.polys>30000);
 console.log(stage.name,times.map(clock).join(' / '),env.polys,'scenery triangles')
}
console.log('Riviera tests passed');
