import {clamp} from './motion.js';
export function transmission(v){
 const kmh=v*3.6;
 const limits=[0,72,116,155,197,237,271];
 let gear=1;
 while(gear<6&&kmh>limits[gear])gear++;
 const low=limits[gear-1],start=gear===1?.16:.62;
 return {gear,rev:clamp(start+(1-start)*(kmh-low)/(limits[gear]-low),.16,1)}
}

// Mix two slightly different cylinder banks, intake, gearbox, road and a short
// stereo tunnel return. Build the persistent audio graph only after a gesture.
export function motor(){
 let ac,master,bus,engine,intake,overrun,gears,air,tread,skid,rumble,wet,noise,other;
 let enabled=true,lastHit=0,lastGear=0,cut=0,throttle=0,nextPop=0,active=false;
 const ramp=(p,x,seconds=.032)=>p.setTargetAtTime(x,ac.currentTime,seconds);
 function gain(value,out){
   const node=ac.createGain();node.gain.value=value;node.connect(out);return node
 }
 function pan(place,out){
   const p=ac.createStereoPanner();p.pan.value=place;p.connect(out);return p
 }
 function filter(kind,hz,q,out){
   const f=ac.createBiquadFilter();f.type=kind;f.frequency.value=hz;f.Q.value=q;f.connect(out);return f
 }
 function oscillator(shape,out){
   const o=ac.createOscillator();
   if(typeof shape==='string')o.type=shape;else o.setPeriodicWave(shape);
   o.connect(out);o.start();return o
 }
 function bank(left){
   const real=new Float32Array(65),imag=new Float32Array(65);
   // Two crank revolutions per cycle. Combustion pulses at irregular intervals
   // keep the banks distinct, with the eighth harmonic following firing rate.
   const times=left?[0,.248,.376,.751]:[.123,.502,.628,.873];
   for(let i=1;i<real.length;i++)for(const t of times){
     const a=Math.PI*2*i*t,k=Math.min(1,i/3)/(1+.065*i);
     real[i]+=k*Math.cos(a);imag[i]+=k*Math.sin(a)
   }
   return ac.createPeriodicWave(real,imag)
 }
 function channel(kind,hz,q,place=0){
   const f=filter(kind,hz,q,pan(place,bus)),amp=gain(0,f);
   return {f,amp,set:(amount,freq,dt=.045)=>{ramp(amp.gain,amount,dt);if(freq)ramp(f.frequency,freq,dt)}}
 }
 function init(){
   if(ac||!window.AudioContext)return;
   ac=new AudioContext();
   const limiter=ac.createDynamicsCompressor();
   limiter.threshold.value=-12;limiter.knee.value=6;limiter.ratio.value=5;limiter.attack.value=.004;
   limiter.connect(ac.destination);master=gain(enabled?.69:0,limiter);
   bus=gain(0,filter('highpass',34,.65,master));
   const buf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);
   const data=buf.getChannelData(0);
   for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
   noise=ac.createBufferSource();noise.buffer=buf;noise.loop=true;noise.start();
   engine=[-.36,.36].map((side,i)=>{
     const lane=channel('lowpass',1350,.71,side);
     return {...lane,o:oscillator(bank(!i),lane.amp)}
   });
   intake=channel('bandpass',482,1.24);noise.connect(intake.amp);
   gears=channel('lowpass',1840,.62,.09);gears.o=oscillator('triangle',gears.amp);
   overrun=channel('lowpass',350,.6);overrun.o=oscillator('sine',overrun.amp);
   air=channel('lowpass',1840,.58,.16);
   tread=channel('bandpass',272,.98,-.16);
   skid=channel('bandpass',1600,4);
   rumble=channel('lowpass',210,.84);
   for(const layer of [air,tread,skid,rumble])noise.connect(layer.amp);
   skid.o=oscillator('sine',gain(.085,skid.amp));
   rumble.o=oscillator('sawtooth',gain(.27,rumble.amp));
   const pos=pan(0,bus);
   other={pos,amp:gain(0,filter('lowpass',1250,.7,pos))};
   other.o=oscillator(bank(true),other.amp);
   wet=gain(0,master);
   for(const [dt,side] of [[.057,-.72],[.089,.72]]){
     const echo=ac.createDelay(.25);echo.delayTime.value=dt;
     const walls=filter('lowpass',2450,.5,echo);
     bus.connect(walls);echo.connect(pan(side,wet));echo.connect(gain(.36,walls))
   }
 }
 function unlock(){
   if(!enabled)return;
   try{init();if(ac?.state==='suspended')ac.resume().catch(()=>{})}catch{enabled=false}
 }
 function tone(freq,duration=.14,volume=.2,drop=1,out=master,delay=0){
   if(!ac||!enabled)return;
   const now=ac.currentTime+delay,o=ac.createOscillator(),v=gain(.0001,out);
   o.type='triangle';o.frequency.setValueAtTime(freq,now);o.frequency.exponentialRampToValueAtTime(freq*drop,now+duration);
   v.gain.setValueAtTime(.0001,now);v.gain.linearRampToValueAtTime(volume,now+.006);v.gain.exponentialRampToValueAtTime(.0001,now+duration);
   o.connect(v);o.start(now);o.stop(now+duration+.015);
   o.onended=()=>{v.disconnect();o.disconnect()}
 }
 function impact(hz,amount,seconds){
   const f=filter('bandpass',hz,.82,bus),v=gain(amount,f),now=ac.currentTime;
   noise.connect(v);v.gain.exponentialRampToValueAtTime(.0001,now+seconds);
   setTimeout(()=>{noise.disconnect(v);v.disconnect();f.disconnect()},seconds*1000+150)
 }
 function set(on){
   enabled=on;if(ac)ramp(master.gain,on?.69:0,.016)
 }
 function sound(c,t,route,rivals=[]){
   if(!ac)return;
   if(!c||!enabled){
     ramp(bus.gain,0,.025);ramp(wet.gain,0,.046);active=false;return
   }
   const now=ac.currentTime,speed=clamp(c.v/75,0,1);
   const gas=(c.throttle??.83)*(1-c.brake);
   if(!active){lastGear=t.gear;lastHit=c.hits||0;cut=now;throttle=gas;ramp(bus.gain,1,.043);active=true}
   if(lastGear!==t.gear&&speed>.1&&now>cut+.08){
     const up=lastGear<t.gear;cut=now+(up?.105:.045);
     tone(up?107:141,.103,.31,.49,bus);impact(763,.34,.091);
     if(up&&gas>.45)tone(174,.12,.19,.30,bus,.044)
   }
   if(throttle>.53&&gas<.18&&t.rev>.69&&now>nextPop){
     impact(516,.29,.11);tone(139,.155,.23,.36,bus);
     tone(112,.094,.15,.42,bus,.083);nextPop=now+.42
   }
   if((c.hits||0)>lastHit){
     const strength=.5+.5*(c.impact||0);
     impact(1094,.92*strength,.28);impact(184,1.8*strength,.43);tone(129,.31,.57*strength,.26,bus)
   }
   lastHit=c.hits||0;lastGear=t.gear;throttle=gas;
   const load=gas*(now<cut?.09:1),rev=t.rev;
   const hz=(7850*rev+Math.sin(now*19)*16+Math.sin(now*31)*9)/120;
   for(const [i,v] of engine.entries()){
     ramp(v.o.frequency,hz*(1+i*.002),.021);
     v.set(.167+.19*load+.052*rev,435+rev*(650+1800*load),.028)
   }
   ramp(overrun.o.frequency,hz*2,.022);overrun.set(.065+rev*.057+.038*load);
   ramp(gears.o.frequency,270+speed*1220,.029);gears.set(speed*(.015+.022*(1-load)));
   intake.set((.028+.18*load)*rev,395+rev*840);
   air.set(.165*speed*speed,960+speed*1630,.11);
   tread.set(speed*(.122+.062*c.brake),140+speed*365);
   const slip=clamp((c.skid||0)+Math.abs(c.steer)*speed*.42+c.brake*speed*.45,0,1);
   const squeal=1230+slip*239+Math.sin(now*18)*38+Math.sin(now*24)*23;
   skid.set(c.v>5?slip*.51:0,squeal);ramp(skid.o.frequency,squeal*.94,.02);
   const kerb=Math.abs(c.d)>5.93&&c.v>4;
   rumble.set(kerb?.55:0,226+speed*153,.013);ramp(rumble.o.frequency,Math.max(24,c.v*1.7));
   const tunnel=route?.tunnels.some(([start,end])=>c.s>=start&&c.s<=end);
   ramp(wet.gain,tunnel?.42:0,tunnel?.072:.145);
   let nearest,dist=48;
   for(const p of rivals){
     const d=Math.hypot(p.s-c.s,p.d-c.d);if(d<dist){nearest=p;dist=d}
   }
   ramp(other.amp.gain,nearest?.24*(1-dist/48)**2:0,.065);
   if(nearest){
     const pitch=transmission(nearest.v).rev*65.4;
     const closing=(nearest.v-c.v)*Math.sign(c.s-nearest.s);
     ramp(other.o.frequency,pitch*clamp(1+closing/340,.83,1.17),.043);
     ramp(other.pos.pan,clamp((nearest.d-c.d)/5,-.9,.9),.063)
   }
 }
 return {set,unlock,tone,sound}
}
