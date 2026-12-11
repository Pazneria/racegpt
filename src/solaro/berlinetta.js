import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Cross sections run from nose (-z) to tail. The deck, glasshouse and sills
// have independent contours so highlights follow the arches and shoulder line.
function skin(rows,profile){
  const positions=[],indices=[];
  for(const [z,w,y,h] of rows){
    for(const [dx,dy] of profile)positions.push(dx*w,y+h*dy,z)
  }
  const n=profile.length;
  for(let i=n;i<positions.length/3;i++){
    const j=(i+1)%n?i+1:i+1-n;
    indices.push(i-n,i,j,j,j-n,i-n)
  }
  for(let i=2;i<n;i++){
    const k=positions.length/3-n;
    indices.push(0,i-1,i,k,k+i,k+i-1)
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setIndex(indices);
  g.computeVertexNormals();return g
}
const paintProfile=[[-.98,.18],[-1,.43],[-.992,.72],[-.945,.89],[-.87,.97],[-.63,1],[-.18,1],[.18,1],[.63,1],[.87,.97],[.945,.89],[.992,.72],[1,.43],[.98,.18],[.91,0],[-.91,0]];
const roofProfile=[[-1,0],[-.95,.39],[-.84,.89],[-.75,.99],[-.34,1],[.34,1],[.75,.99],[.84,.89],[.95,.39],[1,0]];
const basic=c=>new T.MeshBasicMaterial({color:c,side:T.DoubleSide});
const bodyMat=(color,env,gloss,night)=>new T.ShaderMaterial({
  uniforms:{tint:{value:new T.Color(color)},env:{value:env},gloss:{value:gloss},night:{value:night?1:0},shade:{value:1}},
  side:T.DoubleSide,
  vertexShader:`varying vec3 n,p; void main(){n=normalize(mat3(modelMatrix)*normal);p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:`uniform vec3 tint;uniform sampler2D env;uniform float gloss,night,shade;
  varying vec3 n,p;
  void main(){
    vec3 V=normalize(cameraPosition-p),N=normalize(n);if(dot(N,V)<0.)N=-N;
    vec3 R=reflect(-V,N);float fres=pow(1.-clamp(dot(V,N),0.,1.),3.);
    vec3 sun=normalize(vec3(.54,.38,-.75));float shine=max(0.,dot(sun,R));
    vec3 sky=texture2D(env,vec2(.5+atan(R.x,-R.z)/4.,clamp(.065+R.y*.88,.08,.97))).rgb;
    sky=mix(vec3(.02,.028,.042),sky,smoothstep(-.1,.19,R.y));
    float light=.43+.53*max(0.,dot(N,sun))+.29*max(0.,N.y);
    float line=smoothstep(.0,.04,R.y)*(1.-smoothstep(.05,.18,R.y));
    vec3 col=tint*light*(1.-.33*night)+(.075+gloss*.45+fres*.60)*sky;
    col+=vec3(.97,.69,.42)*(pow(shine,32.)*.33+pow(shine,280.)*1.6+line*.10+fres*.105);
    gl_FragColor=vec4(col*shade,1.);
    #include <colorspace_fragment>
  }`
});
export function makeCar(env,night=false,ghost=false){
 const group=new T.Group(),sprung=new T.Group(),wheels=[],fire=[];
 group.add(sprung);
 const paint=bodyMat('#ff5506',env,.09,night),glass=bodyMat('#071226',env,.77,night);
 const black=basic('#0b0c12'),rubber=basic('#14151b'),trim=basic('#252734'),inlet=basic('#07080c'),rim=basic('#9d9b95'),ceramic=basic('#dfd9bf'),stripe=basic('#fff3dc'),red=basic('#ff2443'),inner=basic('#ff9c8d'),amber=basic('#ff8a22');
 const batches=new Map();
 function piece(g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0,parent=sprung){
   if(g.index)g=g.toNonIndexed();
   g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx,ry,rz,'YXZ')));
   g.translate(x,y,z);g.deleteAttribute('uv');g.deleteAttribute('uv1');
   if(!batches.has(parent))batches.set(parent,new Map());
   const set=batches.get(parent);if(!set.has(m))set.set(m,[]);set.get(m).push(g)
 }
 const box=(m,x,y,z,w,h,d,...args)=>piece(new T.BoxGeometry(w,h,d),m,x,y,z,...args);
 const rod=(m,a,b,r,parent=sprung)=>{
   const A=new T.Vector3(...a),B=new T.Vector3(...b),gap=B.clone().sub(A);
   const g=new T.CylinderGeometry(r,r,gap.length(),8);
   g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),gap.normalize()));
   A.lerp(B,.5);piece(g,m,A.x,A.y,A.z,0,0,0,parent)
 };
 const panel=[[-2.22,.87,.185,.31],[-2.12,.98,.155,.404],[-1.78,1.031,.15,.495],[-1.44,1.045,.16,.565],[-1.1,1.02,.16,.566],[-.8,.985,.17,.546],[-.42,.966,.17,.536],[.24,.97,.17,.55],[.68,1.03,.17,.622],[1.18,1.092,.145,.694],[1.55,1.1,.14,.715],[2.04,1.07,.16,.688],[2.18,1.02,.235,.562]];
 piece(skin(panel,paintProfile),paint);
 const cab=[[-1,.876,.658,.065],[-.83,.879,.67,.152],[-.25,.828,.676,.464],[-.13,.826,.677,.492],[.40,.836,.69,.488],[.58,.855,.706,.417],[1.37,.902,.768,.08]];
 piece(skin(cab,roofProfile),glass);
 piece(skin([[-.26,.65,1.125,.031],[-.12,.682,1.145,.042],[.41,.695,1.152,.041],[.55,.695,1.125,.047]],roofProfile),paint);
 for(let s of [-1,1]){
  rod(paint,[s*.853,.71,-.96],[s*.657,1.149,-.185],.034);
  rod(paint,[s*.663,1.15,.432],[s*.88,.824,1.475],.069);
  rod(trim,[s*.83,.738,.27],[s*.666,1.148,.311],.029);
  box(black,s*.972,.155,.02,.126,.092,2.18);
  box(paint,s*1.012,.219,0,.046,.055,1.99);
  box(black,s*.998,.504,.525,.046,.28,.37,-.29,s*.105);
  box(trim,s*1.008,.493,.47,.04,.037,.42,-.29,s*.105);
  box(black,s*.938,.706,.227,.032,.036,.17);
  rod(black,[s*.85,.753,-.66],[s*1.026,.82,-.6],.025);
  box(paint,s*1.088,.841,-.619,.216,.110,.148,0,-s*.21);
  box(glass,s*1.088,.844,-.544,.18,.081,.02,0,-s*.21);
  for(let z of [-1.43,1.419]){
   const front=z<0,w=z<0?1.037:1.092;
   const wheel=new T.Group();wheel.position.set(s*(w-.104),.341,z);group.add(wheel);wheels.push({wheel,front});
   const cyl=(r,d,x,m,n=30)=>piece(new T.CylinderGeometry(r,r,d,n),m,x,0,0,0,0,Math.PI/2,wheel);
   cyl(.346,.30,0,rubber);cyl(.326,.317,0,black);cyl(.262,.325,0,rim);cyl(.24,.331,0,inlet);cyl(.191,.339,0,trim);
   for(let j=0;j<7;j++){
     const a=j*Math.PI*2/7;
     box(rim,s*.175,Math.sin(a)*.136,Math.cos(a)*.136,.021,.033,.207,-a+.15,0,0,wheel)
   }
   cyl(.071,.373,0,trim);cyl(.032,.38,0,amber);
   for(let j=0;j<14;j++){
     const a=PI*j/14,b=PI*(j+1)/14;
     const xy=t=>[s*(w+.017),.342+.37*Math.sin(t),z+.375*Math.cos(t)];
     rod(black,xy(a),xy(b),.022);
   }
   piece(new T.CylinderGeometry(.361,.04,.04,24),black,s*w,.337,z,0,0,-s*Math.PI/2)
  }
  box(inlet,s*.66,.447,-2.218,.451,.125,.045);
  box(stripe,s*.656,.465,-2.246,.394,.056,.02);
  box(amber,s*.86,.478,-2.224,.048,.047,.038);
  // Longitudinal pinstripes, repeated on the roof, nose, wing and engine cover.
  for(const [rows,start,end] of [[panel,0,6],[cab,2,4],[panel,10,12]]){
   for(let j=start;j<end;j++){
    const [z,,y,h]=rows[j],[z2,,y2,h2]=rows[j+1],v=y+h+(rows===cab?.026:.006),v2=y2+h2+(rows===cab?.026:.006);
    box(stripe,s*.091,(v+v2)*.5,(z+z2)*.5,.129,.009,Math.hypot(z2-z,v2-v),-Math.atan2(v2-v,z2-z))
   }
  }
 }
 for(let i=0;i<8;i++)box(black,0,1.124-i*.038,.602+.112*i,1.35+i*.031,.032,.095,.14);
 box(black,0,.138,-2.03,1.953,.069,.49);
 box(black,0,.309,-2.218,.982,.143,.042);
 box(black,0,.56,2.165,1.974,.351,.071);
 box(trim,0,.731,2.18,1.902,.016,.047);
 for(let i=0;i<8;i++)box(trim,0,.412+i*.041,2.204,1.87,.01,.009);
 for(let s of [-1,1]){
   for(let j=0;j<2;j++){
     const x=s*(.545+j*.266);
     box(inlet,x,.607,2.212,.275,.167,.023);
     box(red,x,.602,2.226,.246,.123,.019);
     box(inner,x,.604,2.241,.213,.038,.009);
     for(let i=0;i<3;i++)box(red,x,.564+i*.037,2.245,.232,.007,.008)
   }
   box(trim,s*.577,.285,2.112,.67,.168,.162);
   for(let j=0;j<2;j++){
    let x=s*(.474+j*.157);
    for(let [r,d,z,m] of [[.074,.222,2.167,rim],[.059,.23,2.175,inlet]]){
     piece(new T.CylinderGeometry(r,r,d,16),m,x,.245,z,Math.PI/2)
    }
    const plume=new T.Mesh(new T.ConeGeometry(.062,1,10),basic(j?'#ff945b':'#97d8ff'));
    plume.rotation.x=Math.PI/2;plume.position.set(x,.245,2.29);sprung.add(plume);fire.push(plume)
   }
   box(inlet,s*.58,.97,1.833,.049,.303,.123,-.36);
   box(paint,s*1.066,1.124,1.866,.042,.17,.401,.2);
   for(let j=0;j<3;j++)box(black,s*(.122+j*.13),.139,2.11,.032,.115,.318,.23);
   box(rubber,s*.852,.766,2.11,.163,.034,.028)
 }
 box(black,0,1.124,1.856,2.153,.052,.292,-.094);
 box(trim,0,1.164,1.985,2.098,.047,.028);
 box(black,0,.154,2.041,1.86,.079,.414);
 box(inlet,0,.505,2.218,.47,.176,.027);
 box(ceramic,0,.501,2.237,.411,.128,.018);
 for(let j=0;j<6;j++)box(black,-.131+j*.053,.501,2.249,.027,.066,.013);
 const holo=ghost?new T.ShaderMaterial({transparent:true,depthWrite:true,side:T.DoubleSide,
  uniforms:{opacity:{value:.4}},
  vertexShader:`varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`uniform float opacity;varying vec3 n;void main(){float f=pow(1.-abs(normalize(n).z),2.);
    gl_FragColor=vec4(.21+f*.55,.87,1.,opacity*(.36+.22*step(.6,fract(gl_FragCoord.y*.25))+.58*f));}`}):null;
 for(const [parent,sets] of batches){
   if(ghost){
     const mesh=new T.Mesh(mergeGeometries([...sets.values()].flat()),holo);mesh.renderOrder=3;parent.add(mesh)
   }else for(const [m,gs] of sets)parent.add(new T.Mesh(mergeGeometries(gs),m))
 }
 const shadow=new T.Mesh(new T.PlaneGeometry(3.14,5.67),new T.ShaderMaterial({transparent:true,depthWrite:false,
 vertexShader:`varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`varying vec2 v;void main(){vec2 a=abs(v-.5)*2.;gl_FragColor=vec4(.015,.009,.045,.81*(1.-smoothstep(.68,1.,max(a.x,a.y))));}`}));
 shadow.rotation.x=-Math.PI/2;shadow.position.y=.033;shadow.visible=!ghost;group.add(shadow);
 function update(p,c,dim,burst,alpha=1){
  group.position.set(p.x,p.y+.025,p.z);
  group.rotation.set(Math.atan(p.grade),-p.h-c.yaw,Math.atan(p.bank),'YXZ');
  sprung.rotation.x=c.pitch||0;sprung.rotation.z=c.roll||0;
  if(ghost)holo.uniforms.opacity.value=alpha;
  else{
    paint.uniforms.shade.value=dim;glass.uniforms.shade.value=dim;
    red.color.set(c.brake>.18?'#ff6658':'#f31e27');inner.color.set(c.brake>.18?'#fff8cf':'#ff6a54')
  }
  for(let {wheel,front} of wheels)wheel.rotation.set(-c.s/.346,front?-c.steer*.36:0,0,'YXZ');
  for(const [i,flame] of fire.entries()){
    flame.visible=!ghost&&burst>0;
    if(flame.visible){flame.scale.y=burst*(.32+.18*Math.sin(c.age*83+i));flame.position.z=2.29+flame.scale.y/2}
  }
 }
 return {group,update,repaint(color){paint.uniforms.tint.value.set(color)}}
}
const PI=Math.PI;
