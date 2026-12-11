import {Room,nickname} from './race-room.js';

// PeerJS 1.5.5 (MIT, public/solaro/vendor) is requested only on Host or Join.
// No account, microphone, camera, or saved time is used by multiplayer.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(10)),n=>alphabet[n%32]).join('');
export const codeFrom=s=>{
 const key=String(s).trim().split('#room=').at(-1).toUpperCase().replace(/[\s-]/g,'');
 return /^[A-HJ-NP-Z2-9]{10}$/.test(key)?key:''
};
let script;
async function library(){
 if(window.Peer)return window.Peer;
 if(!script)script=new Promise((resolve,reject)=>{
   const library=document.createElement('script');
   library.src=import.meta.env.BASE_URL+'solaro/vendor/peerjs-1.5.5.min.js';
   library.onload=()=>window.Peer?resolve(window.Peer):reject();
   library.onerror=()=>{script=null;reject()};document.head.append(library)
 });
 return script
}
export function connect({code,name,index,event,fail}){
 const host=!code,roomCode=host?randomCode():code,hostID='riviera-v1-'+roomCode;
 let peer,closed=false,open=false,retries=0,attempt,heartbeat,deadline;
 const links=new Map(),lastSeen=new Map();
 const send=(id,msg,exclude)=>{
   for(const [target,conn] of links){
     if((id!==null&&target!==id)||target===exclude||!conn.open)continue;
     if(msg.type==='move'&&(conn.dataChannel?.bufferedAmount>24576||conn.bufferSize>4))continue;
     try{conn.send(msg)}catch{conn.close()}
   }
 };
 const room=new Room({host,index,name,send,event});
 room.code=roomCode;
 room.close=()=>{
   if(closed)return;
   closed=true;clearTimeout(deadline);clearTimeout(attempt);clearInterval(heartbeat);
   for(const c of links.values())c.close();
   links.clear();peer?.destroy()
 };
 function error(message){
   if(closed)return;
   room.close();fail(message)
 }
 function entered(){
   if(open||closed)return;
   open=true;clearTimeout(deadline);event('lobby');
   heartbeat=setInterval(()=>{
     if(closed)return;
     const now=performance.now();
     for(const [id,conn] of links)if(now-lastSeen.get(id)>18000)conn.close();
     room.check();room.ping()
   },1200)
 }
 function watch(conn){
   let id=host?-1:0;
   if(host&&(!conn.peer.startsWith('riviera-guest-')||conn.metadata?.version!==1)){conn.close();return}
   const expire=setTimeout(()=>{if(id===-1||!conn.open)conn.close()},12000);
   conn.on('open',()=>{
     if(closed){conn.close();return}
     if(host){
       id=[1,2,3].find(n=>!links.has(n)&&!room.players.some(p=>p.id===n))??-1;
       if(room.phase!=='lobby'||id<0){
         conn.send({type:'busy',full:id<0});setTimeout(()=>conn.close(),450);return
       }
     }
     links.set(id,conn);lastSeen.set(id,performance.now());
     if(host)room.admit(id,nickname(conn.metadata?.name))
   });
   conn.on('data',msg=>{
     if(closed||links.get(id)!==conn)return;
     lastSeen.set(id,performance.now());
     if(!host&&msg?.type==='busy'){error(msg.full?'The four seats are taken.':'A race is in progress. Join when the host returns to the lobby.');return}
     room.receive(id,msg);
     if(!host&&room.me&&!open)entered()
   });
   const gone=()=>{
     clearTimeout(expire);if(closed||links.get(id)!==conn)return;
     links.delete(id);lastSeen.delete(id);
     if(host)room.drop(id);
     else error('The host left or the connection dropped. Ask the host for an active invite.')
   };
   conn.on('close',gone);conn.on('error',gone)
 }
 deadline=setTimeout(()=>error('No connection. Check the room code and try another network if peer connections are blocked.'),19500);
 async function establish(){
   if(!window.RTCPeerConnection){error('Open the game in a browser with WebRTC support.');return}
   const Peer=await library();if(closed)return;
   peer=new Peer(host?hostID:'riviera-guest-'+randomCode()+randomCode(),{debug:0,secure:true});
   peer.on('open',()=>{
     if(closed)return;
     retries=0;
     if(host)entered();
     else if(!links.size)watch(peer.connect(hostID,{serialization:'json',reliable:true,metadata:{name:nickname(name),version:1}}))
   });
   peer.on('connection',conn=>{if(host)watch(conn);else conn.close()});
   peer.on('call',call=>call.close());
   peer.on('error',err=>{
     if(closed)return;
     if(err.type==='peer-unavailable'){error('Room not found. Check the invite and make sure the host is still in the lobby.');return}
     if(open&&links.size)return;
     if(err.type==='unavailable-id')error('That room code is already taken. Create another room.');
     else if(err.type!=='network')error('Could not reach the connection service. Try again or switch networks.')
   });
   peer.on('disconnected',()=>{
     if(closed||!open)return;
     if(retries++<3)attempt=setTimeout(()=>{if(!closed&&!peer.destroyed&&peer.disconnected)try{peer.reconnect()}catch{}},1800);
     else if(!links.size)error('Lost contact with the room service. Create a new room.')
   })
 }
 establish().catch(()=>error('The multiplayer service could not load. Refresh and try again.'));
 return room
}
