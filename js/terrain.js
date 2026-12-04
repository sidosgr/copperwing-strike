import * as THREE from '../vendor/three.module.js';

const CHUNK = 20;
const HALF_WIDTH = 46;
const SEA = -1.35;
const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);

// Land, sunlit rock, exposed rock, strand, shallows and deep water.
const palettes = [
  ['#427b42','#9b9b70','#656b60','#e3cf91','#61baaa','#195678'],
  ['#ae7447','#c18a59','#87573f','#d7a06d','#7a9480','#435d66'],
  ['#3c7642','#798456','#536550','#bda16b','#639a72','#2a635c'],
  ['#ccab80','#cb9467','#a57a5e','#efe1b3','#b8bf99','#81948a'],
  ['#577856','#939482','#63716b','#b4b1a0','#64a9a6','#355d73'],
  ['#455f80','#3c506b','#29384e','#657994','#345370','#192e4e'],
  ['#374a58','#57616d','#334350','#546678','#27526d','#162f4b'],
  ['#705d52','#95694f','#51484c','#695049','#f4a440','#b83d21'],
  ['#37495d','#536477','#303d52','#637b88','#31536c','#172d4a'],
  ['#75844c','#a19b75','#676e63','#c5bd8d','#5ba197','#2d636c'],
  ['#698e61','#929e82','#5d776e','#b9c597','#75c3aa','#286e7d'],
  ['#985a42','#c38a61','#654b46','#bb946d','#616e66','#46474b'],
  ['#507984','#718b94','#304759','#769597','#407b83','#193a52'],
  ['#526560','#79837d','#48585b','#a8aba0','#589a9c','#314f60'],
  ['#6b4c60','#8d6268','#493f54','#96746a','#ffb46f','#b34743']
];

const grove = [
  ['#435f31','#65783a','#517039'], [], ['#2d5932','#426e36','#568148'], [],
  ['#516f48','#6f8552','#537447'], ['#465f60','#4f6868','#375857'], [], [], [],
  ['#48673e','#637d47','#52713d'],[],[],[],[],[]
];
const dryMissions=new Set([1,3,5,11,12]);

function mix(a,b,t) { return a+(b-a)*t; }
function smooth(a,b,x) {
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
}
// Distances are world units. The transitions follow the route during play and pause.
const reconSectors={
  5:{repeat:118,enter:35,leave:67},
  6:{repeat:106,enter:24,leave:59},
  8:{repeat:132,enter:46,leave:87},
  12:{repeat:138,enter:41,leave:71}
};
function reconStrength(route,distance) {
  if(!route||!Number.isFinite(distance))return 0;
  const d=THREE.MathUtils.euclideanModulo(distance,route.repeat);
  return smooth(route.enter,route.enter+5,d)*(1-smooth(route.leave-5,route.leave,d));
}
function hash(x,y,seed) {
  let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)+Math.imul(seed|0,144269);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,y,seed) {
  const i=Math.floor(x), j=Math.floor(y);
  let u=x-i, v=y-j;
  u=u*u*(3-2*u); v=v*v*(3-2*v);
  return mix(mix(hash(i,j,seed),hash(i+1,j,seed),u),
             mix(hash(i,j+1,seed),hash(i+1,j+1,seed),u),v);
}
function randomStream(chunk,seed) {
  let state=(hash(chunk,41,seed)*4294967296)>>>0;
  return () => {
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    return state/4294967296;
  };
}

function makeLandscape(mission,seed) {
  const offset=(seed%1009)*0.283;
  const marine=mission===0||mission===6||mission===8;
  const dry=dryMissions.has(mission);
  const baseWidth=[3.2,3.6,2.55,4.8,3.3,3.7,5.8,2.2,7.5,2.8,3.1,3,3.4,4.2,2.35][mission];
  function channel(s) {
    s+=offset;
    return 1.4*Math.sin(s*.101)+1.16*Math.sin(s*.032+1.3)+.55*Math.sin(s*.203);
  }
  function profile(x,s) {
    const center=channel(s);
    const edge=Math.abs(x-center);
    const detail=noise(x*.42,s*.42,seed+4);
    const ridges=noise(x*.124,s*.124,seed+91);
    if(dry) {
      const terrace=smooth(baseWidth,baseWidth+5,edge+ridges*3);
      if(mission===3) return -.89+.13*ridges+.1*detail+terrace*(.22+1.1*ridges);
      if(mission===11) {
        const cliff=edge+ridges*1.6+Math.sin(s*.19)*.37;
        return -.98+.11*detail+.13*ridges+smooth(3.1,4.55,cliff)*.51
          +smooth(5.3,7.0,cliff)*(.77+ridges)+smooth(9,12,cliff)*.83;
      }
      if(mission===12) {
        const shelf=smooth(.41,.70,ridges+.10*Math.sin(x*.65+s*.24));
        return -.92+.15*detail+.19*ridges+.28*shelf+terrace*(.25+1.15*ridges);
      }
      const mountain=mission===5?2.7:1.9;
      return -.96+.18*ridges+.12*detail+terrace*(.6+mountain*ridges)
        +smooth(8,17,edge)*ridges*1.2;
    }
    const side=x>center?1:-1;
    const wobble=.8*Math.sin(s*.24+side*1.9+offset)+1.1*Math.sin(s*.075+side);
    let d=edge-baseWidth+wobble+(ridges-.5)*2.9+(detail-.5)*.55;
    if(mission===10) {
      const branch=Math.abs(x-center-8.8*Math.sin(s*.068)-4.5*Math.cos(s*.11));
      d=Math.min(d,branch-1.6+(ridges-.5)*1.6);
      return SEA-.78+1.19*smooth(-1.9,1.3,d)+.10*ridges+.06*detail;
    }
    if(mission===13) {
      const quay=edge-4.5+.14*Math.sin(s*.19);
      return SEA-1.05+1.88*smooth(-.5,.51,quay)+.15*ridges
        +smooth(10,14,edge)*(.3+ridges);
    }
    if(mission===14) {
      const fissure=Math.abs(x-center-4.4*Math.sin(s*.19+offset))-.61;
      d=Math.min(d,fissure+.37*detail);
    }
    if(marine) {
      const cut=3.7*Math.sin(s*(mission===0?.146:.105)+side*1.62+offset*.02+x*.047)
        +1.4*Math.sin(s*.36+side*4+x*.10)+1.2+(ridges-.5)*5.5;
      d=Math.min(d,cut-(mission===8?2.6:mission===6?1.55:0));
    }
    const sand=smooth(-2.2,1.55,d);
    return SEA-1.15+1.65*sand+.10*detail
      +smooth(.35,3.6,d)*(.14+.95*ridges+.20*detail)
      +smooth(1.5,6.5,d)*smooth(6,13,edge)*ridges*.72;
  }
  function road(x,s) {
    if(mission===1||mission===3||mission===5||mission===11)
      return 1-smooth(.73,1.28,Math.abs(x-channel(s)));
    if(mission===2||mission===9)
      return 1-smooth(.28,.62,Math.abs(x-channel(s)-4.9-.28*Math.sin(s*.6)));
    return 0;
  }
  return {height:profile,road,channel};
}

function detailTexture(seed) {
  const size=128, data=new Uint8Array(size*size*4);
  function periodic(x,y,scale,k) {
    const xx=x*scale/size, yy=y*scale/size;
    const i=Math.floor(xx), j=Math.floor(yy);
    const a=smooth(0,1,xx-i), b=smooth(0,1,yy-j);
    return mix(mix(hash(i%scale,j%scale,k),hash((i+1)%scale,j%scale,k),a),
               mix(hash(i%scale,(j+1)%scale,k),hash((i+1)%scale,(j+1)%scale,k),a),b);
  }
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const k=(x+y*size)*4, grain=hash(x,y,seed);
    data[k]=255*(.45*periodic(x,y,8,seed)+.3*periodic(x,y,20,seed)+.25*grain);
    data[k+1]=255*(.63*periodic(x,y,7,seed+11)+.37*periodic(x,y,17,seed+29));
    data[k+2]=255*(.60*periodic(x,y,13,seed+7)+.40*periodic(x,y,41,seed+47));
    data[k+3]=255;
  }
  const texture=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.magFilter=THREE.LinearFilter;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

const nightOptics=`
uniform float recon;
vec3 phosphor(vec3 radiance) {
  float l=dot(radiance,vec3(.27,.58,.15));
  float gain=sqrt(max(0.,l))*.71;
  vec3 green=vec3(.065,.82,.22)*gain+vec3(.001,.007,.003);
  return mix(green,vec3(.70,.94,.71),smoothstep(.42,1.55,l)*.58);
}
`;
const groundVertex=`
attribute vec2 terrainDetail;
varying vec2 vWorld;
varying vec2 vAttr;
varying float vY;
varying vec3 vNormal;
void main() {
  vWorld=uv; vAttr=terrainDetail; vY=position.y; vNormal=normal;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
}
`;
const groundFragment=`
uniform sampler2D grain;
uniform sampler2D siteShade;
uniform float sectionStart;
uniform vec3 cLand,cRock,cCliff,cSand;
uniform float mode;
#ifdef NIGHT_SORTIE
${nightOptics}
#endif
varying vec2 vWorld;
varying vec2 vAttr;
varying float vY;
varying vec3 vNormal;
void main(){
  vec3 n=normalize(vNormal);
  vec3 a=texture2D(grain,vWorld*.155).rgb;
  vec3 b=texture2D(grain,vWorld*.92+vec2(.24,.61)).rgb;
  float bank=smoothstep(-1.26,-.79,vY+(a.g-.5)*.28);
  float slope=1.0-clamp(n.y,0.0,1.0);
  float rough=smoothstep(.035,.31,slope)+max(0.,a.g-.55)*.67;
  float moss=smoothstep(.18,.90,a.g*.78+b.b*.22);
  vec3 meadow=cLand*(.74+.41*moss);
  vec3 stone=mix(cRock,cCliff,clamp(slope*1.65+a.r*.39,0.,1.));
  vec3 col=mix(cSand, mix(meadow,stone,clamp(rough,0.,1.)),bank);
  if(mode==1.0 || mode==3.0 || mode==5.0 || mode==11.0 || mode==12.0)
    col=mix(meadow,stone,clamp(rough,0.,1.));
  float road=clamp(vAttr.x+(b.b-.5)*.25,0.,1.);
  col=mix(col,mix(cSand,cCliff,.28)*(.88+.26*a.r),road*.88);
  float strata=.95+.06*sin(vY*18.0+a.r*3.4);
  col*=mix(1.,strata,clamp(rough,0.,1.))*(.86+.17*a.r+.12*b.r);
  col*=.76+.42*max(0.,dot(n,normalize(vec3(-.5,.93,-.34))));
  vec3 site=texture2D(siteShade,vec2(vWorld.x/92.+.5,(vWorld.y-sectionStart)/20.)).rgb;
  col*=mix(vec3(.39,.51,.58),vec3(1.),site.r);
  #ifdef POLAR_ARRAY
  float arc=sin(vWorld.y*.105+vWorld.x*.18+a.g*.84);
  float ribbon=pow(max(0.,arc),5.)*(.44+.56*b.g);
  col+=ribbon*mix(vec3(.016,.068,.059),vec3(.048,.023,.082),a.r);
  float fracture=abs(sin(vWorld.x*.96+vWorld.y*.50+a.g*.68)+.83);
  col*=1.-(1.-smoothstep(.007,.042,fracture))*.26;
  #endif
  #ifdef NIGHT_SORTIE
  col+=site.g*vec3(.42,.18,.043)+site.b*vec3(.045,.15,.23);
  col=mix(col,phosphor(col),recon);
  #endif
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
const waterVertex=`
attribute vec2 terrainDetail;
varying vec2 vWorld;
varying float vDepth;
void main(){
  vWorld=uv; vDepth=terrainDetail.y;
  vec3 pos=vec3(position.x,-1.35,position.z);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(pos,1.);
}
`;
const waterFragment=`
uniform sampler2D grain;
uniform sampler2D siteShade;
uniform float sectionStart;
uniform vec3 cShallow,cDeep;
uniform float clock,mode;
#ifdef NIGHT_SORTIE
${nightOptics}
#endif
varying vec2 vWorld;
varying float vDepth;
void main(){
  vec2 p=vWorld;
  float t=clock;
  vec3 a=texture2D(grain,p*vec2(.093,.18)+vec2(t*.009,-t*.016)).rgb;
  vec3 b=texture2D(grain,p*vec2(.31,.54)+vec2(-t*.018,t*.024)).rgb;
  float sw=sin(p.y*5.4+p.x*2.25+a.g*6.0+t*1.3);
  float r=sin(p.y*13.3-p.x*4.4+b.r*8.6+t*2.0);
  float depth=clamp(vDepth,0.,1.5);
  float turquoise=(1.-smoothstep(-.02,1.33,depth))*.84+(a.g-.5)*.31;
  vec3 col=mix(cDeep,cShallow,clamp(turquoise,0.,1.));
  float crest=pow(max(0.,sw*.59+r*.41),7.);
  float angle=smoothstep(.26,.80,a.g*.71+b.g*.29);
  col*=.92+a.r*.15+b.g*.11;
  #ifdef NIGHT_SORTIE
  float reflection=.20;
  #else
  float reflection=1.;
  #endif
  col+=mix(cShallow,vec3(.74,.88,.94),.32)*crest*angle*.29*reflection;
  float riffle=sin(p.x*11.+p.y*19.+b.g*6.-t*2.2)*.48+sw*.34+r*.18;
  col+=vec3(.6,.82,.85)*pow(max(0.,riffle),14.)*(.12+.49*angle)*reflection;
  float foam=(1.-smoothstep(.03,.30,abs(depth-.12-.055*sw)))*(.37+.53*b.r);
  float curl=smoothstep(.62,.93,sin(depth*54.-t*1.85+a.b*3.8)*.5+.5);
  col=mix(col,vec3(.69,.82,.76),foam*(.10+.57*curl)*(.48+.62*b.g)*reflection);
  if(mode==7.0 || mode==14.0){
    float hot=smoothstep(.67,.97,b.g*.58+a.r*.42+.19*r);
    col=mix(cDeep,cShallow,.18+.55*a.g+hot*.24);
    col+=vec3(.38,.055,.002)*hot;
  }
  #ifdef ECLIPSE_SPIRE
  float crust=smoothstep(.34,.66,a.r*.62+b.b*.38+.13*sin(p.x*3.+p.y*2.+t*.32));
  col=mix(col,vec3(.121,.052,.059),crust*.82);
  #endif
  #ifdef STORM_HARBOR
  float breakers=smoothstep(.63,.91,.48*sw+.34*r+.28*b.b);
  col=mix(col,vec3(.46,.61,.62),breakers*(.21+.53*(1.-smoothstep(.0,.91,depth))));
  #endif
  vec3 site=texture2D(siteShade,vec2(p.x/92.+.5,(p.y-sectionStart)/20.)).rgb;
  col*=mix(vec3(.38,.53,.62),vec3(1.),site.r);
  #ifdef NIGHT_SORTIE
  float ripple=.23+.75*crest+.30*b.g;
  col+=(site.g*vec3(.47,.19,.035)+site.b*vec3(.055,.20,.32))*ripple;
  col=mix(col,phosphor(col),recon);
  #endif
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

function surfaceMaterials(mission,seed) {
  const colors=palettes[mission].map(c=>new THREE.Color(c));
  const texture=detailTexture(seed);
  const night=!!reconSectors[mission],recon={value:0};
  const defines=night?{NIGHT_SORTIE:1}:{};
  if(mission===12)defines.POLAR_ARRAY=1;
  if(mission===13)defines.STORM_HARBOR=1;
  if(mission===14)defines.ECLIPSE_SPIRE=1;
  const shared={grain:{value:texture},mode:{value:mission},recon};
  const land=new THREE.ShaderMaterial({
    uniforms:{...shared,cLand:{value:colors[0]},cRock:{value:colors[1]},cCliff:{value:colors[2]},cSand:{value:colors[3]}},
    defines,vertexShader:groundVertex,fragmentShader:groundFragment
  });
  const water=new THREE.ShaderMaterial({
    uniforms:{...shared,clock:{value:0},cShallow:{value:colors[4]},cDeep:{value:colors[5]}},
    defines,vertexShader:waterVertex,fragmentShader:waterFragment
  });
  const props=new THREE.MeshLambertMaterial({vertexColors:true});
  if(night) {
    props.onBeforeCompile=shader=>{
      shader.uniforms.recon=recon;
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute float lamp; varying float vLamp;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvLamp=lamp;');
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\nvarying float vLamp;\n'+nightOptics)
        .replace('#include <opaque_fragment>',`
          vec3 moonlight=outgoingLight*vec3(.24,.35,.51)+vec3(.002,.005,.009);
          outgoingLight=mix(moonlight,vColor*1.35,vLamp);
          outgoingLight=mix(outgoingLight,phosphor(outgoingLight),recon);
          #include <opaque_fragment>`);
    };
  }
  return {land,water,props,texture,recon};
}

// Neighbouring sections sample the same continuous surface and share edge normals.
function surfaceGeometry(landscape,index) {
  const nx=112, nz=27, row=nx+1, count=row*(nz+1);
  const positions=new Float32Array(count*3), normals=new Float32Array(count*3);
  const coordinates=new Float32Array(count*2), config=new Float32Array(count*2);
  const indices=new Uint16Array(nx*nz*6);
  const stepX=HALF_WIDTH*2/nx, stepS=CHUNK/nz;
  const padded=new Float32Array((row+2)*(nz+3)), stride=row+2;
  for(let j=-1;j<=nz+1;j++) for(let i=-1;i<=nx+1;i++) {
    padded[(j+1)*stride+i+1]=landscape.height(-HALF_WIDTH+i*stepX,index*CHUNK+j*stepS);
  }
  for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++){
    const k=j*row+i, n=(j+1)*stride+i+1;
    const x=-HALF_WIDTH+i*stepX, v=j*stepS, s=index*CHUNK+v;
    const h=padded[n], dx=-(padded[n+1]-padded[n-1])/(2*stepX);
    const dz=(padded[n+stride]-padded[n-stride])/(2*stepS);
    const len=Math.hypot(dx,1,dz);
    positions.set([x,h,-v],k*3);
    normals.set([dx/len,1/len,dz/len],k*3);
    coordinates.set([x,s],k*2);
    config.set([landscape.road(x,s),SEA-h],k*2);
    if(j<nz && i<nx) {
      const off=(j*nx+i)*6;
      indices.set([k,k+1,k+row,k+1,k+row+1,k+row],off);
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(coordinates,2));
  geometry.setAttribute('terrainDetail',new THREE.BufferAttribute(config,2));
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  geometry.computeBoundingSphere();
  return geometry;
}


function frondGeometry() {
  const p=[],idx=[];
  for(let i=0;i<=5;i++) {
    const t=i/5, width=.15*Math.sin(Math.PI*Math.pow(t,.8))+.004;
    const y=.25*Math.sin(t*Math.PI)-.105*t;
    p.push(-width,y*.86,t,0,y+.025,t,width,y*.86,t);
    if(i<5) {const k=i*3;idx.push(k,k+3,k+1,k+1,k+3,k+4,k+1,k+4,k+2,k+2,k+4,k+5);}
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();
  return g;
}
function hullGeometry() {
  const p=[],ix=[];
  const stations=[[-.55,.065,.040],[-.37,.36,.20],[.12,.5,.34],[.44,.42,.29],[.49,.37,.25]];
  for(const [z,top,base] of stations) p.push(-top,.27,z,-base,-.35,z,base,-.35,z,top,.27,z);
  for(let k=0;k<stations.length-1;k++) for(let n=0;n<4;n++){
    const a=k*4+n,b=k*4+(n+1)%4;
    ix.push(a,b,a+4,b,b+4,a+4);
  }
  ix.push(2,1,0,0,3,2,16,17,18,18,19,16);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();
  return g;
}
function primitives() {
  const result={
    box:new THREE.BoxGeometry(1,1,1), post:new THREE.CylinderGeometry(.5,.58,1,8,1),
    drum:new THREE.CylinderGeometry(.5,.5,1,10), cone:new THREE.ConeGeometry(.6,1,8),
    crown:new THREE.IcosahedronGeometry(.62,0), frond:frondGeometry(), hull:hullGeometry(),
    radome:new THREE.IcosahedronGeometry(.56,1),
    dish:new THREE.LatheGeometry([
      new THREE.Vector2(.004,.07),new THREE.Vector2(.30,.119),
      new THREE.Vector2(.57,.26),new THREE.Vector2(.59,.235),
      new THREE.Vector2(.31,.08),new THREE.Vector2(.004,.042)
    ],20)
  };
  for(let i=0;i<3;i++){
    const g=new THREE.DodecahedronGeometry(.60,0), p=g.attributes.position;
    for(let j=0;j<p.count;j++) {
      let x=p.getX(j), y=p.getY(j), z=p.getZ(j);
      const scale=.83+.35*hash(Math.round((x+z)*90),Math.round(y*99),i+22);
      p.setXYZ(j,x*scale+.13*y,Math.max(-.38,y*scale),z*scale);
    }
    g.computeVertexNormals();result['stone'+i]=g;
  }
  return result;
}

// Static scene details in a section share a single draw call.
class SceneryBatch {
  constructor(shapes,night) {
    this.shapes=shapes;this.items=[];this.vCount=0;this.iCount=0;
    this.lamps=night?[]:null;
    this.pos=new THREE.Vector3();this.size=new THREE.Vector3();
    this.euler=new THREE.Euler();this.q=new THREE.Quaternion();
    this.matrix=new THREE.Matrix4();this.nmat=new THREE.Matrix3();this.colors=new Map();
  }
  add(type,x,y,v,w,h,d,color,rx=0,ry=0,rz=0) {
    this.q.setFromEuler(this.euler.set(rx,ry,rz));
    this.record(type,x,y,v,w,h,d,color,this.q);
  }
  record(type,x,y,v,w,h,d,color,q) {
    const g=this.shapes[type];
    let c=this.colors.get(color);
    if(!c) {c=new THREE.Color(color);this.colors.set(color,c);}
    this.matrix.compose(this.pos.set(x,y,-v),q,this.size.set(w,h,d));
    this.nmat.getNormalMatrix(this.matrix);
    this.items.push([g,this.matrix.elements.slice(),this.nmat.elements.slice(),c]);
    this.vCount+=g.attributes.position.count;
    this.iCount+=g.index?g.index.count:g.attributes.position.count;
  }
  beam(x,y,v,ex,ey,ev,r,color,type='box') {
    this.pos.set(ex-x,ey-y,v-ev);
    const length=this.pos.length();
    if(length<.001)return;
    this.q.setFromUnitVectors(up,this.pos.divideScalar(length));
    this.record(type,(x+ex)/2,(y+ey)/2,(v+ev)/2,r,length,r,color,this.q);
  }
  lamp(x,y,v,w,d,pool,cool=false,angle=0) {
    if(!this.lamps)return;
    this.add('box',x,y,v,w,.034,d,cool?'#b4eaf3':'#ffce87',0,angle);
    this.items[this.items.length-1][4]=true;
    this.lamps.push({x,v,pool,cool});
  }
  shadowAtlas(landscape,index) {
    const canvas=document.createElement('canvas');
    canvas.width=1024;canvas.height=256;
    const ctx=canvas.getContext('2d',{alpha:false});
    // At night, green and blue store warm and cold light independently of shadows.
    ctx.fillStyle=this.lamps?'#ff0000':'#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    const sx=canvas.width/(2*HALF_WIDTH),sv=canvas.height/CHUNK;
    ctx.fillStyle=this.lamps?'#720000':'#727272';
    for(const [g,m] of this.items){
      if(!g.boundingBox)g.computeBoundingBox();
      const bounds=g.boundingBox,midX=(bounds.max.x+bounds.min.x)*.5,midZ=(bounds.max.z+bounds.min.z)*.5;
      const w=bounds.max.x-bounds.min.x,d=bounds.max.z-bounds.min.z;
      const x=m[12]+m[0]*midX+m[8]*midZ,v=-m[14]-m[2]*midX-m[10]*midZ;
      const receiver=Math.max(SEA,landscape.height(x,index*CHUNK+v));
      const rise=Math.max(.06,m[13]-receiver);
      ctx.setTransform(sx*m[0]*w,-sv*m[2]*w,sx*m[8]*d,-sv*m[10]*d,
        (x+HALF_WIDTH+rise*.62)*sx,(v-rise*.39)*sv);
      if(g===this.shapes.box){ctx.fillRect(-.5,-.5,1,1)}
      else {ctx.beginPath();ctx.arc(0,0,.5,0,TAU);ctx.fill()}
    }
    if(this.lamps) {
      ctx.globalCompositeOperation='lighter';
      for(const {x,v,pool,cool} of this.lamps) {
        ctx.setTransform(sx*pool,0,0,sv*pool,(x+HALF_WIDTH)*sx,v*sv);
        const glow=ctx.createRadialGradient(0,0,0,0,0,1);
        const rgb=cool?'0,0,255':'0,255,0';
        glow.addColorStop(0,'rgba('+rgb+',0.72)');
        glow.addColorStop(.33,'rgba('+rgb+',0.31)');
        glow.addColorStop(1,'rgba('+rgb+',0)');
        ctx.fillStyle=glow;ctx.fillRect(-1,-1,2,2);
      }
    }
    const atlas=new THREE.CanvasTexture(canvas);
    atlas.flipY=false;atlas.needsUpdate=true;return atlas;
  }
  bake() {
    const pos=new Float32Array(this.vCount*3),norm=new Float32Array(this.vCount*3);
    const col=new Uint8Array(this.vCount*3);
    const lamps=this.lamps?new Uint8Array(this.vCount):null;
    const Idx=this.vCount>65535?Uint32Array:Uint16Array, ix=new Idx(this.iCount);
    let off=0,io=0;
    for(const [g,m,n,c,emits] of this.items){
      const p=g.attributes.position.array,v=g.attributes.normal.array;
      for(let j=0;j<p.length;j+=3){
        const k=off*3+j,x=p[j],y=p[j+1],z=p[j+2];
        pos[k]=x*m[0]+y*m[4]+z*m[8]+m[12];
        pos[k+1]=x*m[1]+y*m[5]+z*m[9]+m[13];
        pos[k+2]=x*m[2]+y*m[6]+z*m[10]+m[14];
        const a=v[j],b=v[j+1],d=v[j+2];
        const vx=a*n[0]+b*n[3]+d*n[6],vy=a*n[1]+b*n[4]+d*n[7],vz=a*n[2]+b*n[5]+d*n[8];
        const inv=1/Math.hypot(vx,vy,vz);
        norm[k]=vx*inv; norm[k+1]=vy*inv; norm[k+2]=vz*inv;
        const shade=.90+.10*Math.max(0.,Math.min(1.,y+.5));
        col[k]=255*c.r*shade;col[k+1]=255*c.g*shade;col[k+2]=255*c.b*shade;
      }
      if(lamps && emits)lamps.fill(255,off,off+p.length/3);
      const idx=g.index?.array;
      const count=idx?idx.length:p.length/3;
      for(let j=0;j<count;j++)ix[io++]=off+(idx?idx[j]:j);
      off+=p.length/3;
    }
    const out=new THREE.BufferGeometry();
    out.setAttribute('position',new THREE.BufferAttribute(pos,3));
    out.setAttribute('normal',new THREE.BufferAttribute(norm,3));
    out.setAttribute('color',new THREE.BufferAttribute(col,3,true));
    if(lamps)out.setAttribute('lamp',new THREE.BufferAttribute(lamps,1,true));
    out.setIndex(new THREE.BufferAttribute(ix,1));
    out.computeBoundingSphere();
    return out;
  }
}

function palm(b,x,h,v,scale,rng) {
  const lean=(rng()-.5)*.21*scale, y=h+.77*scale;
  b.beam(x,h-.06,v,x+lean,y,v,.115*scale,'#776746','post');
  const turn=rng()*TAU;
  for(let k=0;k<7;k++){
    const a=turn+k*TAU/7, factor=.72+rng()*.37;
    b.add('frond',x+lean,y,v,scale*.74,scale,scale*factor,
      ['#668344','#527743','#456d40','#789652'][k%4],-.12,a,0);
  }
  b.add('crown',x+lean,y+.045*scale,v,.2*scale,.16*scale,.21*scale,'#7b884a');
}
function tree(b,x,h,v,scale,mission,rng) {
  const shades=grove[mission];
  if(mission===5) {
    b.add('post',x,h+.20*scale,v,.12*scale,.44*scale,.12*scale,'#5c554a');
    for(let k=0;k<3;k++){
      const w=(.72-.15*k)*scale;
      const y=h+(.43+.22*k)*scale;
      b.add('cone',x,y,v,w,(.73-.09*k)*scale,w,shades[k],0,k*.4);
      b.add('cone',x,y+.07*scale,v,w*.78,(.61-.08*k)*scale,w*.78,'#d8e5e4',0,k*.4);
    }
    return;
  }
  b.add('post',x,h+.33*scale,v,.16*scale,.7*scale,.16*scale,'#716548');
  const angle=rng()*TAU, tall=scale*(.67+rng()*.2);
  for(let k=0;k<3;k++){
    const dx=Math.cos(angle+k*2.1)*scale*.21, dv=Math.sin(angle+k*2.1)*scale*.21;
    const factor=k===0?1:.76;
    b.add('crown',x+dx,h+tall+(k===0?.13:0)*scale,v+dv,
      .83*scale*factor,.66*scale*factor,.87*scale*factor,shades[k],0,angle+k);
  }
}
function rockField(b,landscape,index,mission,rng) {
  const line=index*CHUNK;
  const rocks=mission===5||mission===12?['#899494','#aebabb','#b7c3c6']:
    mission===7||mission===14?['#625551','#76706a','#655c59']:
    mission===1||mission===3||mission===11?['#9e7559','#b68c64','#cd9b72']:['#727971','#959780','#8c8c7b'];
  // Concentrate small detail near the flight path, leaving wider terrain silhouettes in the distance.
  for(let k=0;k<135;k++) {
    const x=(rng()-.5)*(k<73?21:87), v=rng()*CHUNK;
    const h=landscape.height(x,line+v), road=landscape.road(x,line+v);
    if(h<SEA-.35||road>.75)continue;
    const scale=(.23+rng()*.66)*(Math.abs(x)>9?1.4:1);
    const tall=scale*(.45+.52*rng());
    b.add('stone'+(k%3),x,h+tall*.14,v,scale*1.13,tall,scale*.9,rocks[k%3],0,rng()*TAU);
    if(k%4===0 && h>SEA+.20){
      b.add('stone'+((k+1)%3),x+scale*.62,h+tall*.03,v+.17,
        scale*.54,tall*.54,scale*.59,rocks[(k+1)%3],0,rng()*TAU);
    }
  }
  if(!grove[mission].length)return;
  for(let k=0;k<105;k++) {
    const x=(rng()-.5)*(k<49?18:79), v=rng()*CHUNK;
    const h=landscape.height(x,line+v);
    if(h<SEA+.34 || landscape.road(x,line+v)>.4)continue;
    const density=noise(x*.44,(line+v)*.30,mission+16);
    if(density<.40)continue;
    const scale=(.63+rng()*.71)*(Math.abs(x)<3?.79:1);
    if((mission===0||mission===2)&& (mission===0 || k%3===0))palm(b,x,h,v,scale,rng);
    else tree(b,x,h,v,scale,mission,rng);
  }
}
function bridge(b,cx,v,extent,y,style='wood',skew=.22) {
  const isWood=style==='wood', rail=style==='rail';
  const width=rail?1.12:.82;
  const dark=isWood?'#665540':'#404d4e', railColor=isWood?'#947a53':'#8a765c';
  function point(t,z=0){return [cx+t,v+t*skew+z];}
  const n=Math.ceil(extent*2/.33);
  for(let k=0;k<=n;k++){
    const t=mix(-extent,extent,k/n),[x,s]=point(t);
    b.add('box',x,y,s,.31,.12,width,isWood?['#b39a67','#a78d63','#908363'][k%3]:'#6e7772',0,Math.atan(skew));
  }
  for(const side of [-1,1]){
    const [ax,av]=point(-extent,side*width*.34),[bx,bv]=point(extent,side*width*.34);
    b.beam(ax,y-.15,av,bx,y-.15,bv,.12,dark);
    if(rail)b.beam(ax,y+.09,av,bx,y+.09,bv,.067,'#9c9180');
    const span=1.62;
    for(let t=-extent+.16;t<extent;t+=span){
      const next=Math.min(t+span,extent);
      const [x,s]=point(t,side*width*.38),[ex,ev]=point(next,side*width*.38);
      b.add('post',x,y-.78,s,.17,1.65,.17,dark);
      b.beam(x,y-.74,s,ex,y-.18,ev,.071,railColor);
      if(rail)b.beam(x,y-.16,s,ex,y-.78,ev,.071,railColor);
    }
  }
}
function watchtower(b,x,h,v,scale=1,metal=false){
  const dark=metal?'#53666a':'#655e4d',mid=metal?'#909e96':'#ac9d7e';
  const r=.28*scale,top=h+1.06*scale;
  for(const side of [-1,1])for(const end of [-1,1]){
    b.beam(x+side*r,h,v+end*r,x+side*r*.72,top,v+end*r*.72,.084*scale,dark);
    b.beam(x+side*r,h+.12*scale,v+end*r,x-side*r*.78,top-.13*scale,v+end*r*.78,.045*scale,mid);
  }
  b.add('box',x,top,v,.73*scale,.12*scale,.69*scale,dark);
  b.add('box',x,top+.15*scale,v,.47*scale,.24*scale,.41*scale,'#859690');
  b.add('box',x,top+.31*scale,v,.66*scale,.08*scale,.62*scale,dark);
}
function hut(b,x,h,v,scale=1,angle=.12){
  b.add('box',x,h+.21*scale,v,scale,.43*scale,.67*scale,'#b2b0a0',0,angle);
  b.add('box',x,h+.47*scale,v,1.10*scale,.12*scale,.77*scale,'#737f7c',0,angle);
  b.add('box',x-.19*scale,h+.555*scale,v,.24*scale,.11*scale,.20*scale,'#a2a59a',0,angle);
  b.lamp(x+.24*scale,h+.537*scale,v+.24*scale,.33*scale,.068*scale,.76*scale,false,angle);
}

function lighthouse(b,x,h,v) {
  b.add('drum',x,h+.08,v,.73,.17,.73,'#92968c');
  b.add('post',x,h+.48,v,.49,.82,.49,'#e6debf');
  b.add('post',x,h+.94,v,.42,.16,.42,'#b65f4b');
  b.add('drum',x,h+1.14,v,.36,.24,.36,'#dfdbc6');
  b.add('drum',x,h+1.32,v,.52,.09,.52,'#4e6261');
  b.add('drum',x,h+1.46,v,.31,.21,.31,'#c6c8a0');
  b.add('cone',x,h+1.64,v,.45,.21,.45,'#914f41');
}

function ship(b,x,h,v,size,kind=0,heading=.16) {
  const transform=(dx,dv)=>[x+(dx*Math.cos(heading)-dv*Math.sin(heading))*size,
    v+(dx*Math.sin(heading)+dv*Math.cos(heading))*size];
  const add=(type,dx,dy,dv,w,a,d,col)=>{
    const [px,pv]=transform(dx,dv);
    b.add(type,px,h+dy*size,pv,w*size,a*size,d*size,col,0,heading);
  };
  const navLight=(u,dy,w,width,length,pool,cool)=>{
    const [px,pv]=transform(u,w);
    b.lamp(px,h+dy*size,pv,width*size,length*size,pool*size,cool,heading);
  };
  add('hull',0,.11,0,.83,.52,2.7,kind?'#65757a':'#7b8983');
  add('hull',0,.24,.01,.74,.14,2.38,'#76847f');
  if(kind===2){
    add('box',0,.31,0,1.0,.11,2.15,'#687879');
    add('box',-.1,.374,0,.018,.009,1.93,'#d6c9a6');
    for(let j=-3;j<4;j++)add('box',.16,.374,j*.20,.028,.009,.095,'#bfc4b1');
    add('box',.34,.46,-.18,.22,.20,.45,'#88968e');
    add('box',.34,.60,-.20,.19,.13,.26,'#536971');
    if(b.lamps)for(const edge of [-1,1]) {
      for(let i=-1;i<=1;i++)navLight(edge*.44,.378,i*.72,.044,.18,.55,true);
    }
    navLight(.34,.675,-.20,.135,.16,.47,false);
  }else{
    add('box',0,.38,-.15,.43,.32,.62,'#a4ada1');
    add('box',0,.56,-.11,.44,.07,.49,'#637a7b');
    add('drum',0,.59,-.38,.15,.31,.15,'#596462');
    add('box',0,.64,-.03,.35,.10,.23,'#abb3a8');
    add('post',0,.79,-.18,.035,.47,.035,'#a8b0a5');
    add('drum',0,.31,.58,.29,.10,.29,'#536b6b');
    navLight(0,.71,-.03,.22,.07,.63,false);
    navLight(0,.30,.86,.06,.12,.43,true);
  }
}

function oilRig(b,x,v,size) {
  const h=SEA, y=h+1.01*size, r=.70*size, z=.66*size;
  for(const a of [-1,1])for(const n of [-1,1]){
    b.add('post',x+a*r,h+.48*size,v+n*z,.18*size,1.12*size,.18*size,'#a16e49');
    b.beam(x+a*r,h+.05*size,v+n*z,x-a*r,y-.04*size,v+n*z,.081*size,'#92734f');
  }
  b.add('box',x,y,v,1.82*size,.18*size,1.63*size,'#687a77');
  b.add('box',x-.27*size,y+.20*size,v-.25*size,.65*size,.29*size,.56*size,'#c3b895');
  b.add('drum',x+.42*size,y+.23*size,v-.23*size,.40*size,.41*size,.40*size,'#a6aaa1');
  watchtower(b,x+.24*size,y+.09*size,v+.30*size,size*.78,true);
  for(const side of [-1,1]) {
    b.beam(x-side*r,y+.21*size,v-z,x-side*r,y+.21*size,v+z,.046*size,'#e5b65c');
    for(const end of [-1,1])b.lamp(x+side*r,y+.24*size,v+end*z,.22*size,.08*size,1.34*size,end===1);
  }
  b.lamp(x-.23*size,y+.36*size,v-.25*size,.39*size,.10*size,.65*size);
}


function hydroDam(b,cx,v,extent) {
  const y=-.49, dark='#66787a', concrete='#a5aaa0';
  b.add('box',cx,y-.53,v,extent*2,1.14,1.11,concrete);
  b.add('box',cx,y+.06,v,extent*2+.25,.19,1.22,'#85918b');
  b.add('box',cx,y+.18,v-.49,extent*2+.20,.11,.15,'#aeb0a3');
  for(let t=-extent+.30;t<extent;t+=1.07) {
    b.add('box',cx+t,y-.38,v+.57,.18,.81,.26,dark);
    b.add('box',cx+t,y+.31,v-.26,.46,.47,.47,concrete);
    b.add('box',cx+t,y+.58,v-.26,.51,.09,.54,'#65797c');
    b.add('box',cx+t+.40,y-.49,v+.63,.53,.62,.08,'#7da6a4',-.18);
    b.add('box',cx+t+.40,SEA+.02,v+.92,.54,.018,.46,'#99bfba');
  }
}
function radar(b,x,h,v,scale=1) {
  b.add('drum',x,h+.12*scale,v,.84*scale,.27*scale,.84*scale,'#818c83');
  b.add('post',x,h+.48*scale,v,.17*scale,.69*scale,.17*scale,'#717d78');
  b.add('drum',x,h+.88*scale,v,.73*scale,.12*scale,.73*scale,'#a7b0a2',.88,.23);
  b.add('drum',x,h+.91*scale,v-.035*scale,.61*scale,.13*scale,.61*scale,'#bfc1aa',.88,.23);
  b.beam(x,h+.82*scale,v,x+.07*scale,h+1.23*scale,v+.16*scale,.061*scale,'#6c7670');
}
function convoy(b,x,h,v,angle=0){
  for(let i=0;i<3;i++) {
    const dv=(i-1)*1.21;
    const px=x-Math.sin(angle)*dv+.08*(i%2), pv=v+Math.cos(angle)*dv;
    b.add('box',px,h+.07,pv,.38,.12,.72,'#6c6557',0,angle);
    b.add('box',px,h+.16,pv-.095,.34,.17,.43,'#a19173',0,angle);
    b.add('box',px,h+.186,pv+.23,.33,.22,.20,'#aca184',0,angle);
  }
}
function refinery(b,x,h,v,scale=1) {
  b.add('box',x,h+.055*scale,v,2.5*scale,.13*scale,1.69*scale,'#6e7170');
  for(let j=0;j<3;j++){
    const t=x+(j-1)*.73*scale;
    b.add('drum',t,h+.48*scale,v,.55*scale,.88*scale,.55*scale,'#8b8a7e');
    b.add('drum',t,h+.91*scale,v,.59*scale,.12*scale,.59*scale,'#525d5c');
    b.add('post',t,h+1.25*scale,v,.23*scale,.58*scale,.23*scale,'#88796b');
    b.add('drum',t,h+1.53*scale,v,.26*scale,.13*scale,.26*scale,'#5b5c58');
    b.beam(t,h+.48*scale,v,t,h+.48*scale,v+.64*scale,.14*scale,'#b49869','drum');
  }
  b.beam(x-1.15*scale,h+.49*scale,v+.65*scale,x+1.20*scale,h+.49*scale,v+.65*scale,.14*scale,'#a99469','drum');
}
function fortress(b,cx,h,v,span) {
  b.add('box',cx,h+.30,v,span,.64,.57,'#899184');
  b.add('box',cx,h+.65,v,span+.13,.13,.69,'#9ea598');
  for(let t=-span*.5;t<=span*.5;t+=.68){
    b.add('box',cx+t,h+.77,v-.16,.25,.17,.25,'#7d8a7d');
  }
  for(const d of [-1,1]){
    const x=cx+d*span*.47;
    b.add('box',x,h+.44,v,.82,.94,.80,'#90988a');
    b.add('box',x,h+.94,v,.92,.18,.90,'#63756d');
  }
}

function solarFarm(b,x,v,at,side,phase) {
  const rail='#8b9b9b';
  for(let row=0;row<3;row++){
    for(let col=0;col<3;col++){
      const px=x+side*(col-1)*1.13, pv=v+(row-1)*1.12;
      const ground=at(px,pv), h=Math.max(ground,SEA+.13)+.31;
      b.add('post',px,h-.25,pv,.14,.53,.14,rail);
      b.add('box',px,h,pv,1.04,.09,.83,rail,-.18);
      const pane=['#29576c','#365e7d','#30617b'][(col+2*row+phase)%3];
      b.add('box',px,h+.045,pv,1.00,.035,.775,pane,-.18);
      b.add('box',px,h+.07,pv,.028,.019,.78,'#8199a6',-.18);
      for(const div of [-.235,.235])
        b.add('box',px+div,h+.065,pv,.013,.013,.78,'#547e90',-.18);
      for(const div of [-.18,.18])
        b.add('box',px,h+.064-div*.18,pv+div,1.,.017,.014,'#6e91a1');
    }
  }
  const inner=x-side*1.72;
  b.add('box',inner,Math.max(SEA+.27,at(inner,v)+.09),v,.30,.15,3.55,'#aabaad');
}

function railWagons(b,cx,v,skew,phase) {
  const angle=Math.atan(skew), y=-.13;
  for(let i=0;i<4;i++){
    const t=-2.43+i*1.16+.42*(phase-1);
    const x=cx+t, p=v+t*skew;
    b.add('box',x,y,p,1.04,.095,.46,'#485351',0,angle);
    if(i===0){
      b.add('box',x,y+.16,p,.91,.26,.40,'#8e5142',0,angle);
      b.add('box',x-.28,y+.36,p,.28,.18,.43,'#797567',0,angle);
      b.add('drum',x+.19,y+.40,p+.19*skew,.12,.19,.12,'#454e4c');
    }else{
      b.add('box',x,y+.18,p,.94,.24,.46,'#a07858',0,angle);
      b.add('box',x,y+.313,p,.78,.045,.32,'#393e40',0,angle);
      b.add('crown',x-.16,y+.35,p,.40,.12,.28,'#5b5c55',0,angle);
      b.add('crown',x+.17,y+.355,p,.43,.13,.29,'#494c4a',0,angle);
    }
  }
}

function polarStation(b,x,v,at,side) {
  const h=at(x,v);
  b.add('drum',x,h+.17,v,1.58,.33,1.58,'#6d8b8c');
  b.add('drum',x,h+.40,v,1.08,.39,1.08,'#9babb0');
  b.add('radome',x,h+.62,v,1.14,1.14,1.14,'#baced1',0,.22);
  b.lamp(x,h+.62,v+.55,.45,.07,.87,true);
  for(const delta of [-2.7,2.4]){
    const px=x+side*.51,pv=v+delta,y=at(px,pv);
    b.add('drum',px,y+.10,pv,1.34,.20,1.34,'#7c9094');
    b.add('post',px,y+.44,pv,.21,.65,.21,'#748e92');
    b.add('dish',px,y+.76,pv,1.8,1.8,1.8,'#93b8bb',side*.65,.24);
    b.beam(px,y+.78,pv,px,y+1.50,pv+side*.52,.06,'#b6c8c6');
    b.lamp(px,y+1.52,pv+side*.52,.11,.11,.68,false);
    b.beam(x,h+.18,v,px,y+.17,pv,.08,'#657a7a','drum');
  }
}

function cargoWharf(b,x,v,at,side,phase) {
  const h=Math.max(SEA+.71,at(x,v)), crane=x+side*.22;
  b.add('box',x,h-.18,v,2.8,.43,6.0,'#758485');
  const edge=x-side*1.36;
  b.add('box',edge,h+.08,v,.13,.12,6.0,'#b2a57d');
  for(let i=-2;i<=2;i++)
    b.add('box',edge-side*.11,h-.22,v+i*.98,.20,.53,.42,'#424d50');
  for(let i=0;i<3;i++){
    const pv=v-2.02+i*1.18,px=x+side*.94;
    const paint=['#a45c4d','#62827d','#b29463'][(i+phase)%3];
    b.add('box',px,h+.23,pv,.53,.43,.99,paint);
    b.add('box',px,h+.465,pv,.51,.035,.95,'#9b9a83');
    for(let k=-1;k<=1;k++)b.add('box',px,h+.49,pv+k*.27,.49,.017,.024,paint);
  }
  const tower=h+1.24,head=crane-side*2.08;
  for(const d of [-1,1]){
    b.beam(crane-d*.39,h+.04,v-.48,crane-d*.20,tower,v-.25,.12,'#b48955');
    b.beam(crane+d*.39,h+.04,v+.48,crane+d*.20,tower,v+.25,.12,'#b48955');
    b.beam(crane+d*.39,h+.04,v-.48,crane-d*.20,tower,v-.25,.06,'#897557');
  }
  b.add('box',crane,tower,v,.58,.23,.69,'#967957');
  b.beam(crane+side*.53,tower+.12,v,head,tower+.13,v,.105,'#b29666');
  b.beam(crane,tower+.78,v,head,tower+.15,v,.072,'#bba46d');
  b.beam(crane+side*.53,tower+.12,v,crane,tower+.78,v,.10,'#b49665');
  b.beam(head,tower+.12,v,head,h+.45,v,.038,'#576267');
  b.add('box',head,h+.39,v,.47,.10,.27,'#c8af70');
}

function eclipseTower(b,x,v,at,scale) {
  const h=at(x,v),base='#745965',edge='#ad807b';
  b.add('drum',x,h+.12*scale,v,2.4*scale,.24*scale,2.4*scale,base);
  b.add('drum',x,h+.31*scale,v,1.84*scale,.20*scale,1.84*scale,'#684d5a');
  b.add('post',x,h+.80*scale,v,.86*scale,.89*scale,.86*scale,'#665260');
  b.add('drum',x,h+1.23*scale,v,1.02*scale,.12*scale,1.02*scale,edge);
  b.add('drum',x,h+1.37*scale,v,.75*scale,.20*scale,.75*scale,'#bb7259');
  b.add('cone',x,h+1.80*scale,v,.90*scale,.74*scale,.90*scale,'#584655',0,.41);
  for(let k=0;k<6;k++){
    const angle=Math.PI*k/3,dx=Math.sin(angle)*scale,dv=Math.cos(angle)*scale;
    b.beam(x+dx*.92,h+.27*scale,v+dv*.92,x+dx*.34,h+1.13*scale,v+dv*.34,.17*scale,edge);
    b.add('box',x+dx*.95,h+.31*scale,v+dv*.95,.34*scale,.40*scale,.34*scale,base,0,angle);
  }
}

function landmarks(b,land,index,mission,rng) {
  const s=index*CHUNK, phase=((index%4)+4)%4;
  const v=6.1+7.1*rng(), cx=land.channel(s+v), side=phase%2===0?-1:1;
  const at=(x,d)=>Math.max(SEA,land.height(x,s+d));
  const onLand=(d,sign)=>{
    const x0=land.channel(s+d);
    for(let step=0;step<23;step++){
      const x=x0+sign*(3.4+step*.40);
      if(at(x,d)>SEA+.38)return x;
    }
    return x0+sign*10.5;
  };
  const shore=onLand(v,side), ground=at(shore,v);
  switch(mission){
    case 0: {
      if(phase===0||phase===3){
        const right=onLand(v,1),left=onLand(v,-1);
        const radius=Math.min(5.6,(right-left)*.51);
        bridge(b,(left+right)*.5,v,radius,-.46,'wood',phase===0?.34:-.23);
      }else{
        bridge(b,shore-side*1.0,v,1.64,Math.max(-.56,ground+.05),'wood',.12);
        ship(b,shore-side*2.2,SEA,v+1.15,.59,0,.24);
      }
      if(phase===0||phase===2) lighthouse(b,shore,ground,v);
      else hut(b,shore+side*.38,at(shore+side*.38,v+1),v+1,.85);
      break;
    }
    case 1: {
      if(phase!==2) bridge(b,cx,v,6.8,-.25,'rail',phase%2?.31:-.24);
      const x=cx+side*(3.8+rng()*.9);
      watchtower(b,x,at(x,v+.7),v+.7,1.23,true);
      if(phase===1)refinery(b,x+side*1.9,at(x+side*1.9,v+2),v+2,.86);
      break;
    }
    case 2: {
      watchtower(b,shore,ground,v,1.15);
      radar(b,shore+side*1.15,at(shore+side*1.15,v-1),v-1,.86);
      hut(b,shore+side*.79,at(shore+side*.79,v+1.0),v+1.0,.76);
      if(phase===0)bridge(b,cx,v+1,4.35,-.53,'wood',-.17);
      break;
    }
    case 3: {
      const trail=land.channel(s+v),turn=Math.atan((land.channel(s+v+1)-land.channel(s+v-1))/2);
      convoy(b,trail,at(trail,v),v,-turn);
      for(let j=0;j<3;j++) {
        const d=v+1.04*j,x=trail+side*(3.2+rng()*.57);
        hut(b,x,at(x,d),d,.84,.1*j);
      }
      if(phase===2)watchtower(b,trail-side*3.3,at(trail-side*3.3,v),v,1.04);
      break;
    }
    case 4: {
      if(phase===0||phase===2)hydroDam(b,cx,v,4.8);
      else bridge(b,cx,v,4.0,-.45,'rail',.05);
      hut(b,shore+side*.7,at(shore+side*.7,v+1),v+1,1.12);
      radar(b,shore,ground,v+.15,.89);
      break;
    }
    case 5: {
      const x=cx+side*3.9;
      radar(b,x,at(x,v),v,1.3);
      hut(b,x+side*.9,at(x+side*.9,v+.8),v+.8,.97);
      for(let j=0;j<5;j++){
        const d=v-3.0+j*1.3, px=land.channel(s+d)+side*1.77,h=at(px,d);
        b.add('post',px,h+.28,d,.081,.57,.081,'#a28370');
        b.lamp(px,h+.59,d,.12,.12,.86,j===2);
      }
      break;
    }
    case 6: {
      oilRig(b,cx+side*2.9,v,1.11);
      if(phase%2===0)oilRig(b,cx-side*4.0,v+3,.75);
      ship(b,cx-side*1.8,SEA,v-1.4,.85,0,side*.23);
      break;
    }
    case 7: {
      refinery(b,shore+side*.6,ground,v,1.08);
      if(phase===0||phase===3){
        bridge(b,cx,v+1,4.2,-.43,'rail',-.12);
        b.beam(cx-4,-.12,v+1.6,cx+4,-.12,v+.63,.18,'#947e67','drum');
      }
      break;
    }
    case 8: {
      ship(b,cx+side*2.6,SEA,v,phase%2===0?1.65:1.25,phase%2===0?2:1,.15*side);
      ship(b,cx-side*2.1,SEA,v+2.75,.89,1,-.11*side);
      if(phase===1)ship(b,cx-side*3.8,SEA,v-2.1,1.3,2,.08*side);
      break;
    }
    case 9: {
      fortress(b,shore+side*1.7,ground,v,3.7);
      radar(b,shore+side*2,at(shore+side*2,v-1),v-1,.98);
      if(phase===0||phase===2)bridge(b,cx,v+2.2,4.65,-.41,'rail',.21);
      break;
    }
    case 10: {
      solarFarm(b,cx+side*2.85,v,at,side,phase);
      solarFarm(b,cx-side*4.15,v+4,at,-side,(phase+1)%4);
      if(phase%2===0)hut(b,shore,ground,v-2.3,.81);
      break;
    }
    case 11: {
      const skew=.46*side;
      bridge(b,cx,v,7.3,-.25,'rail',skew);
      railWagons(b,cx,v,skew,phase);
      const yard=cx+side*4.45, h=at(yard,v-2.8);
      refinery(b,yard,h,v-2.8,.8);
      b.beam(yard-.86,h+.45,v-2.16,yard-2.12,h+1.03,v-3.63,.24,'#7e7364');
      break;
    }
    case 12: {
      const station=cx+side*3.48;
      polarStation(b,station,v,at,side);
      hut(b,station-side*.85,at(station-side*.85,v+2),v+2,.85);
      break;
    }
    case 13: {
      const dock=cx+side*4.62;
      cargoWharf(b,dock,v,at,side,phase);
      ship(b,dock-side*2.47,SEA,v+1.2,1.10,1,side*.08);
      if(phase%2===1)ship(b,cx-side*3,SEA,v-2.65,.78,0,-.12);
      break;
    }
    case 14: {
      eclipseTower(b,shore,v,at,1.11);
      const outpost=onLand(v+3.1,-side);
      eclipseTower(b,outpost,v+3.1,at,.68);
      if(phase%2===0){
        const road=(shore+outpost)*.5,width=Math.min(6.7,Math.abs(shore-outpost)*.5);
        bridge(b,road,v+1.6,width,-.38,'rail',-.25*side);
      }
      break;
    }
  }
}


export function createTerrain(scene,missionIndex,seed=1) {
  const mission=THREE.MathUtils.euclideanModulo(Math.trunc(missionIndex)||0,palettes.length);
  seed=(seed|0)+mission*131;
  const root=new THREE.Group();
  root.name='Scrolling mission landscape';
  scene.add(root);
  const landscape=makeLandscape(mission,seed);
  const materials=surfaceMaterials(mission,seed),shapes=primitives();
  const visible=new Map();
  const wet=!dryMissions.has(mission);
  const route=reconSectors[mission];
  const nightVision=distance=>reconStrength(route,distance);
  let lastFirst=Infinity,disposed=false;
  function makeChunk(i) {
    const body=new THREE.Group(), surface=surfaceGeometry(landscape,i);
    const batch=new SceneryBatch(shapes,!!route),rng=randomStream(i,seed);
    rockField(batch,landscape,i,mission,rng);
    landmarks(batch,landscape,i,mission,rng);
    const atlas=batch.shadowAtlas(landscape,i);
    function shaded(material){
      return new THREE.ShaderMaterial({defines:material.defines,vertexShader:material.vertexShader,fragmentShader:material.fragmentShader,
        uniforms:{...material.uniforms,siteShade:{value:atlas},sectionStart:{value:i*CHUNK}}});
    }
    const ground=new THREE.Mesh(surface,shaded(materials.land));
    body.add(ground);
    if(wet) {
      const sea=new THREE.Mesh(surface,shaded(materials.water));
      sea.renderOrder=0;
      body.add(sea);
    }
    const decor=batch.bake();
    body.add(new THREE.Mesh(decor,materials.props));
    root.add(body);
    return {body,surface,decor,atlas};
  }
  function dropChunk(chunk) {
    root.remove(chunk.body);
    for(const mesh of chunk.body.children)if(mesh.geometry===chunk.surface)mesh.material.dispose();
    chunk.atlas.dispose();
    chunk.surface.dispose();
    chunk.decor.dispose();
  }
  function update(distance,time) {
    if(disposed || !Number.isFinite(distance))return;
    const first=Math.floor((distance-24)/CHUNK);
    if(first!==lastFirst){
      const last=first+3;
      for(const [id,section] of visible) {
        if(id<first || id>last){dropChunk(section);visible.delete(id);}
      }
      for(let i=first;i<=last;i++){
        if(!visible.has(i))visible.set(i,makeChunk(i));
      }
      lastFirst=first;
    }
    for(const [i,section] of visible)section.body.position.z=distance-i*CHUNK;
    materials.water.uniforms.clock.value=Number.isFinite(time)?time:0;
    materials.recon.value=nightVision(distance);
  }
  function dispose() {
    if(disposed)return;
    disposed=true;
    for(const entry of visible.values())dropChunk(entry);
    visible.clear();
    for(const geometry of Object.values(shapes))geometry.dispose();
    materials.texture.dispose();materials.props.dispose();materials.water.dispose();materials.land.dispose();
    scene.remove(root);
  }
  update(0,0);
  return {update,dispose,nightVision,heightAt:(x,z,distance)=>landscape.height(x,distance-z),seaLevel:SEA};
}

