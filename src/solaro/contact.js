import {car,advance,clamp,STEP} from './motion.js';

// A narrow rectangle with round corners fits the nose, doors and tail.
// Distances are in metres along and across the local road tangent.
const edge=7.03;
const halfStraight=1.94,halfSide=.81,radius=.30;
const length=2*(halfStraight+radius),width=2*(halfSide+radius);
const speed=c=>Math.sqrt(Math.max(0,c.v*c.v-c.u*c.u));
function mark(c,x,z,force){
 if(force<1.65||c.age<(c.silentUntil||0))return;
 c.hits++;c.impact=Math.max(c.impact,clamp(force/19,.18,1));
 c.silentUntil=c.age+.18;
 c.hitX=clamp(x,-1,1)*1.06;c.hitZ=-clamp(z,-1,1)*2.13
}
function pair(a,b,route){
 const x=b.d-a.d;
 if(Math.abs(x)>width||Math.abs(b.s-a.s)>length*1.3)return;
 const scale=clamp(1-route.at((a.s+b.s)*.5).k*(a.d+b.d)*.5,.78,1.25);
 const z=(b.s-a.s)*scale;
 if(Math.abs(z)>length)return;
 const dx=Math.abs(x)-2*halfSide,dz=Math.abs(z)-2*halfStraight;
 let nx=0,nz=0,depth;
 if(dx>0&&dz>0){
   const dist=Math.hypot(dx,dz);
   if(dist>=2*radius)return;
   nx=dx/dist*Math.sign(x);nz=dz/dist*Math.sign(z);depth=2*radius-dist
 }else if(dx>dz){
   nx=x<0?-1:1;depth=width-Math.abs(x)
 }else{
   nz=z<0?-1:1;depth=length-Math.abs(z)
 }
 if(depth<=0)return;
 // Give each car half the separation. Redirect the rest if one is on a rail.
 const push=(depth+.0001)*nx,oldA=a.d,oldB=b.d;
 a.d=clamp(a.d-push*.5,-edge,edge);
 b.d=clamp(b.d+push+a.d-oldA,-edge,edge);
 a.d=clamp(oldA+b.d-oldB-push,-edge,edge);
 const along=(depth+.0001)*nz/scale;
 const as=a.s,bs=b.s;
 a.s=Math.max(0,as-along*.5);b.s=Math.max(0,bs+along+a.s-as);
 a.s=Math.max(0,as+b.s-bs-along);
 const va=speed(a),vb=speed(b);
 const closing=(a.u-b.u)*nx+(va-vb)*nz;
 if(closing<=0)return;
 const impulse=closing*(closing>2?.63:.5);
 function apply(c,forward,side){
   c.u=clamp(c.u+impulse*nx*side,-22,22);
   const vz=Math.max(0,forward+impulse*nz*side);
   c.v=Math.min(75,Math.hypot(vz,c.u));
   if(closing>1.65){
     c.roll=clamp(c.roll+side*nx*closing*.006,-.095,.095);
     c.pitch=clamp(c.pitch+side*nz*closing*.002,-.048,.048)
   }
   mark(c,-side*nx,-side*nz,closing)
 }
 apply(a,va,-1);apply(b,vb,1)
}

export function tickCars(cars,route,controls){
 for(const c of cars){
   if(c.done||c.left)continue;
   advance(c,route,controls[c.id]||{},STEP);
   if(c.s>=route.length)c.done=true
 }
 // Several passes let a three or four car squeeze propagate in one physics tick.
 for(let pass=0;pass<6;pass++){
   for(let i=0;i<cars.length;i++){
     const a=cars[i];if(a.done||a.left)continue;
     for(let j=i+1;j<cars.length;j++){
       const b=cars[j];if(!b.done&&!b.left)pair(a,b,route)
     }
   }
 }
 for(const c of cars)if(c.s>=route.length)c.done=true
}

export function gridCar(p,d){
 return {...car(),id:p.id,d,done:false,left:false,hitX:0,hitZ:0,silentUntil:0}
}
