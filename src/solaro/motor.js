import {clamp} from './motion.js';
export function transmission(v){
 const kmh=v*3.6;
 const limits=[0,72,116,155,197,237,271];
 let gear=1;
 while(gear<6&&kmh>limits[gear])gear++;
 const low=limits[gear-1],start=gear===1?.16:.62;
 return {gear,rev:clamp(start+(1-start)*(kmh-low)/(limits[gear]-low),.16,1)}
}

// Analytic engine harmonics and filtered road noise. Audio starts on a gesture.
export function motor(){
 let ac,master,engine,voices,wind,rubber,band,enabled=true,lastHit=0;
 function gain(value,destination){
   const node=ac.createGain();node.gain.value=value;node.connect(destination);return node
 }
 function init(){
   if(ac||!window.AudioContext)return;
   ac=new AudioContext();master=gain(enabled?.48:0,ac.destination);
   engine=gain(0,master);wind=gain(0,master);rubber=gain(0,master);
   voices=[1,1.014,2.002,3.006,4.03].map((ratio,i)=>{
     const o=ac.createOscillator();o.type=i===1?'triangle':'sine';o.connect(gain([.45,.31,.28,.13,.08][i],engine));o.start();
     return {o,ratio}
   });
   const buffer=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),samples=buffer.getChannelData(0);
   for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
   const source=ac.createBufferSource();source.buffer=buffer;source.loop=true;
   const filter=ac.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1120;
   source.connect(filter);filter.connect(wind);
   band=ac.createBiquadFilter();band.type='bandpass';band.Q.value=5;
   source.connect(band);band.connect(rubber);source.start()
 }
 function unlock(){
   if(!enabled)return;
   try{init();if(ac?.state==='suspended')ac.resume().catch(()=>{})}catch{ac=null}
 }
 function tone(freq,duration=.14,volume=.2,drop=1){
   if(!ac||!enabled)return;
   const now=ac.currentTime,o=ac.createOscillator(),v=gain(.001,master);
   o.type='triangle';o.frequency.value=freq;o.frequency.exponentialRampToValueAtTime(freq*drop,now+duration);
   v.gain.linearRampToValueAtTime(volume,now+.009);v.gain.exponentialRampToValueAtTime(.001,now+duration);
   o.connect(v);o.start();o.stop(now+duration+.02);
   o.onended=()=>{v.disconnect();o.disconnect()}
 }
 function set(on){
   enabled=on;if(ac)master.gain.setTargetAtTime(on?.48:0,ac.currentTime,.02)
 }
 function sound(c,t){
   if(!ac)return;
   const now=ac.currentTime;
   if(c&&enabled){
     const freq=27+146*t.rev+Math.sin(c.age*23);
     for(const {o,ratio} of voices)o.frequency.setTargetAtTime(freq*ratio,now,.041);
     band.frequency.setTargetAtTime(1180+Math.sin(c.age*16)*140,now,.08);
     if(c.hits>lastHit)tone(143,.28,.69,.25);
     lastHit=c.hits||0
   }
   engine.gain.setTargetAtTime(c&&enabled?.125+(c.throttle??.72)*.13:0,now,.038);
   wind.gain.setTargetAtTime(c?.v/375||0,now,.12);
   rubber.gain.setTargetAtTime(c?.v>4?(c.skid||0)*.44:0,now,.04)
 }
 return {set,unlock,tone,sound}
}
