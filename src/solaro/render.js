import * as T from 'three';
import {clamp,rng} from './motion.js';
import {makeCar} from './berlinetta.js';
import {paints} from './race-room.js';
import {scenery} from './coast.js';

function effects(world,route){
 const count=128,ps=new Float32Array(count*3),cs=new Float32Array(count*3);
 const geom=new T.BufferGeometry();
 geom.setAttribute('position',new T.BufferAttribute(ps,3).setUsage(T.DynamicDrawUsage));
 geom.setAttribute('color',new T.BufferAttribute(cs,3).setUsage(T.DynamicDrawUsage));
 const dots=new T.Points(geom,new T.PointsMaterial({size:.092,vertexColors:true,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
 dots.frustumCulled=false;world.add(dots);
 const parts=Array.from({length:count},()=>({life:0})),rnd=rng(22);
 let slot=0,hits=0;
 return (c,dt)=>{
   if(c.age<.02)for(const p of parts)p.life=0;
   const crash=c.hits>hits;
   hits=c.hits||0;
   const n=crash?47:c.skid>.38&&c.v>9?Math.ceil(dt*62):0;
   for(let i=0;i<n;i++){
     const side=crash?Math.sign(c.d):rnd()<.5?1:-1;
     const contact=crash&&c.age<c.silentUntil;
     const p=parts[slot++%count];
     Object.assign(p,route.pose(c.s-(contact?c.hitZ:crash?0:1.69),c.d+(contact?c.hitX:side*.94),crash?.55:.09),{
       vx:(rnd()-.5)*5-side*1.5,vy:rnd()*(crash?7:2.8),vz:(rnd()-.5)*6,life:.24+.33*rnd(),crash})
   }
   parts.forEach((p,i)=>{
     const j=i*3;
     if((p.life-=dt)<=0){cs[j]=cs[j+1]=cs[j+2]=0;ps[j+1]=-200;return}
     p.vy-=dt*(p.crash?14:3);p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
     ps[j]=p.x;ps[j+1]=p.y;ps[j+2]=p.z;
     cs[j]=p.life*(p.crash?4:.46);cs[j+1]=p.life*(p.crash?1.5:.41);cs[j+2]=p.life*(p.crash?.12:.36)
   });
   geom.attributes.position.needsUpdate=geom.attributes.color.needsUpdate=true
 }
}

export function renderer(canvas){
 const gl=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 const racers=new Map(),tag=new T.Vector3();
 const camera=new T.PerspectiveCamera(57,1,.085,1450);
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let world,land,hero,rival,stage,fx,sky,w,h,lift=0,quality=1,slow=0,burst=0,lastGear=1;
 function resize(){
   w=canvas.clientWidth||innerWidth;h=canvas.clientHeight||innerHeight;
   const scale=Math.min(devicePixelRatio,Math.sqrt(1850000/(w*h)))*quality;
   gl.setSize(Math.max(1,Math.round(w*scale)),Math.max(1,Math.round(h*scale)),false);
   camera.aspect=w/h;camera.updateProjectionMatrix()
 }
 function release(){
   const resources=new Set();
   world?.traverse(m=>{
     if(!m.geometry)return;
     resources.add(m.geometry);resources.add(m.material);
     if(m.material.map)resources.add(m.material.map)
   });
   for(const res of resources)res.dispose();
   racers.clear();sky?.dispose();stage=null;world=null
 }
 async function load(route){
   if(stage===route){resize();return}
   release();
   const texture=await new T.TextureLoader().loadAsync(import.meta.env.BASE_URL+'solaro/'+route.id+'.webp');
   texture.colorSpace=T.SRGBColorSpace;sky=texture;world=new T.Scene();
   land=scenery(world,route,sky);
   hero=makeCar(sky,route.id==='luna');rival=makeCar(sky,route.id==='luna',true);
   world.add(hero.group,rival.group);fx=effects(world,route);
   resize();stage=route;slow=0
 }
 function grid(players,id){
   lift=0;hero.repaint(players.length?paints[id]:'#ff5506');
   for(const model of racers.values())model.group.visible=false;
   for(const p of players){
     if(p.id===id||racers.has(p.id))continue;
     const model=makeCar(sky,stage.id==='luna');
     model.repaint(paints[p.id]);racers.set(p.id,model);world.add(model.group)
   }
 }
 function draw(c,g,view,gear,dt,others=[]){
   if(w!==canvas.clientWidth||h!==canvas.clientHeight)resize();
   if(dt>.039)slow++;else slow=Math.max(0,slow-.5);
   if(slow>32&&quality>.61){quality*=.8;slow=0;resize()}
   const speed=c.v/75,t=c.age;
   const hood=view===2,low=view===1;
   const fov=(hood?68:low?61:55)+speed*(reduced?0:9)+clamp(1.3-camera.aspect,0,1)*16;
   camera.fov=fov;camera.updateProjectionMatrix();
   const portrait=clamp(1-camera.aspect,0,.6);
   const distance=hood?-.95:(low?5.97:6.79)+portrait*4.1+speed*.36;
   // Raise the chase camera when a bumper enters the sightline behind us.
   // The car approaching from the rear stays in the world, even at contact.
   let close=0;
   for(const p of others){
     const gap=c.s-p.s;
     if(!p.done&&gap>0)close=Math.max(close,clamp((13-gap)/7,0,1)*clamp((4.3-Math.abs(c.d-p.d))/2.4,0,1)*clamp(gap/3,0,1))
   }
   lift+= (close-lift)*(1-Math.exp(-dt*(close>lift?25:5)));
   const y=hood?1.24:(low?1.62:2.58+portrait*.64)+lift*(low?1.46:.84);
   const hit=reduced?0:c.impact||0;
   const side=c.d-clamp(c.yaw*.97,-.52,.52);
   const eye=stage.pose(c.s-distance,side,y);
   const front=stage.pose(c.s+(hood?13:10),c.d+c.yaw*(hood?5:2.5),hood?.10:low?-.24:-.29);
   camera.position.set(eye.x+hit*.14*Math.sin(119*t),eye.y+hit*.103*Math.cos(t*99),eye.z);
   camera.lookAt(front.x,front.y,front.z);camera.rotateZ(eye.bank*.55+(reduced?0:c.roll*.25));
   if(gear>lastGear&&!reduced)burst=1;
   lastGear=gear;burst=Math.max(0,burst-dt*6.8);
   hero.group.visible=!hood;
   hero.update(stage.pose(c.s,c.d),c,land.shade(c.s),burst);
   const range=g?Math.hypot(c.s-g.s,c.d-g.d):0;
   rival.group.visible=!!g&&range>1.3&&range<340&&g.s>c.s-2.5;
   if(rival.group.visible)rival.update(stage.pose(g.s,g.d),g,1,0,.64*clamp((range-1.3)/3,0,1));
   if(racers.size){
     camera.updateMatrixWorld();
     for(const model of racers.values())model.group.visible=false;
     for(const p of others){
       const model=racers.get(p.id),ds=p.s-c.s;
       if(!model||p.done||ds>290||ds<-15)continue;
       model.group.visible=true;
       const point=stage.pose(p.s,p.d);
       model.update(point,p,stage.id==='luna'?1.07:land.shade(p.s),0);
       tag.set(point.x,point.y+1.74,point.z).project(camera);
       if(ds>-.5&&ds<100&&Math.abs(tag.x)<.88&&tag.z>0&&tag.z<1&&tag.y<.59&&tag.y>-.54){
         p.screen=[50+tag.x*50,50-tag.y*50]
       }
     }
   }
   land.update(camera,c.s,t);fx(c,dt);gl.render(world,camera)
 }
 return {load,draw,grid,release}
}
