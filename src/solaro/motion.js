// The simulation has no graphics, timers or browser dependencies. Metres, seconds, radians.
export const STEP=1/120, SAMPLE=4;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const mix=(a,b,t)=>a+(b-a)*t;
export const PI=Math.PI;
export function rng(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
export const stages=[
 {id:'solaro',name:'Solaro Pass',time:'Sunset',difficulty:'Sport',seed:1548,
  length:2590,splits:[760,1590],bridges:[[625,885],[1960,2150]],tunnels:[[1230,1370]],
  // Station, exit heading (degrees). Cosine joins give continuous curvature.
  bends:[[0,0],[85,0],[238,35],[401,-29],[536,-32],[645,4],[825,7],[973,56],[1095,-19],[1200,-6],[1350,-8],[1475,-55],[1605,32],[1750,8],[1815,13],[1940,-32],[2110,-35],[2255,32],[2375,58],[2490,9],[2590,6]],
  peaks:[[0,34],[340,18],[660,29],[910,33],[1240,20],[1500,27],[1710,19],[1870,24],[2030,36],[2230,29],[2480,15],[2590,15]]},
 {id:'cielo',name:'Porto Cielo',time:'Daylight',difficulty:'Fast',seed:3389,
  length:3260,splits:[1030,2120],bridges:[[240,500],[1550,1830],[2490,2740]],tunnels:[[640,790],[1110,1280]],
  bends:[[0,0],[145,-23],[415,-26],[630,37],[745,37],[955,-22],[1060,8],[1280,6],[1420,53],[1540,7],[1780,3],[1920,-45],[2090,1],[2210,42],[2370,-24],[2460,-12],[2730,-14],[2890,37],[3050,-5],[3260,-9]],
  peaks:[[0,42],[390,23],[610,29],[940,46],[1150,39],[1320,50],[1570,34],[1780,31],[2090,19],[2430,33],[2570,40],[2820,35],[3090,17],[3260,15]]},
 {id:'luna',name:'Luna Alta',time:'Midnight',difficulty:'Technical',seed:7081,
  length:2840,splits:[900,1920],bridges:[[810,954],[1700,1960],[2360,2500]],tunnels:[[390,542],[1280,1410],[2100,2200]],
  bends:[[0,0],[70,0],[188,-37],[310,50],[404,31],[535,30],[646,-31],[762,36],[935,31],[1060,-51],[1170,-2],[1280,-45],[1410,-41],[1535,48],[1650,-7],[1760,-25],[1920,-20],[2010,28],[2110,-11],[2210,-11],[2330,54],[2500,49],[2610,-23],[2720,25],[2840,11]],
  peaks:[[0,26],[300,43],[510,27],[720,41],[980,33],[1130,21],[1320,30],[1560,17],[1740,28],[2020,34],[2260,17],[2470,23],[2720,14],[2840,16]]}
];
export const paceNames=['Touring','Sport','Apex'];
export const inside=(ranges,s)=>ranges.some(([a,b])=>s>=a&&s<b);
const wave=(list,s)=>{
  let i=1;
  while(i<list.length-1&&s>list[i][0])++i;
  const [a,x]=list[i-1],[b,y]=list[i];
  return mix(x,y,.5-.5*Math.cos(PI*clamp((s-a)/(b-a),0,1)))
};
export function track(spec){
  const n=spec.length+250,table=[],turns=[];
  let x=0,z=0;
  const angle=s=>wave(spec.bends,s)*PI/180;
  for(let s=0;s<=n;s++){
    const h=angle(s),k=(angle(s+1)-angle(s-1))*.5;
    const y=wave(spec.peaks,s),grade=(wave(spec.peaks,s+1)-wave(spec.peaks,s-1))*.5;
    const bank=-clamp(k*5,-.095,.095);
    if(s){x+=Math.sin(angle(s-.5));z-=Math.cos(angle(s-.5))}
    table.push({s,x,y,z,h,k,bank,grade,sin:Math.sin(h),cos:Math.cos(h)})
  }
  for(let i=1;i<spec.bends.length;i++){
    const [a,x]=spec.bends[i-1],[b,y]=spec.bends[i];
    if(Math.abs(y-x)<20)continue;
    const peak=Math.abs(table[Math.round((a+b)/2)].k);
    turns.push({a,b,sign:Math.sign(y-x),peak,kmh:Math.min(255,5*Math.floor(3.6*Math.sqrt(29/peak)/5))})
  }
  const at=s=>table[clamp(Math.round(s),0,n)];
  const pose=(s,d=0,e=0)=>{
    const i=clamp(Math.floor(s),0,n-1),t=s-i,a=table[i],b=table[i+1],h=mix(a.h,b.h,t);
    const grade=mix(a.grade,b.grade,t),bank=mix(a.bank,b.bank,t);
    return {x:(s<0?s*a.sin:mix(a.x,b.x,t))+Math.cos(h)*d,y:mix(a.y,b.y,t)+d*bank+e,
      z:(s<0?-s*a.cos:mix(a.z,b.z,t))+Math.sin(h)*d,h,grade,bank}
  };
  return {...spec,table,turns,at,pose}
}
export function car(){
  return {s:0,d:0,v:0,u:0,steer:0,roll:0,yaw:0,pitch:0,impact:0,collision:0,brake:0,throttle:0,skid:0,grass:false,age:0,hits:0,top:0}
}
// A road-relative bicycle approximation. Inward cuts reduce distance; grip is finite.
// The chassis settles toward the tangent, but steering must counter centrifugal force.
export function advance(c,r,input,dt=STEP){
  const {k,grade,bank}=r.at(c.s),v=c.v;
  const hand=!!input.slide,gas=clamp(input.gas||0,0,1),brake=clamp(input.brake||0,0,1);
  c.steer=mix(c.steer,clamp(input.turn||0,-1,1),1-Math.exp(-(input.turn?11:15)*dt));
  c.brake=hand?1:brake;c.throttle=gas;
  const shoulder=clamp((Math.abs(c.d)-5.92)*1.5,0,1);
  const grip=(1-.29*shoulder)*Math.min(1,v/10);
  const turnForce=(29+Math.min(7,v*.2))*grip;
  const accel=c.steer*turnForce*(hand?1.12:1);
  const out=k*v*v+bank*9.81;
  const correction=clamp(out*.40,-14,14);
  const force=accel+correction-out;
  c.u+=dt*(force-c.u*(hand?1.38:3.15));
  c.u=clamp(c.u,-Math.min(22,v*.76),Math.min(22,v*.76));
  c.d+=c.u*dt;
  const side=Math.sign(c.d);
  c.impact=Math.max(0,c.impact-dt*2.8);
  c.collision=Math.max(0,c.collision-dt);
  if(Math.abs(c.d)>7.03){
    c.d=side*7.025;
    if(c.collision===0&&c.u*side>1.05){
      c.impact=clamp(Math.abs(c.u)*.1,.23,1);c.hits++;c.collision=.27;
      c.v=Math.max(0,c.v*(.94-.22*c.impact)-Math.abs(c.u)*.4)
    }
    c.u=-side*Math.abs(c.u)*.31
  }
  c.skid=clamp((Math.abs(c.u)-5.7)/5+(hand?.75:0)+Math.max(0,Math.abs(out)-39)/25,0,1);
  c.grass=!!shoulder;
  const engine=13.9/(1+.013*v),drag=.00122*v*v+.47;
  const a=gas*(1-brake)*engine-26*brake-drag-9.81*grade-shoulder*v*.38-(hand?10.8:0)-c.skid*3.5-Math.abs(c.steer)*1.2;
  c.v=clamp(c.v+a*dt,0,75);
  c.s+=Math.sqrt(Math.max(0,c.v*c.v-c.u*c.u))*dt/clamp(1-k*c.d,.78,1.25);
  c.yaw=mix(c.yaw,Math.atan2(c.u,Math.max(9,c.v))*.72+c.steer*(hand?.26:.064)*grip,1-Math.exp(-11*dt));
  c.roll=mix(c.roll,clamp((accel+correction)*.00155,-.065,.065),1-Math.exp(-7*dt));
  c.pitch=mix(c.pitch,clamp(a*.00145,-.028,.018),1-Math.exp(-6*dt));
  c.top=Math.max(c.top,c.v);c.age+=dt;return c
}
export function resetAt(c,s){
  const {age,hits,top}=c;
  Object.assign(c,car(),{s,age,top,hits,v:s?11:0})
}
export function record(c){
  return [c.s,c.d,c.v,c.yaw,c.roll,c.pitch,c.brake,c.steer,c.age].map(x=>Math.round(x*10000)/10000)
}
export function playback(run,time){
  const f=run.frames,idx=Math.min(f.length-2,Math.max(0,Math.floor(time/(STEP*SAMPLE))));
  const a=f[idx],b=f[idx+1],t=clamp((time-a[8])/Math.max(.0001,b[8]-a[8]),0,1);
  const q=i=>mix(a[i],b[i],t);
  return {s:q(0),d:q(1),v:q(2),yaw:q(3),roll:q(4),pitch:q(5),brake:q(6),steer:q(7),age:time}
}
export function timeAt(run,s){
  const f=run.frames;
  if(s>=f.at(-1)[0])return run.time;
  let lo=0,hi=f.length-1;
  while(lo+1<hi){const mid=(lo+hi)>>1;if(f[mid][0]<s)lo=mid;else hi=mid}
  return mix(f[lo][8],f[hi][8],clamp((s-f[lo][0])/Math.max(.001,f[hi][0]-f[lo][0]),0,1))
}
export function pilot(r,level){
  const pace=[.72,.865,.983][level],limit=new Float32Array(r.length+121);
  let future=74;
  for(let i=limit.length-1;i>=0;i--){
    const max=Math.sqrt(40/Math.max(.0001,Math.abs(r.at(i).k)));
    future=limit[i]=Math.min(pace*74,pace*max,Math.sqrt(future*future+2*(13+level*3)))
  }
  return c=>{
    const goal=limit[Math.round(c.s+4)],curve=r.at(c.s+c.v*.105),out=curve.k*c.v*c.v+9.81*curve.bank;
    const target=clamp(curve.k*110,-1.8,1.8);
    const turn=clamp((out-clamp(out*.40,-14,14)+5.2*(target-c.d)-.9*c.u)/Math.max(28,29+Math.min(7,c.v*.2)),-1,1);
    return {turn,gas:clamp((goal-c.v+.25)/.8,0,1),brake:clamp((c.v-goal)/1.6,0,1)}
  }
}
export function drive(r,level){
  const c=car(),decide=pilot(r,level),frames=[record(c)],splits=[];let tick=0;
  while(c.s<r.length&&tick<36000){
    advance(c,r,decide(c));
    if(c.s>=r.splits[splits.length])splits.push(c.age);
    if(++tick%SAMPLE===0)frames.push(record(c))
  }
  if(tick%SAMPLE)frames.push(record(c));
  return {frames,time:c.age,splits,hits:c.hits,top:c.top}
}
export const clock=t=>{
  const ms=Math.max(0,Math.round(t*1000));
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
