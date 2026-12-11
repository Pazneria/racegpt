import * as T from 'three';
import {inside,mix,clamp,PI,rng} from './motion.js';

export function scenery(world,route,panorama){
 const day=route.id==='cielo',night=route.id==='luna',random=rng(route.seed);
 const horizon=night?'#69568a':day?'#b0daf4':'#ed9076';
 world.fog=new T.FogExp2(horizon,night?.00365:.00275);
 const sky=new T.Mesh(new T.SphereGeometry(1050,72,30),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  uniforms:{tex:{value:panorama},upper:{value:new T.Color(night?'#070e32':day?'#1a63c2':'#173674')}},
  vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 dir;uniform sampler2D tex;uniform vec3 upper;void main(){vec3 d=normalize(dir);
    float x=.5+atan(d.x,-d.z)/3.85;float y=clamp(.043+asin(d.y)*1.48,0.,1.);
    x=1.-abs(1.-abs(x));vec3 col=texture2D(tex,vec2(x,y)).rgb;
    gl_FragColor=vec4(mix(col,upper,smoothstep(.85,1.,y)),1.);
    #include <colorspace_fragment>
  }`}));
 sky.renderOrder=-1000;sky.frustumCulled=false;world.add(sky);
 const water=new T.Mesh(new T.PlaneGeometry(2200,2200),new T.ShaderMaterial({
   uniforms:{t:{value:0},deep:{value:new T.Color(night?'#102242':day?'#0dacc5':'#096394')},
    far:{value:new T.Color(night?'#665687':day?'#77bad9':'#986681')},spec:{value:new T.Color(night?'#e6c3ff':day?'#f5ffef':'#ffcb74')}},
   vertexShader:`varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
   fragmentShader:`varying vec3 p;uniform float t;uniform vec3 deep,far,spec;
   float rand(vec2 v){return fract(sin(dot(v,vec2(42.37,74.21)))*4213.);}
   void main(){vec3 ray=p-cameraPosition;float dist=length(ray);float glint=dot(normalize(ray.xz),vec2(.462,-.887));
    float pattern=sin(p.z*5.8+t*1.3+sin(p.x*1.1+t)+sin(p.x*.42+p.z*1.5))*.5+.5;
    float f=rand(floor(p.xz*vec2(.24,1.1)));float spark=smoothstep(.70,.98,pattern*.64+f*.53);
    vec3 col=mix(deep*(.82+pattern*.26+f*.14),far,smoothstep(70.,670.,dist));
    col+=spec*(.2*spark+pow(max(0.,glint),58.)*(.27+spark*1.5));gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
   }`}));
 water.rotation.x=-PI/2;world.add(water);
 // Generate a seamless, tiled strip of coarse asphalt, painted road marks and shoulder gravel.
 const roadMaterial=new T.ShaderMaterial({
   side:T.DoubleSide,uniforms:{light:{value:new T.Color(night?'#303650':day?'#676877':'#58546a')},
   fogTint:{value:new T.Color(horizon)},night:{value:night?1:0}},
   vertexShader:`attribute float shade;varying vec2 v;varying float lum;varying vec3 p;
    void main(){lum=shade;v=uv;p=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
   fragmentShader:`uniform vec3 light,fogTint;uniform float night;varying vec2 v;varying float lum;varying vec3 p;
    float hash(vec2 p){vec3 a=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);}
    float noise(vec2 u){vec2 a=floor(u),t=fract(u);t=t*t*(3.-2.*t);return mix(mix(hash(a),hash(a+vec2(1,0)),t.x),mix(hash(a+vec2(0,1)),hash(a+1.),t.x),t.y);}
    float stripe(float x,float w){float a=min(.28,fwidth(x)*.5+.004);return 1.-smoothstep(w-a,w+a,abs(x));}
    void main(){
     float d=distance(cameraPosition,p);float x=abs(v.x),z=v.y;
     float lint=hash(floor(v*99.))-.5;float dust=noise(v*vec2(1.8,.45));
     float tire=exp(-pow(abs(x-1.1+sin(z*.033)*.4),2.)*2.)+exp(-pow(abs(x-3.4+sin(z*.033)*.4),2.)*2.);
     vec3 c=light*(.97+noise(v*.18)*.18+dust*.08-tire*.16+lint*.32*(1.-smoothstep(15.,58.,d)));
     float line=max(stripe(x-5.93,.083),stripe(x,.072)*step(mod(z,10.),4.6));
     c=mix(c,vec3(.91,.87,.75),line*.91);
     if(x>6.16)c=mix(vec3(.9,.84,.72),vec3(.93,.088,.021),step(2.,mod(z,4.)))*(.79+.17*dust);
     if(x>6.87)c=light*(1.38+lint*.3+dust*.18);
     if(x>7.53)c*=.55;
     c*=lum;
     c+=vec3(.41,.43,.48)*night*exp(-.042*(v.x*v.x))*smoothstep(3.,10.,d)*(1.-smoothstep(15.,46.,d));
     float fog=1.-exp(-d*d*.000008);gl_FragColor=vec4(mix(c,fogTint,fog),1.);
     #include <colorspace_fragment>
    }`});
 const lit=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
 const roadP=[],roadUV=[],roadS=[],roadIndex=[],cache=new Map();
 const V=(x,y,z)=>({x,y,z}),plus=(a,x,y,z)=>V(a.x+x,a.y+y,a.z+z);
 const on=(s,d=0,y=0)=>route.pose(s,d,y);
 function color(code){
   if(!cache.has(code))cache.set(code,new T.Color(code));
   return cache.get(code)
 }
 let positions=[],colors=[],batch,polys=0;
 function tri(a,b,c,col,k=1){
   if(typeof col==='string')col=color(col);
   for(const p of [a,b,c]){positions.push(p.x,p.y,p.z);colors.push(col.r*k,col.g*k,col.b*k)}
   polys++
 }
 function quad(a,b,c,d,col,k=1){tri(a,b,c,col,k);tri(c,d,a,col,k)}
 const sun=night?.50:day?1.13:1;
 function slab(at,w,h,d,c,k=sun,angle=at.h||0){
   const sn=Math.sin(angle),cs=Math.cos(angle),corner=(i,j)=>plus(at,(w*i*cs-d*j*sn)*.5,0,(w*i*sn+d*j*cs)*.5);
   const a=corner(-1,-1),b=corner(1,-1),cc=corner(1,1),f=corner(-1,1);
   const hi=q=>plus(q,0,h,0),A=hi(a),B=hi(b),C=hi(cc),F=hi(f);
   quad(a,b,B,A,c,k*.82);quad(b,cc,C,B,c,k*.99);quad(cc,f,F,C,c,k*.57);quad(f,a,A,F,c,k*.43);
   quad(A,B,C,F,c,k*1.23);quad(a,b,cc,f,c,k*.37)
 }
 function beam(a,b,width,c,k=sun){
   const d=new T.Vector3(b.x-a.x,b.y-a.y,b.z-a.z).normalize();
   const n=new T.Vector3().crossVectors(d,Math.abs(d.y)>.96?new T.Vector3(0,0,1):new T.Vector3(0,1,0)).normalize().multiplyScalar(width/2);
   const o=new T.Vector3().crossVectors(d,n);
   const corner=(p,j)=>plus(p,n.x*Math.cos(j)+o.x*Math.sin(j),n.y*Math.cos(j)+o.y*Math.sin(j),n.z*Math.cos(j)+o.z*Math.sin(j));
   for(let j=0;j<4;j++){let a0=j*PI/2,a1=(j+1)*PI/2;quad(corner(a,a0),corner(a,a1),corner(b,a1),corner(b,a0),c,k*(.67+.1*j))}
 }
 function lump(base,rx,h,rz,c,k=sun,n=7,cone=0){
   const crown=plus(base,(random()-.5)*rx*.38,h,(random()-.5)*rz*.3);
   let low=[],mid=[];
   for(let i=0;i<n;i++){
     const a=2*PI*i/n,r=.82+.28*random(),x=Math.cos(a)*rx*r,z=Math.sin(a)*rz*r;
     low.push(plus(base,x*.84,0,z*.84));mid.push(plus(base,x,h*(.29+.34*random()),z));
   }
   for(let i=0;i<n;i++){
     const j=(i+1)%n,l=.68+.23*Math.cos((i+.5)*PI*2/n+.43)+random()*.09;
     if(!cone)quad(low[i],mid[i],mid[j],low[j],c,k*l*.66);
     tri(cone?low[i]:mid[i],crown,cone?low[j]:mid[j],c,k*l*(cone?1:1.27));
     if(i>0&&j>0)tri(low[0],low[i],low[j],c,k*.39)
   }
 }
 function pine(p,h,slender){
   const col=random()>.55?'#43654a':'#2e5143';
   const trunk=slender?.14:.52;
   slab(p,.12+h*.018,trunk*h+.38,.14+h*.016,'#614239');
   if(slender){
     lump(plus(p,0,h*.11,0),h*.12,h*.91,h*.118,col,sun,7)
   }else{
     const top=plus(p,0,h*.53,0);
     for(let i=0;i<3;i++){
       let u=plus(top,Math.cos(i*2.1)*h*.23,.08*i*h,Math.sin(i*2.1)*h*.24);
       beam(plus(p,0,h*.37,0),u,h*.034,'#694832');
       lump(u,h*.355,h*(.32+random()*.10),h*.31,col,sun*(.85+i*.18),7)
     }
   }
 }
 function villa(p,w,h,d){
   const tint=['#f9e4c4','#ffd5a0','#efbc91','#fff3df'][Math.floor(random()*4)];
   p={...p,h:0};slab(p,w,h,d,tint);
   const b=plus(p,0,h,0);
   slab(b,w+.43,.25,d+.44,'#b25131');
   const a=plus(b,-w*.52,.21,-d*.53),c=plus(b,w*.52,.21,-d*.53),e=plus(b,w*.52,.21,d*.53),f=plus(b,-w*.52,.21,d*.53);
   const rr=plus(b,0,1.49,-d*.36),ss=plus(b,0,1.49,d*.36);
   quad(a,rr,ss,f,'#9b462b',sun*.69);quad(c,e,ss,rr,'#ce6932',sun);tri(rr,c,a,'#c5693b',sun);tri(f,e,ss,'#a34e32',sun);
   for(let row=1;row<=Math.floor(h/3.4);row++)for(let i=-1;i<2;i++){
     const y=h-3.3*row+.68;
     const x=i*w*.304;
     const wc=night&&random()>.35?'#ffcb67':'#294056';
     const pt=(a,b)=>plus(p,x+a,y+b,d*.5+.025);
     quad(pt(-.52,0),pt(.52,0),pt(.52,1.76),pt(-.52,1.76),wc);
     const side=(a,b)=>plus(p,w*.5+.025,y+b,x+a);
     if(Math.abs(x)+.5<d/2)quad(side(-.5,0),side(.5,0),side(.5,1.76),side(-.5,1.76),wc);
     if(row===1)slab(pt(0,-.32),1.62,.14,.8,'#eee0c5')
   }
 }
 const roadStart=-70, roadEnd=route.length+171;
 function roofShade(s){
   let k=1;
   for(const [lo,hi] of route.tunnels)k=Math.min(k,1-.69*clamp(Math.min(s-lo,hi-s)/10,0,1));
   return k
 }
 function roadVertex(s){
   const shade=roofShade(s);
   for(const dx of [-8.32,8.32]){
     const q=on(s,dx);roadP.push(q.x,q.y,q.z);roadUV.push(dx,s);
     roadS.push(shade*(.9+.10*Math.sin(.04*s)+(shade<.9?.17*Math.sin(s*.65):0))*(dx<0?.9:1.06))
   }
   const n=roadP.length/3;
   if(n>=4)roadIndex.push(n-4,n-3,n-2,n-2,n-3,n-1)
 }
 for(let s=roadStart;s<=roadEnd;s+=2)roadVertex(s);
 const pavement=new T.BufferGeometry();
 pavement.setAttribute('position',new T.Float32BufferAttribute(roadP,3));pavement.setAttribute('uv',new T.Float32BufferAttribute(roadUV,2));pavement.setAttribute('shade',new T.Float32BufferAttribute(roadS,1));pavement.setIndex(roadIndex);
 world.add(new T.Mesh(pavement,roadMaterial));
 const chunks=[];
 function flush(s){
   if(!positions.length)return;
   const geo=new T.BufferGeometry();
   geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   batch=new T.Mesh(geo,lit);chunks.push([s,batch]);world.add(batch);
   positions=[];colors=[]
 }
 function strip(s,t,x,y,u,v,c,k=sun){
   quad(on(s,x,y),on(s,u,v),on(t,u,v),on(t,x,y),c,k)
 }
 function flag(s,side){
   let dx=side*8.56;
   slab(on(s,dx),.08,4.2,.08,'#c2b9ad');
   const pt=(n,y)=>on(s+n*.24,dx+n*side,y);
   quad(pt(0,4.38),pt(.89,4.24),pt(.82,1),pt(0,1.56),'#ff5020',1.1);
   for(let i=0;i<3;i++)quad(pt(.14,2.1+i*.35),pt(.72,2.42+i*.35),pt(.72,2.6+i*.35),pt(.14,2.28+i*.35),'#fff0cf')
 }
 function lamp(s,side){
   const x=side*8.3;
   const p=on(s,x),top=on(s,x,6.9),arm=on(s,x-side*1.89,7.65);
   beam(p,top,.206,'#576279');beam(top,arm,.17,'#828690');
   slab(arm,1.15,.17,.38,'#394459');slab(plus(arm,0,-.04,0),1.08,.06,.32,night?'#ffdea0':'#ffefe0',1.7,arm.h);
   if(night){
    const light=on(s,side*4,.026);
    quad(light, on(s-6,side*7.2,.026),on(s,side*7.2,.026),on(s+6,side*7.2,.026),'#88604e',.51)
   }
 }
 function chevron(s,side){
   const p=(x,y)=>on(s,side*(9.06+x),y);
   slab(on(s,side*9.06,-.6),.115,2.54,.125,'#757784');
   quad(p(-1,.94),p(1,.94),p(1,2.45),p(-1,2.45),'#1c1d25',.74);
   const z=(x,y)=>on(s-.035,side*(9.06+x),y);
   for(let j of [-1,1])quad(z(.27,1.7),z(-.46,1.7),z(.13,1.7+j*.64),z(.85,1.7+j*.64),'#ffb42b',1.3)
 }
 function tunnel(s,t){
   for(let i=0;i<12;i++){
     const pt=(station,j)=>on(station,Math.cos(j*PI/12)*8.38,1.34+Math.sin(j*PI/12)*6.65);
     quad(pt(s,i),pt(s,i+1),pt(t,i+1),pt(t,i),i%2?'#343341':'#43404f',s%12===0?.88:.56)
   }
   for(let n of [-1,1]){
     strip(s,t,n*8.32,-.55,n*8.38,1.46,'#34313e');
     strip(s,t,n*8.24,1.13,n*8.24,1.28,'#ff7537',1.45);
     if(s%8===0)strip(s,t,n*5.6,6.06,n*5.1,6.43,'#ffffce',1.35)
   }
 }
 function portal(s){
   for(let j=0;j<18;j++){
     const ap=(r,i)=>on(s,Math.cos(i*PI/18)*8.38*r,1.34+Math.sin(i*PI/18)*6.65*r);
     quad(ap(1,j),ap(1.25,j),ap(1.25,j+1),ap(1,j+1),j%2?'#8d807e':'#ab9890');
     quad(ap(1,j),ap(1.033,j),ap(1.033,j+1),ap(1,j+1),'#ef7737')
   }
   for(let n of [-1,1])slab(on(s,n*9.44,-.4),2.2,2.3,2,'#867e7b')
 }
 // Terrain is a continuous loft. The cross sections remain narrow on the inside of hairpins.
 const cliff=(s,i)=>{
   const x=[-8.02,-10,-14,-23,-34][i],wave=Math.sin(s*.043)+Math.sin(s*.11)*.38;
   const b=route.bridges.reduce((v,[lo,hi])=>Math.min(v,clamp(Math.max(lo-s,s-hi)/42,0,1)),1);
   const high=.57+.29*Math.sin(s*.024)+.16*Math.cos(s*.074);
   const tunnelM=inside(route.tunnels,s)?1.2:0;
   const h=[-.21,.48+wave*.16,3.5+wave*1.9,9+wave*2.8,25+wave*6][i]*Math.max(tunnelM,high)*b;
   return on(s,x,h-(1-b)*48)
 };
 const ridgeColors=['#8e8567','#80795b','#7e6d62','#7d7666'];
 for(let s=roadStart;s<roadEnd;s+=2){
   let t=s+2,bridge=inside(route.bridges,s),tube=inside(route.tunnels,s);
   let common=tube?.33:1;
   if(tube)tunnel(s,t);
   if(s%4===0){
     for(let j=0;j<4;j++){
       const a=cliff(s,j),b=cliff(s,j+1),c=cliff(s+4,j+1),d=cliff(s+4,j);
       tri(a,b,d,ridgeColors[j],sun*(.64+random()*.39));tri(b,c,d,ridgeColors[j],sun*(.65+random()*.45))
     }
     if(!bridge){
       strip(s,s+4,8,-.135,11,-.71,'#918064');
       strip(s,s+4,11,-.71,17,-14,'#867766');
       strip(s,s+4,17,-14,23,-58,'#766e71')
     }
   }
   for(let side of [-1,1]){
     strip(s,t,side*8.1,-.03,side*8.1,-1.5,'#776e6b');
     const rail=bridge||side===1;
     if(rail){
       strip(s,t,side*8.06,.08,side*8.06,.29,'#847e83',sun*.8);
       strip(s,t,side*8.06,.51,side*8.06,.69,'#adaaae',sun*common*.81);
       strip(s,t,side*8.06,.69,side*8.32,.68,'#e2d6c9',sun*common);
       if(s%4===0)slab(on(s,side*8.19,-.55),.19,1.37,.21,'#676976',sun*common)
     }else{
       strip(s,t,side*8.07,-.26,side*8.07,.79,s%6?'#989394':'#a39c9c',sun*common*.78);
       strip(s,t,side*8.07,.79,side*8.36,.79,'#d1c6b9',sun*common)
     }
     if(s%10===0)slab(on(s,side*8.04,.59),.125,.18,.11,side===1?'#fff3bb':'#ff5220',1.3);
     if(s%36===0&&!tube&&(night||bridge||s%108===0))lamp(s,side)
   }
   if(!bridge&&!tube){
     if(s%6===0){
       const v=cliff(s,2);
       lump(plus(v,1,-3,0),2+random()*2,3.8+random()*4,3+random()*2,random()>.5?'#967f6d':'#aa957c',sun);
       if(random()>.26)pine(plus(v,-3.5,1,1),5+random()*11,random()>.44);
       if(random()>.36)lump(on(s,-9.86,.04),1.13,1.9,2.1,random()>.84?'#c74364':'#567132',sun)
     }
     if(s%12===0){
       const v=cliff(s,3);
       if(Math.cos(s*.014)>.24) villa(plus(v,-1,-2,0),6+random()*3,8+random()*6,7);
       else pine(plus(v,-1,-1,0),5+9*random(),false);
       if(random()>.82)pine(on(s,10.42,-1.85),4+5*random(),true)
     }
     if(s%26===0)lump(on(s,-39,-4),11,20+random()*35,20,'#817b79',sun*.89,8);
   }
   if(s%100===0)flush(s);
 }
 flush(roadEnd);
 for(const [lo,hi] of route.tunnels){portal(lo-1);portal(hi+1)}
 for(const [start,end] of route.bridges){
   const l=end-start,a=start+l*.22,b=end-l*.22;
   for(const s of [a,b]){
     for(let sign of [-1,1]){
       slab(on(s,sign*9.5,-52),1.72,77,2.12,'#eee3d5');
       slab(on(s,sign*9.5,25),1.76,.83,2.18,'#fb4929',1);
       slab(on(s,sign*9.5,25.81),.48,.6,.58,'#f9b34a',1.4)
     }
     beam(on(s,-9.5,20),on(s,9.5,20),1.8,'#ede9e7')
   }
   for(let side of [-1,1])for(let i=0;i<18;i++){
     let s=mix(start,end,(i+.5)/18),near=s<(start+end)/2?a:b;
     beam(on(near,side*9.43,23.6),on(s,side*8.54,.14),.117,'#fff1d0',sun*1.3)
   }
 }
 for(const turn of route.turns){
   const side=-turn.sign;
   if(turn.peak>.006)for(let s=turn.a+4;s<turn.b-10;s+=16)if(!inside(route.tunnels,s))chevron(s,side)
 }
 const gates=[0,...route.splits,route.length],boards=[];
 for(const [i,s] of gates.entries()){
   for(let side of [-1,1]){
     slab(on(s,side*8.44,-.34),.8,7.95,1.2,'#191e2f');
     slab(on(s,side*8.42,1.34),.82,3.84,1.28,'#ff6524',1);
     for(let u=0;u<4;u++)flag(s+7+u*7,side)
   }
   slab(on(s,0,5.68),17.8,1.91,1.14,'#121824');
   const label=i===0?'SOLARO   /   RACE GPT':i===3?'FINISH':'SPLIT   0'+i;
   const map=document.createElement('canvas');map.width=1024;map.height=128;
   const ctx=map.getContext('2d');ctx.fillStyle='#131624';ctx.fillRect(0,0,1024,128);
   ctx.font='italic 900 79px Arial';ctx.textAlign='center';ctx.fillStyle='#fff';ctx.fillText(i?label:'RACE GPT',512,94);
   for(let q=0;q<2;q++)for(let j=0;j<6;j++)for(let k=0;k<4;k++){ctx.fillStyle=(j+k)%2?'#ff5b11':'#161627';ctx.fillRect(q*832+j*32,k*32,32,32)}
   const tex=new T.CanvasTexture(map);tex.colorSpace=T.SRGBColorSpace;
   const sign=new T.Mesh(new T.PlaneGeometry(16,1.79),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));
   const v=on(s,0,6.65);sign.position.set(v.x-.6*Math.sin(v.h),v.y,v.z+.61*Math.cos(v.h));sign.rotation.set(0,-v.h,v.bank,'YXZ');
   world.add(sign);boards.push(sign);
   if(i===0||i===3)for(let x=-10;x<10;x++)for(let j=0;j<3;j++){
     const pt=(u,v)=>on(s+.62*v,.62*u,.03);
     quad(pt(x,j),pt(x+1,j),pt(x+1,j+1),pt(x,j+1),(x+j)%2?'#faf4df':'#171724')
   }else strip(s,s+.38,-6,.035,6,.035,'#ff751f',1.1)
 }
 // Coastal landmarks beyond the barriers.
 for(let i=0;i<34;i++){
   const p=on(i*104,120+random()*255);p.y=-4;
   if(random()<.49){
     lump(p,26+random()*32,13+random()*22,36,'#81706e',sun,10);
     if(i%2===0){let u=plus(p,0,12,0);slab(u,6,17,6,'#f1dec4');slab(plus(u,0,16,0),7,2,7,'#b05238');slab(plus(u,0,18,0),4,3,4,'#fffcc3',1.65)}
   }else{
     let u=plus(p,0,4,0);slab(u,8,1.2,2.7,'#c5c4cc');tri(plus(u,-3.55,1.82,0),plus(u,0,10.6,0),plus(u,0,1.5,0),'#fff6d7',1.4)
   }
 }
 flush(-999);
 return {
   polys,shade:roofShade,
   update(camera,s,time){
     sky.position.copy(camera.position);water.position.set(camera.position.x,0,camera.position.z);water.material.uniforms.t.value=time;
     chunks.forEach(([station,m])=>{m.visible=station===-999||(station>s-75&&station<s+720)})
   }
 }
}
