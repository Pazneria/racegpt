import {record,SAMPLE,STEP} from './motion.js';

export const read=key=>{try{return localStorage.getItem('riviera.1.'+key)}catch{return null}};
export const save=(key,value)=>{try{localStorage.setItem('riviera.1.'+key,value);return true}catch{return false}};
export const pbKey=r=>'lap.'+r.id;
export function personal(r){
 try{
   const run=JSON.parse(read(pbKey(r)));
   if(!run||!Number.isFinite(run.time)||run.time<r.length/100||run.time>360)return null;
   if(!Number.isFinite(run.top)||!Number.isInteger(run.hits)||!Array.isArray(run.splits)||run.splits.length!==2||
      !run.splits.every((t,i)=>Number.isFinite(t)&&t>(run.splits[i-1]||0)&&t<run.time))return null;
   const f=run.frames;
   if(!Array.isArray(f)||f.length!==1+Math.ceil(Math.round(run.time/STEP)/SAMPLE)||f[0][0]!==0||f.at(-1)[0]<r.length-.001)return null;
   if(!f.every((a,i)=>Array.isArray(a)&&a.length===9&&a.every(Number.isFinite)&&Math.abs(a[1])<8&&a[2]>=0&&a[2]<=76&&
     a[0]>=0&&a[0]<=r.length+1&&(!i||a[0]>=f[i-1][0])&&Math.abs(a[8]-Math.min(run.time,i*STEP*SAMPLE))<.001))return null;
   return run
 }catch{return null}
}
export function recorder(c,r){
 const frames=[record(c)],splits=[];let ticks=0,valid=true;
 return {
   splits,
   invalidate(){valid=false},
   tick(){
     if(c.age>360)valid=false;
     if(++ticks%SAMPLE===0&&valid)frames.push(record(c));
     if(c.s>=r.splits[splits.length]){splits.push(c.age);return true}
     return false
   },
   finish(){
     if(!valid)return null;
     if(ticks%SAMPLE)frames.push(record(c));
     return {frames,splits,time:c.age,top:c.top,hits:c.hits}
   }
 }
}
