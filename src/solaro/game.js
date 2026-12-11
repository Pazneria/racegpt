import './solaro.css';
import {friends} from './friends.js';
import {STEP,advance,car,clock,drive,paceNames,playback,resetAt,stages,track,clamp} from './motion.js';
import {personal,pbKey,read,save,recorder} from './records.js';
import {hud,delta,gapClass} from './hud.js';
import {motor,transmission} from './motor.js';

const inArcade=window.parent!==window&&window.name==='starlite-arcade';
function tellArcade(action){
 if(!inArcade)return;
 const origin=document.referrer?new URL(document.referrer).origin:location.origin;
 window.parent.postMessage({type:'racegpt:riviera:'+action},origin)
}
if(inArcade){
 const back=document.querySelector('#garage .home');
 back.lastChild.textContent='Arcade';
 back.setAttribute('aria-label','Back to arcade');
 back.href='/arcade/';
 back.addEventListener('click',event=>{event.preventDefault();tellArcade('exit')});
 document.documentElement.dataset.cabinet='true'
}

const el=id=>document.getElementById(id);
const bind=(id,fn)=>el(id).addEventListener('click',fn);
const panel=el('panel'),audio=motor(),keys=new Set(),touches=new Map();
const courses=stages.map(track),records=courses.map(personal),drivers=new Map();
let index=Math.max(0,courses.findIndex(r=>r.id===read('course'))),ghost=1,view=0;
let state='menu',route,opponent,driver,watching,renderer,dash,c,log;
let time=0,last=0,acc=0,count=0,paused='',muted=inArcade||read('muted')==='1';
let pad=null,previous=[],menuKeys='';
const cameraNames=['Chase','Low chase','Bumper'];
const choices=()=>[0,1,2,...(records[index]?[3]:[]),4];
const label=()=>[...paceNames,'Personal best','Solo'][ghost];
function pace(level){
 const id=index*3+level;
 if(!drivers.has(id))drivers.set(id,drive(route,level));
 return drivers.get(id)
}
function selection(){
 route=courses[index];
 if(!choices().includes(ghost))ghost=1;
 const pb=records[index];
 opponent=ghost===3?pb:ghost===4?null:pace(ghost);
 driver=label();
 el('garage').dataset.stage=route.id;
 el('stageNum').textContent='Course 0'+(index+1)+' / 03';
 el('tabs').innerHTML=courses.map((_,i)=>i===index?'<i class="active"></i>':'<i></i>').join('');
 el('stageName').textContent=route.name;
 el('facts').innerHTML=[(route.length/1000).toFixed(2)+' km',route.turns.length+' bends',route.time].join('<span></span>');
 el('driver').textContent=driver;
 el('target').textContent=opponent?clock(opponent.time):'';
 el('target').hidden=!opponent;
 el('record').textContent=pb?'Personal best   '+clock(pb.time):'';
 el('demo').disabled=!opponent;
 el('demo').title=opponent?'Watch '+driver:'Select a ghost to watch a run';
 el('rival').setAttribute('aria-label','Change ghost. Selected '+driver+(opponent?', '+clock(opponent.time):''))
}
function course(step){
 index=(index+step+courses.length)%courses.length;
 save('course',courses[index].id);selection();audio.tone(330,.075,.11)
}
function rival(step){
 const options=choices();
 ghost=options[(options.indexOf(ghost)+step+options.length)%options.length];
 selection();audio.tone(494,.075,.11)
}
function volume(){
 audio.set(!muted);
 for(const b of document.querySelectorAll('.audio')){
   b.setAttribute('aria-pressed',String(!muted));b.title=(muted?'Enable sound':'Mute')+' (M)'
 }
}
function mute(){
 muted=!muted;if(!inArcade)save('muted',muted?'1':'0');volume();audio.unlock();audio.tone(554,.17)
}
const row=(name,val,cls='')=>`<div class="row"><span>${name}</span><b class="${cls}">${val}</b></div>`;
const action=(id,name,cls='primary')=>`<button id="${id}" class="${cls}">${name}</button>`;
function modal(tag,title,content){
 clearInput();audio.sound(null);
 el('panelBody').innerHTML=`<div class="small">${tag}</div><h2 id="panelTitle">${title}</h2>${content}`;
 if(!panel.open)panel.showModal();
 panel.querySelector('button')?.focus({preventScroll:true});panel.scrollTop=0
}
function controls(){
 const back=state==='paused'?pauseMenu:()=>{panel.close();state='menu'};
 state='guide';
 const rows=[
  ['Accelerate','W / ↑','RT'],['Brake','S / ↓','LT'],['Steer','A D / ← →','Left stick'],
  ['Handbrake','Space','X'],['Camera','C','RB'],['Restart','T','B'],
  ['Last split','R','Y'],['Pause','Esc','Start']
 ];
 modal('Riviera · Time trial','Controls',
  '<div>'+rows.map(([task,key,gamepad])=>row(task,key+' &nbsp; · &nbsp; '+gamepad)).join('')+'</div>'+
  '<p>Hold the gas through GO. Brake before a bend, then aim for the inside kerb. The arrow shows a suggested corner speed. On touchscreens, hold the pedals and steering buttons together.</p>'+
  '<p>Beat your ghost across three sectors. Using the last split turns the run into practice. Personal bests save on this device.</p>'+
  action('dismiss','Back'));
 bind('dismiss',back)
}
function clearInput(){
 keys.clear();touches.clear();
 document.querySelectorAll('.pressed').forEach(b=>b.classList.remove('pressed'))
}
function menu(){
 panel.close();audio.sound(null);clearInput();state='menu';
 el('road').hidden=el('loader').hidden=true;el('garage').hidden=false;
 selection()
}
// Room time continues during switches between tabs or the leave dialog.
// Online results stay separate from solo replays.
let live=null,prepared=0;
function stopRoom(){
 prepared++;live=null;state='friends';clearInput();audio.sound(null);
 el('hud').classList.remove('online');el('loader').hidden=true;
 el('pause').setAttribute('aria-label','Pause (Esc)');el('pause').title='Pause (Esc)'
}
async function prepareRoom(room){
 const token=++prepared;
 live=room;state='loading';watching=false;opponent=null;clearInput();
 panel.close();audio.unlock();route=courses[room.index];
 el('garage').hidden=true;el('road').hidden=false;el('loader').hidden=false;
 el('loadingName').textContent=route.name;el('hud').classList.add('online');
 el('pause').setAttribute('aria-label','Race menu (Esc)');el('pause').title='Race menu (Esc)';
 try{
   if(!renderer){
     const {renderer:create}=await import('./render.js');
     renderer=create(el('world'))
   }
   await renderer.load(route);
   if(token!==prepared)return;
   renderer.grid(room.players,room.id);
   dash=hud(route,'',null,false,room);
   c=room.pack.mine;log={splits:[]};count=4;acc=0;
   paint(0);audio.sound(null);el('loadingName').textContent='Waiting for drivers';
   room.loaded()
 }catch(e){
   console.error(e);
   if(token===prepared)online.problem('This course could not load. Enable WebGL 2 and refresh the page.')
 }
}
function goRoom(room){
 if(live!==room)return;
 state='count';el('loader').hidden=true;last=performance.now();count=4
}
const online=friends({modal,menu,selectIndex:()=>index,stage:prepareRoom,go:goRoom,stop:stopRoom,audio,clearInput});
function fail(){
 if(live){online.problem('The graphics context stopped. Reload the game to reconnect.');return}
 state='error';el('loader').hidden=true;
 modal('RaceGPT','Couldn’t load the course',
  '<p>This race needs WebGL 2 and a connection to load the scenery. Check that graphics acceleration is on and try again.</p>'+
  action('reload','Reload')+action('leave','Course select','plain'));
 bind('reload',()=>location.reload());bind('leave',menu)
}
async function launch(watch=false){
 if(state==='loading'||(watch&&!opponent))return;
 if(ghost===3)opponent=records[index];
 const gasHeld=keys.has('KeyW')||keys.has('ArrowUp');
 panel.close();clearInput();state='loading';audio.unlock();audio.sound(null);
 if(gasHeld)keys.add('heldGas');
 watching=watch;el('garage').hidden=true;el('road').hidden=false;el('loader').hidden=false;
 el('loadingName').textContent=route.name;
 try{
   if(!renderer){
     const {renderer:create}=await import('./render.js');
     renderer=create(el('world'))
   }
   await renderer.load(route);
   if(state!=='loading')return;
   renderer.grid([],0);
   dash=hud(route,driver,opponent,watching);
   c=car();log=recorder(c,route);time=0;acc=0;count=watching?0:2.45;
   state=watching?'run':'count';
   paint(0);last=performance.now();
   el('loader').hidden=true;
   if(document.hidden)pause();
   else if(!watching)audio.tone(495)
 }catch(error){console.error(error);fail()}
}
function pause(){
 if(live){online.options();return}
 if(state!=='run'&&state!=='count')return;
 paused=state;pauseMenu()
}
function pauseMenu(){
 state='paused';
 modal(route.name,watching?'Replay paused':'Paused',
   action('resume','Resume')+
   '<div class="actions">'+action('retry',watching?'Race':'Restart','secondary')+action('help','Controls','secondary')+'</div>'+
   (watching?'':action('rewind','Last split · Practice','plain'))+
   action('leave','Course select','plain'));
 bind('resume',resume);bind('retry',()=>launch());bind('leave',menu);bind('help',controls);
 if(!watching)bind('rewind',()=>{resume();rewind()})
}
function resume(){
 panel.close();audio.unlock();last=performance.now();state=paused
}
function rewind(){
 if(live)return;
 if(watching||state!=='run')return;
 resetAt(c,route.splits[log.splits.length-1]||0);log.invalidate();
 dash.toast('Practice · Last split',c.age+2.2)
}
function camera(){
 view=(view+1)%3;dash.toast(cameraNames[view],c.age+1.4)
}
function finish(){
 state='finish';
 const pb=records[index],run=watching?opponent:log.finish();
 const best=!watching&&run&&(!pb||c.age<pb.time);
 const result=watching?'Replay complete':!run?'Practice':best?'Personal best':opponent&&c.age<opponent.time?'Ghost beaten':'Finish';
 let saved=true;
 if(best){records[index]=run;saved=save(pbKey(route),JSON.stringify(run))}
 const splits=watching?opponent.splits:log.splits;
 const times=[0,...splits,c.age],ref=opponent?[0,...opponent.splits,opponent.time]:null;
 let lines='';
 if(opponent&&!watching){
   const diff=c.age-opponent.time;lines+=row(driver+' · '+clock(opponent.time),delta(diff),gapClass(diff))
 }
 for(let i=1;i<4;i++){
   const sector=times[i]-times[i-1],diff=ref?sector-(ref[i]-ref[i-1]):0;
   lines+=row('Sector 0'+i,clock(sector)+(ref&&!watching?' &nbsp; <small class="'+gapClass(diff)+'">'+delta(diff)+'</small>':''))
 }
 lines+=row('Top speed',Math.round((watching?opponent.top:c.top)*3.6)+' km/h')+row('Barrier hits',watching?opponent.hits:c.hits);
 const note=!saved?'Best kept for this session. Device storage is unavailable.':!run?'Practice runs and runs over six minutes are unranked.':best?'Select Personal best as your ghost to chase this run.':pb&&!watching?'Personal best · '+clock(pb.time):'';
 modal(route.name+' · '+(watching?driver:'Time trial'),result,
   '<div class="score">'+clock(c.age)+'</div><div>'+lines+'</div>'+(note?'<p>'+note+'</p>':'')+
   '<div class="actions">'+action('retry',watching?'Race':'Retry')+action('leave','Courses','secondary')+'</div>'+
   (best?action('chase','Race your ghost','plain'):''));
 audio.tone(best?880:660,.47,.29,1.5);
 bind('retry',()=>launch());bind('leave',menu);
 if(best)bind('chase',()=>{ghost=3;selection();launch()})
}

function input(){
 const held=(...codes)=>codes.some(k=>keys.has(k));
 const down=name=>Number([...touches.values()].includes(name));
 const axis=pad?.axes[0]||0;
 const analog=Math.sign(axis)*Math.pow(clamp((Math.abs(axis)-.10)/.90,0,1),1.34);
 return {
   turn:clamp(Number(held('ArrowRight','KeyD'))-Number(held('ArrowLeft','KeyA'))+analog+down('right')-down('left'),-1,1),
   gas:Math.max(Number(held('ArrowUp','KeyW','heldGas')),down('gas'),pad?.buttons[7]?.value||0),
   brake:Math.max(Number(held('ArrowDown','KeyS')),down('brake'),pad?.buttons[6]?.value||0),
   slide:held('Space')||down('slide')||pad?.buttons[2]?.pressed
 }
}
function escape(){
 if(online.escape())return;
 if(inArcade&&state==='menu'){tellArcade('exit');return}
 if(state==='paused')resume();
 else if(state==='guide')el('dismiss').click();
 else if(state==='finish'||state==='error')menu();
 else pause()
}
function padUpdate(){
 let next;
 try{next=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected&&p.buttons.length>=10)}
 catch{return} // Embedded pages may explicitly disallow controller access.
 if(!next&&pad){
   if(state==='run'&&!watching)pause();
   el('hint').textContent=menuKeys;previous=[]
 }
 if(next&&!pad)el('hint').textContent='D-pad   Course / Ghost     ·     A   Start     ·     X   Watch';
 pad=next;
 if(!pad)return;
 const buttons=pad.buttons.map(b=>b.pressed);
 const press=i=>buttons[i]&&!previous[i];previous=buttons;
 if(document.hidden)return;
 if(panel.open){
   const all=Array.from(panel.querySelectorAll('button:not(:disabled)'));
   const i=all.indexOf(document.activeElement);
   if(press(12)||press(14))all[(i+all.length-1)%all.length]?.focus();
   if(press(13)||press(15))all[(i+1)%all.length]?.focus();
   if(press(0))document.activeElement?.click();
   else if(press(1)||press(9))escape();
   return
 }
 if(state==='menu'){
   if(press(14)||press(15))course(press(15)?1:-1);
   if(press(12)||press(13))rival(press(13)?1:-1);
   if(press(0)||press(9))launch();
   else if(press(2))launch(true);
   else if(press(3))controls();
   else if(inArcade&&press(1))escape()
 }else if(state==='run'||state==='count'){
   if(press(9))pause();
   else if(!live&&(press(1)||watching&&press(0)))launch();
   else if(press(3))rewind();
   else if(press(5)||press(4))camera()
 }
}
function paint(dt){
 const t=transmission(c.v),g=opponent&&!watching&&c.age<opponent.time?playback(opponent,c.age):null;
 const field=live?.pack.view()||[],others=field.filter(p=>p.id!==live.id);
 const local=field.find(p=>p.id===live.id)||c;
 renderer.draw(local,g,view,t.gear,dt,others);
 dash.draw(c,g,t,count,others);audio.sound(c,t,route,others)
}
function onlineFrame(dt){
 const room=live;
 if(!room||room.phase!=='race')return;
 const hits=c.hits;
 room.pack.drive(panel.open||document.hidden?{}:input());
 if(live!==room||room.phase!=='race')return;
 c=room.pack.mine;
 if(room.me.time!==null){state='waiting';audio.sound(null);return}
 if(c.s>=route.splits[log.splits.length]){
   log.splits.push(c.age);
   dash.toast('Split 0'+log.splits.length+'    '+clock(c.age),c.age+2.1);audio.tone(720,.14)
 }
 if(c.hits>hits)rumble();
 paint(dt)
}
function rumble(){
 if(pad?.vibrationActuator?.playEffect){
   pad.vibrationActuator.playEffect('dual-rumble',{duration:125,strongMagnitude:.62,weakMagnitude:.71}).catch(()=>{})
 }
}
function update(dt){
 if(state==='count'){
   const previous=Math.ceil(count);count=live?-live.elapsed:count-dt;
   if(count<=0){state='run';count=0;audio.tone(990,.32,.25)}
   else if(Math.ceil(count)!==previous)audio.tone(495);
   paint(dt);return
 }
 if(live){onlineFrame(dt);return}
 if(watching){
   time=Math.min(opponent.time,time+dt);c=playback(opponent,time)
 }else{
   acc+=dt;
   const controls=input(),hits=c.hits;
   while(acc>=STEP&&c.s<route.length){
     advance(c,route,controls);acc-=STEP;
     if(log.tick()){
       const n=log.splits.length,diff=opponent?c.age-opponent.splits[n-1]:0;
       dash.toast('Split 0'+n+'    '+clock(c.age)+(opponent?'    '+delta(diff):''),c.age+2.1,opponent?gapClass(diff):'');
       audio.tone(720,.14)
     }
   }
   if(c.hits>hits)rumble();
 }
 paint(dt);
 if(watching?time>=opponent.time:c.s>=route.length)finish()
}
function frame(now){
 const dt=clamp((now-last)/1000,0,.12);last=now;
 try{
   padUpdate();
   if(state==='run'||state==='count'||state==='waiting'&&live?.host)update(dt)
 }catch(error){console.error(error);fail()}
 requestAnimationFrame(frame)
}
bind('friends',online.setup);
// Keep the host clock running for the remaining drivers when the tab is hidden.
setInterval(()=>{
 if(document.hidden&&live?.host&&live.phase==='race')live.pack.drive({})
},50);
bind('prev',()=>course(-1));bind('next',()=>course(1));bind('rival',()=>rival(1));
bind('guide',controls);bind('menuSound',mute);bind('runSound',mute);
bind('join',()=>launch());bind('start',()=>launch());bind('demo',()=>launch(true));
bind('pause',pause);bind('camera',camera);
panel.addEventListener('cancel',e=>{e.preventDefault();escape()});
window.addEventListener('keydown',e=>{
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 const k=e.code;
 if(k==='Escape'){e.preventDefault();if(!e.repeat)escape();return}
 if(e.target?.tagName==='INPUT')return;
 if(k==='KeyM'){if(!e.repeat)mute();return}
 if(panel.open){
   if(k==='KeyT'&&['paused','finish'].includes(state)&&!e.repeat)launch();
   return
 }
 if(state==='menu'){
   if(k==='ArrowLeft'||k==='ArrowRight'){e.preventDefault();if(!e.repeat)course(k==='ArrowRight'?1:-1)}
   else if(k==='ArrowDown'||k==='ArrowUp'){e.preventDefault();if(!e.repeat)rival(k==='ArrowDown'?1:-1)}
   else if(k==='Enter'&&!e.target.closest('a,button')){e.preventDefault();if(!e.repeat)launch()}
   return
 }
 if(!['run','count','loading'].includes(state))return;
 if(['ArrowDown','ArrowUp','ArrowRight','ArrowLeft','Space'].includes(k))e.preventDefault();
 if(e.repeat)return;
 keys.add(k);
 if(!live&&(k==='KeyT'||(watching&&k==='Enter')))launch();
 else if(state!=='loading'){
   if(k==='KeyR')rewind();
   if(k==='KeyC')camera();
   if(k==='KeyP')pause()
 }
});
window.addEventListener('keyup',e=>{
 keys.delete(e.code);
 if(e.code==='KeyW'||e.code==='ArrowUp')keys.delete('heldGas')
});
window.addEventListener('blur',()=>{clearInput();if(!live)pause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){clearInput();if(!live)pause()}});
for(const evt of ['pointerdown','keydown'])window.addEventListener(evt,()=>audio.unlock(),{passive:true,capture:true});
for(const b of document.querySelectorAll('[data-key]')){
 b.addEventListener('pointerdown',e=>{
   e.preventDefault();b.setPointerCapture(e.pointerId);
   touches.set(e.pointerId,b.dataset.key);b.classList.add('pressed')
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(event,e=>{
   touches.delete(e.pointerId);b.classList.remove('pressed')
 });
 b.addEventListener('contextmenu',e=>e.preventDefault())
}
el('world').addEventListener('webglcontextlost',e=>{e.preventDefault();fail()});
el('world').addEventListener('webglcontextrestored',()=>{renderer=null;menu()});
menuKeys=el('hint').textContent;volume();selection();
el('riviera').hidden=false;
tellArcade('ready');
if(online.invited)online.setup();
requestAnimationFrame(frame);
