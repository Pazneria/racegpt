import {clock,clamp,timeAt} from './motion.js';
import {paints} from './race-room.js';
const el=id=>document.getElementById(id);
export const delta=t=>(t<0?'−':'+')+Math.abs(t).toFixed(3);
export const gapClass=t=>t<=0?'ahead':'behind';

function map(r){
 const cnv=el('map'),ctx=cnv.getContext('2d'),width=cnv.width,height=cnv.height;
 const samples=r.table.slice(0,r.length+1);
 const first=samples[0],last=samples.at(-1);
 // Orient the axis through both gates vertically, preserving the shape of the route.
 const rotation=Math.atan2(last.x-first.x,first.z-last.z),cs=Math.cos(rotation),sn=Math.sin(rotation);
 const pts=samples.map(p=>[p.x*cs+p.z*sn,-p.x*sn+p.z*cs]);
 const bounds=[0,1].map(i=>[Math.min(...pts.map(p=>p[i])),Math.max(...pts.map(p=>p[i]))]);
 const length=i=>bounds[i][1]-bounds[i][0];
 const scale=Math.min((height-44)/length(1),(width-44)/length(0));
 for(const p of pts)for(let i=0;i<2;i++)p[i]=(p[i]-bounds[i][0]-length(i)*.5)*scale+(i?height:width)*.5;
 const path=new Path2D();path.moveTo(...pts[0]);
 for(let i=4;i<pts.length;i+=4)path.lineTo(...pts[i]);
 path.lineTo(...pts.at(-1));
 function dot(s,color,radius){
   const [x,y]=pts[clamp(Math.round(s),0,r.length)];ctx.beginPath();ctx.arc(x,y,radius,0,2*Math.PI);
   ctx.strokeStyle='#0c162a';ctx.lineWidth=4;ctx.stroke();ctx.fillStyle=color;ctx.fill()
 }
 return (c,g,others,myId)=>{
   ctx.clearRect(0,0,width,height);ctx.lineJoin='round';ctx.lineCap='round';
   ctx.strokeStyle='#071329b8';ctx.lineWidth=16;ctx.stroke(path);
   ctx.strokeStyle='#ffffffc9';ctx.lineWidth=7;ctx.stroke(path);
   ctx.beginPath();ctx.moveTo(...pts[0]);
   for(let i=4;i<=Math.min(c.s,r.length);i+=4)ctx.lineTo(...pts[i]);
   ctx.strokeStyle='#ff6e23';ctx.stroke();
   for(const s of r.splits)dot(s,'#fff',7);
   dot(r.length,'#fff',10);if(g)dot(g.s,'#66f1ff',11);
   for(const p of others)dot(p.s,paints[p.id],11);
   dot(c.s,paints[myId],13);dot(c.s,'white',6)
 }
}
export function hud(r,label,run,watching,room=null){
 const tags=el('nametags');tags.replaceChildren();
 const nodes=new Map();
 if(room)for(const p of room.players){
   if(p.id===room.id)continue;
   const tag=document.createElement('b');tag.textContent=p.name;tag.style.color=paints[p.id];tag.hidden=true;
   tags.append(tag);nodes.set(p.id,tag)
 }
 const updateMap=map(r);
 el('marker').hidden=!run||watching;
 el('hud').classList.toggle('watching',watching);
 el('runName').textContent=watching?'Watching · '+label:r.name;
 el('join').hidden=!watching;
 r.splits.forEach((s,i)=>{el('s'+(i+1)).style.left=s/r.length*100+'%'});
 let toastUntil=0,lastMap=-1;
 function toast(text,until,theme=''){
   el('toast').textContent=text;el('toast').className=theme;toastUntil=until
 }
 function draw(c,g,trans,count,others=[]){
   const kmh=Math.round(c.v*3.6);
   el('speed').textContent=kmh;el('gear').textContent=trans.gear;
   el('rpm').style.clipPath='inset(0 '+(100-trans.rev*100)+'% 0 0)';
   el('timer').textContent=clock(c.age);
   el('bar').style.transform='scaleX('+Math.min(1,c.s/r.length)+')';
   if(g)el('marker').style.left=Math.min(100,g.s/r.length*100)+'%';
   const diff=run&&!watching?c.age-timeAt(run,c.s):0;
   el('gap').textContent=watching?(c.brake>.12?'Braking':'Replay'):(run?label+'   '+(c.age<.05?clock(run.time):delta(diff)):'Solo');
   el('gap').className=run&&c.age>.05&&!watching?gapClass(diff):'';
   if(room){
     const ahead=others.filter(p=>p.s>c.s).length;
     const lead=others.reduce((a,b)=>a.s>b.s?a:b,{s:-10000});
     const opponent=lead.s>c.s?lead:lead.s>=0?lead:null;
     const gap=opponent?Math.round(Math.abs(opponent.s-c.s)):0;
     el('gap').textContent=(ahead+1)+' / '+(others.length+1)+(gap>0?'  ·  '+gap+' m '+(ahead?'back':'ahead'):'');
     el('gap').className=ahead?'':'ahead';
     for(const node of nodes.values())node.hidden=true;
     for(const p of others){
       const node=nodes.get(p.id);
       if(node&&p.screen){
         node.style.left=p.screen[0]+'%';node.style.top=p.screen[1]+'%';node.hidden=false
       }
     }
   }
   el('flash').textContent=count>0?(count>3?'':Math.ceil(count)):!watching&&c.age<.75?'GO!':'';
   if(c.age>=toastUntil)el('toast').textContent='';
   if(lastMap<0||c.age-lastMap>.04||c.age<lastMap||c.age===0){
     updateMap(c,g,others,room?.id??0);lastMap=c.age;
     el('remaining').textContent=(Math.max(0,r.length-c.s)/1000).toFixed(2)+' km'
   }
   const turn=r.turns.find(t=>(t.a+t.b)*.5>c.s+3);
   const dist=turn?Math.max(0,turn.a-c.s):Infinity;
   const show=dist<Math.max(90,c.v*2.7)&&count<=0;
   el('advice').hidden=!show;
   if(show){
     el('meters').textContent=dist>4?Math.ceil(dist/5)*5+' m':turn.sign>0?'Right':'Left';
     el('arrow').style.transform=turn.sign>0?'none':'scaleX(-1)';
     el('arrow').style.background=kmh>turn.kmh+14?'#ff6926':'#ffbf50';
     el('pace').textContent=turn.kmh+' km/h'
   }
 }
 return {draw,toast}
}
