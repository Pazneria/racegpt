import {stages,clock} from './motion.js';
import {read,save} from './records.js';
import {connect,codeFrom} from './link.js';
import {paints,nickname} from './race-room.js';

const el=id=>document.getElementById(id);
const bind=(id,fn)=>el(id)?.addEventListener('click',fn);
const button=(id,text,kind='primary')=>`<button class="${kind}" id="${id}">${text}</button>`;
const back=(text='Back')=>button('leaveRoom',text,'plain');
const invite=()=>codeFrom(location.hash.startsWith('#room=')?location.hash:'');
const display=key=>key.slice(0,5)+'-'+key.slice(5);
const driverName=(p,room)=>`<b class="playerName" style="color:${paints[p.id]}">${nickname(p.name)}${p.id===room.id?' · You':''}</b>`;
const link=room=>location.origin+location.pathname+'#room='+room.code;

export function friends({modal,menu,selectIndex,stage,go,stop,audio,clearInput}){
 let room=null,screen='',given=invite(),lastCode=given,copied=false;
 const leave=()=>{
   room?.close();room=null;screen='';stop();
   if(location.hash.startsWith('#room='))history.replaceState(null,'',location.pathname+location.search);
   given='';lastCode='';menu()
 };
 function problem(message){
   room?.close();room=null;stop();screen='error';
   modal('Multiplayer','Room unavailable',`<p>${message}</p>`+button('again','Try again')+back('Course select'));
   bind('again',setup);bind('leaveRoom',leave)
 }
 function setup(){
   screen='setup';stop();
   const course=stages[selectIndex()];
   modal('Multiplayer · 2–4 drivers',given?'Race invite':'Race friends',
    `<label class="field">Driver name<input id="driverName" autocomplete="nickname" maxlength="16" placeholder="Choose a name" enterkeyhint="done"></label>`+
    (given?'':button('hostRoom','Host · '+course.name))+
    `<label class="field">${given?'Invite code':'Join with a room code or invite link'}<div class="fieldbar"><input id="codeInput" maxlength="240" autocomplete="off" spellcheck="false" placeholder="Room code" enterkeyhint="go">${button('joinRoom','Join',given?'primary':'secondary')}</div></label>
    <p class="notice" role="status" id="warning"></p>
    <p class="roomHint">Car contact is on. Peer-to-peer play can reveal your IP address to other drivers. Only share invites with friends.</p>`+back('Course select'));
   el('driverName').value=nickname(read('nickname'));el('codeInput').value=lastCode?display(lastCode):'';
   bind('hostRoom',()=>dial(''));bind('joinRoom',join);bind('leaveRoom',leave);
   for(const id of ['driverName','codeInput'])el(id).onkeydown=e=>{
     if(e.key==='Enter'){e.preventDefault();if(el('codeInput').value||given)join();else dial('')}
   }
 }
 function join(){
   const key=codeFrom(el('codeInput').value);
   if(!key){el('warning').textContent='Paste the invite link or enter the 10-character room code.';return}
   dial(key)
 }
 function dial(code){
   const name=nickname(el('driverName').value);
   save('nickname',name);lastCode=code;copied=false;
   screen='connecting';
   modal('Multiplayer',code?'Joining room':'Opening room','<p>Connecting to the other drivers…</p>'+back('Cancel'));
   bind('leaveRoom',leave);
   room=connect({code,name,index:selectIndex(),event:onEvent,fail:problem})
 }
 function lobby(){
   stop();screen='lobby';
   const host=room.host,ready=room.me.ready;
   const rows=room.players.map(p=>`<div class="row">${driverName(p,room)}<span>${p.id===0?'Host':p.ready?'Ready':'In lobby'}</span></div>`).join('');
   const course=`<div class="roomRow">${host?'<button class="square" id="courseLeft" aria-label="Previous course">‹</button>':''}<strong>${stages[room.index].name}</strong>${host?'<button class="square" id="courseRight" aria-label="Next course">›</button>':''}</div>`;
   const inviteRow=`<div class="roomRow copyRow"><span class="invite">${display(room.code)}</span>${button('invite',copied?'Link copied':'Copy invite','secondary copy')}</div>
   <input id="linkField" hidden readonly aria-label="Invite link">`;
   const note=room.players.length===1?'Send your invite to a friend. Keep this tab open.':host?'Everyone must be ready to start.':ready?'Waiting for the host to start.':'Ready up when you’re set.';
   modal('Multiplayer · '+room.players.length+' / 4','Race lobby',
     inviteRow+course+'<div>'+rows+'</div><p class="roomHint"><strong>Contact on.</strong> '+note+'</p>'+
     button('ready',host?'Start race':ready?'Unready':'Ready up')+back(host?'Close room':'Leave room'));
   el('linkField').value=link(room);
   bind('invite',async()=>{
     const current=room;
     try{
       await navigator.clipboard.writeText(link(room));
       if(room===current&&el('invite')){copied=true;el('invite').textContent='Link copied'}
     }catch{
       if(room!==current||!el('linkField'))return;
       const field=el('linkField');field.hidden=false;field.focus();field.select()
     }
   });
   if(host){
     el('ready').disabled=!room.canStart;
     bind('courseLeft',()=>room.change((room.index+stages.length-1)%stages.length));
     bind('courseRight',()=>room.change((room.index+1)%stages.length))
   }
   bind('ready',()=>host?room.prepare():room.ready());
   bind('leaveRoom',leave);
   if(!el('ready').disabled)el('ready').focus({preventScroll:true})
 }
 function results(){
   const done=room.phase==='results';screen=done?'results':'waiting';
   const rows=room.standings().map((p,i)=>{
     const time=p.time!==null?clock(p.time):p.left?'Left':done?'DNF':'Racing';
     return `<div class="row"><span class="rank">${i+1}</span>${driverName(p,room)}<b>${time}</b></div>`
   }).join('');
   const first=room.standings()[0];
   const title=!done?'Finished':first.time===null?'Race ended':first.id===room.id?'You won':first.name+' wins';
   const hint=done?room.host?'Run it back or change course in the lobby.':'Waiting for the host to return to the lobby.':'Others are still racing. Results close 45 seconds after the first finish.';
   modal(stages[room.index].name+' · Friends',title,
    '<div class="results">'+rows+'</div><p class="roomHint">'+hint+'</p>'+
    (room.host&&done?button('again','Back to lobby'):'')+back(room.host?'Close room':'Leave room'));
   bind('leaveRoom',leave);bind('again',()=>room.reset())
 }
 function onEvent(phase){
   if(!room)return;
   if(phase==='lobby'){lobby();return}
   if(phase==='loading'){
     if(screen==='loading')return;
     screen='loading';stage(room);return
   }
   if(phase==='race'){
     if(screen==='loading'){screen='race';go(room)}
     if(room.me.time!==null&&screen!=='leaving')results();
     return
   }
   if(phase==='results'){stop();audio.tone(660,.38,.26,1.5);results()}
 }
 function options(){
   if(!room||room.phase!=='race'||screen==='leaving')return;
   screen='leaving';clearInput();
   modal('Multiplayer','Live race','<p>The clock keeps running. '+(room.host?'Closing the room ends the race for everyone.':'Leaving takes you out of this race.')+'</p>'+
    button('returnRace','Keep racing')+back(room.host?'Close room':'Leave room'));
   bind('returnRace',resume);bind('leaveRoom',leave)
 }
 function resume(){
   if(room.me.time!==null){results();return}
   screen='race';el('panel').close()
 }
 function escape(){
   if(!screen)return false;
   if(screen==='leaving')resume();
   else if(screen==='race')options();
   else if(screen==='lobby'||screen==='waiting'||screen==='results')el('leaveRoom')?.focus();
   else if(screen!=='loading')leave();
   return true
 }
 addEventListener('pagehide',()=>room?.close());
 return {setup,problem,escape,options,invited:!!given}
}
