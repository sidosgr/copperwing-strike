import * as THREE from '../vendor/three.module.js';

// All dimensions are world units. Models share immutable geometry and materials
// across instances. Moving machinery and destructible mounts stay separate.
const metal = new THREE.MeshStandardMaterial({
  vertexColors: true, metalness: 0.32, roughness: 0.5
});
const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
const glass = new THREE.MeshStandardMaterial({
  vertexColors: true, metalness: 0.45, roughness: 0.15
});
const materials = { metal, light, glass };
const templates = new Map();
const palette = new Map();
const primitives = new Map();
const P = {
  dark: 0x15242b, black: 0x0c1820, carbon: 0x26383d, steel: 0x54676b,
  silver: 0xb2c2bd, white: 0xe5e5cf, cream: 0xf6d897, gold: 0xf5a937,
  copper: 0xc74428, red: 0x913225, deepRed: 0x61291f, blue: 0x174e62,
  glass: 0x31889b, shine: 0xb2f9ef, teal: 0x467f80, mint: 0x9ed7c1,
  olive: 0x697260, tan: 0xb79a64, snow: 0xc7d8d9, navy: 0x3d5464,
  ice: 0x76d9f1, violet: 0xa489f6, hot: 0xffad54
};

function color(value) {
  if (!palette.has(value)) palette.set(value, new THREE.Color(value));
  return palette.get(value);
}

function primitive(key, make) {
  if (!primitives.has(key)) {
    const geometry = make();
    if (geometry.index) {
      primitives.set(key, geometry.toNonIndexed());
      geometry.dispose();
    } else primitives.set(key, geometry);
  }
  return primitives.get(key);
}

// Bake colored subassemblies into one mesh per material. This keeps an entire
// fighter formation affordable even on mobile GPUs.
class Hull {
  constructor() {
    this.layers = new Map();
  }
  layer(surface) {
    if (!this.layers.has(surface)) this.layers.set(surface, { pos: [], nor: [], rgb: [] });
    return this.layers.get(surface);
  }
  tri(a, b, c, tint, surface = 'metal') {
    const pos = new THREE.Vector3(...a);
    const normal = new THREE.Vector3(...b).sub(pos)
      .cross(new THREE.Vector3(...c).sub(pos)).normalize();
    const batch = this.layer(surface);
    const rgb = color(tint);
    batch.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      batch.nor.push(normal.x, normal.y, normal.z);
      batch.rgb.push(rgb.r, rgb.g, rgb.b);
    }
  }
  quad(a, b, c, d, tint, surface) {
    this.tri(a, b, c, tint, surface);
    this.tri(a, c, d, tint, surface);
  }
  geo(geometry, tint, xyz, scale, rot = [0, 0, 0], surface = 'metal') {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(...xyz),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
      new THREE.Vector3(...scale)
    );
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const vertex = new THREE.Vector3();
    const a = geometry.attributes;
    const batch = this.layer(surface);
    const rgb = color(tint);
    for (let i = 0; i < a.position.count; i++) {
      vertex.fromBufferAttribute(a.position, i).applyMatrix4(matrix);
      batch.pos.push(vertex.x, vertex.y, vertex.z);
      vertex.fromBufferAttribute(a.normal, i).applyMatrix3(normalMatrix).normalize();
      batch.nor.push(vertex.x, vertex.y, vertex.z);
      batch.rgb.push(rgb.r, rgb.g, rgb.b);
    }
  }
  box(x,y,z,w,h,d,tint,rot = 0,surface = 'metal') {
    this.geo(primitive('box', () => new THREE.BoxGeometry()), tint, [x,y,z], [w,h,d], [0,rot,0], surface);
  }
  ell(x,y,z,w,h,d,tint,surface = 'metal') {
    this.geo(primitive('ell', () => new THREE.SphereGeometry(1,12,6)), tint, [x,y,z], [w,h,d], [0,0,0], surface);
  }
  cylinder(x,y,z,r1,r2,h,tint,rx = 0,n = 10,surface = 'metal') {
    const key = 'cyl/' + r1 + '/' + r2 + '/' + n;
    this.geo(primitive(key, () => new THREE.CylinderGeometry(r1,r2,1,n)),
      tint, [x,y,z], [1,h,1], [rx,0,0], surface);
  }
  beam(a,b,w,tint,h = w) {
    const start = new THREE.Vector3(...a);
    const end = new THREE.Vector3(...b);
    const direction = end.clone().sub(start);
    const rotation = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0,0,1), direction.clone().normalize()
    );
    const angles = new THREE.Euler().setFromQuaternion(rotation);
    this.geo(primitive('box', () => new THREE.BoxGeometry()), tint, start.lerp(end,0.5).toArray(),
      [w,h,direction.length()], [angles.x,angles.y,angles.z]);
  }
  // Extrude a plan-view polygon and machine a small chamfer into its top.
  plate(outline,y,h,tint,bevel = .08,surface = 'metal') {
    let pts = outline.slice();
    let area = 0;
    for (let i=0;i<pts.length;i++) {
      const p=pts[i], q=pts[(i+1)%pts.length];
      area += p[0]*q[1]-p[1]*q[0];
    }
    if (area > 0) pts.reverse();
    const center = pts.reduce((p,q) => [p[0]+q[0]/pts.length,p[1]+q[1]/pts.length],[0,0]);
    const contour = pts.map(p=>new THREE.Vector2(...p));
    const vertices = (at,r) => pts.map(p=>[
      center[0]+(p[0]-center[0])*r,at,center[1]+(p[1]-center[1])*r
    ]);
    const top=vertices(y+h,1-bevel), edge=vertices(y+h*.63,1), base=vertices(y,1-bevel*.55);
    for (const [ia,ib,ic] of THREE.ShapeUtils.triangulateShape(contour,[])) {
      const [a,b,c]=[top[ia],top[ib],top[ic]];
      const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])>0;
      this.tri(a,up?b:c,up?c:b,tint,surface);
      this.tri(base[ia],base[up?ic:ib],base[up?ib:ic],tint,surface);
    }
    for(let i=0;i<pts.length;i++) {
      const j=(i+1)%pts.length;
      this.quad(base[i],base[j],edge[j],edge[i],tint,surface);
      this.quad(edge[i],edge[j],top[j],top[i],tint,surface);
    }
  }
  finish(name) {
    const group = new THREE.Group();
    group.name = name;
    for (const [surface, batch] of this.layers) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(batch.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(batch.nor, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(batch.rgb, 3));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g,materials[surface]);
      mesh.name = surface;
      mesh.castShadow = surface === 'metal';
      mesh.receiveShadow = surface === 'metal';
      group.add(mesh);
    }
    return group;
  }
}

function oct(x,z,w,d,chamfer = .18) {
  const a=w/2,b=d/2,c=Math.min(a,b)*chamfer;
  return [[x-a+c,z-b],[x+a-c,z-b],[x+a,z-b+c],[x+a,z+b-c],
    [x+a-c,z+b],[x-a+c,z+b],[x-a,z+b-c],[x-a,z-b+c]];
}
function mirrored(points,side) { return points.map(([x,z])=>[x*side,z]); }
function polygonAt(points,x,z) { return points.map(([px,pz])=>[x+px,z+pz]); }
function pod(h,x,z,y,width,length,tint) {
  const w=width*.5,d=length*.5;
  h.plate(polygonAt([[0,-d],[w*.74,-d*.73],[w,-d*.32],[w,d*.73],[w*.62,d],[-w*.62,d],[-w,d*.73],[-w,-d*.32],[-w*.74,-d*.73]],x,z), y, width*.55,tint,.12);
}
function cockpit(h,x,z,y,w,d) {
  h.ell(x,y,z,w*1.12,w*.52,d*1.03,P.black);
  h.ell(x,y+w*.12,z,w,w*.78,d,P.glass,'glass');
  h.box(x,y+w*.81,z+d*.15,w*1.27,.025,.035,P.silver);
  h.beam([x-w*.40,y+w*.74,z-d*.40],[x-w*.24,y+w*.74,z+d*.48],.018,P.shine);
}
function vent(h,x,z,y,w,d,turn=0) {
  h.box(x,y,z,w,.022,d,P.black,turn);
  const c=Math.cos(turn),s=Math.sin(turn);
  for(let j=-1;j<=1;j++){
    const off=j*d*.25;
    h.box(x+s*off,y+.016,z+c*off,w*.85,.018,d*.09,P.steel,turn);
  }
}
function insignia(h,x,z,y,s,tint) {
  h.plate(polygonAt([[-s,0],[-s*.18,-s*.29],[0,-s*.78],[s*.19,-s*.29],[s,0],[0,s*.27]],x,z),y,.012,tint,.01);
}
function missile(h,x,y,z,len,tint=P.white) {
  const r=len*.075;
  h.cylinder(x,y,z,r,r,len*.72,tint,Math.PI/2,7);
  h.cylinder(x,y,z-len*.45,r,0,len*.20,P.copper,Math.PI/2,7);
  h.box(x,y,z+len*.28,r*3.6,.026,len*.17,P.silver);
}
function gun(h,x,y,z,scale=1) {
  h.cylinder(x,y,z,.043*scale,.043*scale,.44*scale,P.dark,Math.PI/2,8);
  h.cylinder(x,y,z-.18*scale,.054*scale,.054*scale,.12*scale,P.silver,Math.PI/2,8);
}
function exhaust(h,x,y,z,r) {
  h.cylinder(x,y,z,r*1.12,r,.13,P.carbon,Math.PI/2,10);
  h.cylinder(x,y,z+.073,r*.79,r*.79,.035,P.hot,Math.PI/2,10,'light');
  h.cylinder(x,y,z+.097,r*.40,r*.40,.018,P.cream,Math.PI/2,8,'light');
}
function tailFin(h,x,y,z,height,len,tint) {
  const sign=x<0?-1:1;
  const a=[x,y,z-len*.52],b=[x,y,z+len*.48],c=[x+sign*.065,y+height,z+len*.28],
    d=[x+sign*.065,y+height*.88,z+len*.04];
  const offset=p=>[p[0]+.038,p[1],p[2]];
  h.quad(a,b,c,d,tint); h.quad(offset(d),offset(c),offset(b),offset(a),tint);
  h.quad(d,c,offset(c),offset(d),P.cream);
  h.quad(b,a,offset(a),offset(b),tint);
  h.quad(a,d,offset(d),offset(a),tint); h.quad(c,b,offset(b),offset(c),tint);
}

function railMount(h,side,level) {
  const x=side*.29,z=-.50,reach=.38+level*.075;
  pod(h,x,z+.17,.075,.19,.54,P.carbon);
  for(const gap of [-.045,.045]) {
    h.box(x+gap,.18,z-reach*.36,.035,.065,reach,P.silver);
  }
  h.box(x,.188,z-reach*.32,.025,.031,reach*.82,P.violet,0,'light');
  for(let i=0;i<level;i++)h.box(x,.225,z+.24-i*.095,.135,.036,.034,P.violet,0,'light');
}
function laserMount(h,level) {
  const z=-.72,reach=.36+level*.06;
  h.plate(oct(0,z,.23,.49,.5),.17,.10,P.steel);
  h.cylinder(0,.224,z-reach*.52,.06,.085,reach,P.navy,Math.PI/2,10);
  h.cylinder(0,.224,z-reach,.053,.055,.034,P.ice,Math.PI/2,10,'light');
  for(let i=0;i<level;i++)
    h.cylinder(0,.224,z-.08-i*.087,.077,.077,.032,P.ice,Math.PI/2,10,'light');
}
function missileRack(h,side,level){
  const x=side*.79;
  h.plate(oct(x,.12,.19+level*.045,.46),.055,.078,P.dark);
  for(let i=0;i<level;i++) {
    const dx=(i-(level-1)/2)*.082;
    missile(h,x+dx,.145,.025+Math.abs(dx)*.45,.53,P.white);
  }
}
function fighterBody(cannons,wings,armor,shield,magnet,missiles,railgun,laser) {
  const h=new Hull();
  for (const s of [-1,1]) {
    h.plate(mirrored([[.10,-.53],[.29,-.40],[1.03,.14],[1.12,.42],[.90,.43],[.45,.21],[.26,.60],[.13,.49]],s),-.08,.16,P.copper);
    h.plate(mirrored([[.35,-.29],[.88,.073],[.97,.23],[.75,.13],[.33,-.16]],s),.084,.022,P.deepRed);
    h.plate(mirrored([[.70,-.08],[.79,-.023],[.91,.32],[.81,.28]],s),.105,.014,P.white,.01);
    h.plate(mirrored([[.79,-.023],[.84,.011],[.96,.34],[.91,.32]],s),.106,.015,P.gold,.01);
    h.plate(mirrored([[.19,.40],[.60,.62],[.70,.83],[.49,.80],[.24,.72]],s),.05,.08,P.copper);
    pod(h,s*.43,.16,.065,.25,1.00,P.red);
    h.ell(s*.43,.19,-.18,.114,.115,.18,P.dark);
    h.box(s*.43,.24,-.08,.18,.03,.06,P.silver);
    vent(h,s*.43,.22,.209,.16,.23);
    exhaust(h,s*.43,.13,.64,.095);
    tailFin(h,s*.41,.16,.52,.30,.45,P.copper);
    gun(h,s*.35,.08,-.45,cannons?1.24:1);
    h.box(s*1.028,.10,.32,.044,.035,.072,s<0?P.ice:P.hot,0,'light');
    if(wings) gun(h,s*.61,.075,-.11,.75+wings*.12);
    if(wings>=2) gun(h,s*.68,.075,-.045,.56+wings*.09);
    if(missiles) missileRack(h,s,missiles);
    if(railgun) railMount(h,s,railgun);
    if(cannons>=2) gun(h,s*.58,.06,-.30,1.10);
    if(armor) h.plate(mirrored([[.16,-.26],[.28,-.21],[.31,.15],[.24,.42],[.18,.36]],s),.16,.065,armor>=2?P.silver:P.steel);
    if(shield) h.box(s*.48,.235,.38,.08,.022,.08,P.ice,0,'light');
    if(magnet) h.box(s*.24,.18,.46,.07,.032,.12,P.gold);
  }
  pod(h,0,-.005,-.02,.45,1.91,P.copper);
  h.plate([[0,-.94],[.044,-.78],[.044,.73],[0,.86],[-.044,.73],[-.044,-.78]],.223,.013,P.cream,.02);
  cockpit(h,0,-.29,.225,.166,.35);
  h.plate(oct(0,.36,.30,.41),.205,.069,P.red);
  vent(h,0,.40,.277,.19,.21);
  exhaust(h,0,.097,.88,.117);
  insignia(h,-.66,.09,.112,.093,P.cream);
  if(laser) laserMount(h,laser);
  return h.finish('copperwing');
}
function upgrade(v) { return Math.max(0,Math.min(4,Math.floor(Number(v)||0))); }
function instance(key,build) {
  if (!templates.has(key)) templates.set(key,build());
  const model=templates.get(key).clone(true);
  const rotors=[],parts=[];
  model.traverse(o=>{
    if(o.name.startsWith('rotor:')) rotors.push(o);
    if(o.name.startsWith('mount:')) parts.push(o);
  });
  Object.defineProperties(model.userData,{
    rotors:{value:rotors,configurable:true},
    parts:{value:parts,configurable:true}
  });
  return model;
}
export function createFighter(upgrades={}) {
  const levels=[upgrades.cannon??upgrades.cannons,upgrades.wing??upgrades.wings,upgrades.armor,
    upgrades.shield,upgrades.magnet,upgrades.missile??upgrades.missiles,
    upgrades.railgun??upgrades.rail,upgrades.laser??upgrades.lasers].map(upgrade);
  return instance('fighter/'+levels.join('/'),()=>fighterBody(...levels));
}

function rotor(radius,x,y,z,reverse=false,blades=4) {
  const h=new Hull();
  for(let i=0;i<blades;i++){
    const a=i*Math.PI*2/blades;
    const trace = (r,v) => [Math.cos(a)*r-Math.sin(a)*v,Math.sin(a)*r+Math.cos(a)*v];
    h.plate([trace(.07,-.02),trace(radius*.83,-radius*.043),trace(radius,-radius*.034),
      trace(radius*.99,radius*.012),trace(radius*.80,radius*.04),trace(.07,.035)],0,.025,P.dark,0);
    h.plate([trace(radius*.83,-radius*.04),trace(radius*.91,-radius*.037),
      trace(radius*.9,radius*.023),trace(radius*.83,radius*.035)],.027,.006,P.gold,0);
  }
  h.cylinder(0,.018,0,radius*.09,radius*.11,.095,P.silver,0,8);
  const r=h.finish('rotor:'+(reverse?'-':'+'));
  r.position.set(x,y,z);
  return r;
}
function pylonGun(h,x,y,z,length,tint,twin=false) {
  const radius=Math.min(.36,length*.27);
  h.cylinder(x,y+.04,z,radius*1.20,radius*1.30,.12,P.dark,0,12);
  h.cylinder(x,y+.13,z,radius,radius*1.17,.19,P.silver,0,10);
  h.plate(oct(x,z,radius*1.7,radius*1.82,.40),y+.15,.20,tint);
  for(const s of twin?[-1,1]:[0]){
    const off=s*radius*.56;
    h.cylinder(x+off,y+.28,z+length*.47,radius*.21,radius*.27,length,P.carbon,Math.PI/2,8);
    h.cylinder(x+off,y+.28,z+length*.83,radius*.29,radius*.29,length*.24,P.silver,Math.PI/2,8);
    h.cylinder(x+off,y+.28,z+length*.962,radius*.18,radius*.18,.018,P.black,Math.PI/2,8);
  }
}
function tread(h,x,z,y,w,d,tint) {
  h.plate(oct(x,z,w,d,.40),y,.27,P.black);
  const n=Math.max(6,Math.round(d/.17));
  for(let i=0;i<n;i++)
    h.box(x,y+.24,z+(i-(n-1)/2)*d/n,w*1.02,.095,d/n*.48,P.steel);
  h.plate(oct(x,z,w*.76,d*.89,.45),y+.27,.125,tint);
}
function shipHull(h,w,d,tint) {
  const shape=[[0,d*.52],[w*.37,d*.36],[w*.5,d*.05],[w*.47,-d*.38],
    [w*.33,-d*.5],[-w*.33,-d*.5],[-w*.47,-d*.38],[-w*.5,d*.05],[-w*.37,d*.36]];
  h.plate(shape,-.10,.46,P.dark,.18);
  h.plate(shape.map(([x,z])=>[x*.96,z*.99]),.15,.22,tint,.08);
}
function aircraft(kind,variant) {
  const h=new Hull();
  const accent=[P.teal,P.olive,P.navy,P.red][variant];
  const w=kind==='bomber'?1.47:kind==='interceptor'?1.04:.85;
  const d=kind==='bomber'?1.21:.94;
  const body=kind==='bomber'?P.navy:accent;
  for(const s of [-1,1]){
    const plan= kind==='scout'?[[.08,-.36],[w,-.12],[w*.90,.15],[.21,.12],[.12,.42]]
      :kind==='interceptor'?[[.08,-.53],[w*.89,.18],[w,.57],[.69,.45],[.25,.29],[.12,.60]]
      :[[.12,-.42],[w*.75,-.08],[w,.15],[w*.95,.36],[.40,.18],[.20,.56]];
    h.plate(mirrored(plan,s),-.08,.14,body);
    h.plate(mirrored([[w*.66,-.05],[w*.75,.011],[w*.83,.20],[w*.68,.15]],s),.065,.017,P.cream,.04);
    h.plate(mirrored([[.11,.43],[w*.47,.60],[w*.51,.80],[.17,.71]],s),.06,.08,accent);
    if(kind==='bomber'||kind==='interceptor'){
      const xx=s*(kind==='bomber'?.68:.45);
      pod(h,xx,.07,.035,kind==='bomber'?.30:.20,kind==='bomber'?1.22:.87,accent);
      vent(h,xx,.12,kind==='bomber'?.205:.155,.13,.25);
      exhaust(h,xx,.08,kind==='bomber'?.64:.48,.071);
      tailFin(h,xx,.13,.42,.19,.32,body);
    }
    if(kind==='bomber') missile(h,s*1.03,.03,.15,.46);
    gun(h,s*(kind==='scout'?.48:.32),.04,-.31,.76);
  }
  pod(h,0,0,-.02,kind==='bomber'?.54:.36,d*1.8,body);
  cockpit(h,0,-.29,kind==='bomber'?.26:.18,kind==='bomber'?.19:.14,.24);
  tailFin(h,0,.14,.56,.30,.45,accent);
  insignia(h,-w*.57,.045,.081,.075,P.white);
  const craft=h.finish('airframe');
  if(kind==='scout') {
    h.cylinder(0,.09,-.81,.05,.075,.17,P.steel,Math.PI/2,8);
    const prop=rotor(.40,0,.085,-.80,false,3);
    // A nose propeller turns in the plane perpendicular to the fuselage.
    const hub=new THREE.Group();hub.position.copy(prop.position);prop.position.set(0,0,0);
    hub.rotation.x=Math.PI/2;hub.add(prop);craft.add(hub);
  }
  craft.rotation.y=Math.PI;
  const root=new THREE.Group();root.add(craft);return root;
}
function helicopter(variant) {
  const h=new Hull(),accent=[P.tan,P.olive,P.teal,P.navy][variant];
  pod(h,0,-.06,0,.57,1.22,accent);
  cockpit(h,0,.21,.26,.21,.31);
  h.plate([[0,-1.13],[.11,-.76],[.20,-.15],[-.20,-.15],[-.11,-.76]],.09,.20,accent);
  h.box(0,.22,-.86,.69,.075,.19,accent);
  for(const s of [-1,1]){
    h.plate(mirrored([[.16,-.13],[.59,.04],[.60,.18],[.23,.09]],s),.10,.10,accent);
    h.cylinder(s*.48,.11,.04,.089,.089,.36,P.dark,Math.PI/2,8);
    h.beam([s*.16,.04,-.34],[s*.30,-.18,-.40],.035,P.silver);
    h.beam([s*.16,.04,.30],[s*.30,-.18,.24],.035,P.silver);
    h.box(s*.30,-.17,-.07,.058,.05,.99,P.carbon);
  }
  h.cylinder(0,.39,-.05,.077,.11,.21,P.dark);
  const group=h.finish('helicopter');
  group.add(rotor(.92,0,.52,-.05,!!(variant%2)),rotor(.24,0,.32,-.98,true,3));
  return group;
}
function drone(variant) {
  const h=new Hull(),accent=[P.teal,P.olive,P.silver,P.navy][variant];
  h.plate([[0,.62],[.32,.35],[.42,-.22],[0,-.47],[-.42,-.22],[-.32,.35]],0,.21,accent);
  h.ell(0,.21,.17,.16,.08,.15,P.violet,'glass');
  for(const s of [-1,1]) {
    h.beam([s*.17,.08,-.14],[s*.61,.08,-.07],.12,P.carbon);
    h.cylinder(s*.66,.08,-.05,.29,.25,.13,accent,0,14);
    h.cylinder(s*.66,.159,-.05,.228,.23,.035,P.black,0,14);
    pylonGun(h,s*.30,.04,.30,.35,P.steel);
  }
  const g=h.finish('drone');
  for(const s of [-1,1]) g.add(rotor(.21,s*.66,.19,-.05,s<0,3));
  return g;
}
function armoredEnemy(kind,variant) {
  const h=new Hull(),accent=[P.olive,P.tan,P.teal,P.navy][variant];
  if(kind==='boat'){
    shipHull(h,.96,2.3,accent);
    h.plate(oct(0,-.28,.66,.71,.43),.32,.26,P.white);
    h.box(0,.59,-.21,.52,.09,.23,P.blue);
    h.box(0,.65,-.27,.51,.055,.30,P.steel);
    pylonGun(h,0,.33,.46,.55,accent);
    h.cylinder(.14,.77,-.42,.022,.023,.47,P.carbon,0,6);
  }else if(kind==='tank'){
    for(const s of [-1,1]) tread(h,s*.51,0,-.09,.34,1.68,accent);
    h.plate(oct(0,0,1.06,1.42,.48),.09,.24,accent);
    vent(h,0,-.46,.338,.52,.19);
    pylonGun(h,0,.28,.01,.86,accent);
  }else{
    h.plate(oct(0,0,1.63,1.43,.52),-.12,.30,P.carbon);
    h.plate(oct(0,0,1.36,1.23,.48),.13,.19,accent);
    for(const x of [-.53,.53]) for(const z of [-.41,.41])
      h.cylinder(x,.32,z,.068,.078,.042,P.gold,0,6);
    pylonGun(h,0,.28,.04,.75,accent,true);
  }
  return h.finish(kind);
}

const fieldPaint=[P.olive,P.tan,P.teal,P.navy];

function flakBattery(variant) {
  const h=new Hull(),paint=fieldPaint[variant];
  h.plate(oct(0,0,1.56,1.30,.62),-.10,.25,P.carbon);
  for(const s of [-1,1])for(const t of [-1,1]){
    h.beam([s*.48,.04,t*.36],[s*.79,0,t*.73],.13,P.steel);
    h.plate(oct(s*.81,t*.77,.32,.28,.51),-.09,.13,paint);
  }
  h.cylinder(0,.19,0,.51,.63,.24,P.steel,0,12);
  h.plate(oct(0,-.08,.97,.94,.58),.26,.27,paint);
  h.ell(0,.50,-.13,.22,.11,.21,P.steel);
  for(const s of [-1,1]){
    h.plate(oct(s*.41,.04,.32,.69,.36),.37,.19,P.carbon);
    for(let i=0;i<2;i++) {
      const x=s*(.31+i*.17);
      h.cylinder(x,.48,.56,.052,.065,.94,P.silver,Math.PI/2,8);
      h.cylinder(x,.48,.90,.079,.077,.27,P.dark,Math.PI/2,8);
      h.cylinder(x,.48,1.038,.052,.052,.025,P.black,Math.PI/2,8);
      h.box(x,.57,.17,.10,.045,.30,P.tan);
    }
  }
  lamps(h,0,-.42,.55,.42,3,P.hot);
  return h.finish('flak');
}
function missileBattery(variant) {
  const h=new Hull(),paint=fieldPaint[variant];
  for(const s of [-1,1])tread(h,s*.49,-.05,-.10,.32,1.97,P.carbon);
  h.plate(oct(0,-.04,1.13,1.91,.37),.10,.21,paint);
  h.plate(oct(0,-.70,1.12,.47,.42),.30,.24,paint);
  h.box(0,.55,-.67,.66,.036,.16,P.blue,0,'glass');
  for(const x of [-.38,0,.38]) {
    h.cylinder(x,.45,.16,.162,.151,1.36,P.steel,Math.PI/2,10);
    h.cylinder(x,.45,-.28,.177,.177,.095,P.carbon,Math.PI/2,10);
    h.cylinder(x,.45,.61,.173,.173,.09,P.gold,Math.PI/2,10);
    h.cylinder(x,.45,.85,.132,.14,.065,P.black,Math.PI/2,10);
    h.cylinder(x,.45,.92,.026,.097,.14,P.copper,Math.PI/2,8);
  }
  return h.finish('sam');
}
function stealthAircraft(variant) {
  const h=new Hull(),stripe=[P.violet,P.ice,P.copper,P.tan][variant];
  const outline=[[0,1.18],[1.17,.10],[1.27,-.55],[.76,-.34],[.78,-.63],
    [.42,-.49],[.23,-.81],[0,-.67],[-.23,-.81],[-.42,-.49],[-.78,-.63],[-.76,-.34],[-1.27,-.55],[-1.17,.10]];
  h.plate(outline,-.075,.18,P.carbon,.025);
  for(const s of [-1,1]){
    h.tri([s*1.14,.11,.08],[s*.16,.23,.46],[s*.32,.12,-.43],P.navy);
    h.tri([s*1.14,.11,.08],[s*.32,.12,-.43],[s*.16,.23,.46],P.navy);
    h.plate(mirrored([[.79,.32],[.87,.245],[1.15,-.25],[1.12,-.40]],s),.108,.014,stripe,.01);
    h.plate(mirrored([[.15,-.38],[.34,-.46],[.28,-.75],[.18,-.69]],s),.11,.12,P.black);
    h.box(s*.25,.155,-.72,.13,.057,.044,P.violet,0,'light');
  }
  h.plate([[0,.97],[.25,.33],[.22,-.19],[0,-.44],[-.22,-.19],[-.25,.33]],.115,.11,P.dark,.2);
  h.plate([[0,.67],[.13,.28],[0,.08],[-.13,.28]],.225,.07,P.glass,.25,'glass');
  return h.finish('stealth');
}
function radarOutpost(variant) {
  const h=new Hull(),paint=fieldPaint[variant];
  h.plate(oct(0,.03,1.71,1.65,.45),-.10,.19,P.carbon);
  h.plate(oct(0,0,1.42,1.39,.45),.07,.27,paint);
  for(const s of [-1,1]){
    vent(h,s*.49,.04,.35,.20,.64);
    h.cylinder(s*.59,.37,-.48,.065,.088,.079,P.gold,0,7);
    h.beam([s*.39,.34,-.17],[s*.21,.80,-.05],.085,P.silver);
  }
  h.cylinder(0,.51,-.08,.15,.23,.36,P.steel,0,10);
  const root=h.finish('radar');
  const dish=new Hull();
  // The dish's forward axis tilts toward +z so the bowl and ribs read from overhead.
  const point=(angle,r,depth)=>{
    const across=Math.sin(angle)*r;
    return [Math.cos(angle)*r,-.77*across+.638*depth,.638*across+.77*depth];
  };
  const n=14;
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n,b=2*Math.PI*(i+1)/n;
    const center=point(0,0,0),inner=point(a,.38,.045),next=point(b,.38,.045);
    const rim=point(a,.72,.19),rimNext=point(b,.72,.19);
    const tint=i%2?P.snow:P.silver;
    dish.tri(center,next,inner,tint);
    dish.quad(inner,next,rimNext,rim,tint);
    dish.tri(center,inner,next,P.steel);
    dish.quad(inner,rim,rimNext,next,P.steel);
    dish.beam(rim,rimNext,.037,P.cream);
    if(i%2===0)dish.beam(center,rim,.016,P.navy);
    if(i%5===0)dish.beam(rim,point(0,0,.44),.032,P.carbon);
  }
  dish.ell(0,.28,.34,.086,.084,.085,P.hot,'light');
  const antenna=dish.finish('rotor:radar');
  antenna.position.set(0,.88,-.08);root.add(antenna);
  return root;
}
function supplyDepot(variant) {
  const h=new Hull(),paint=fieldPaint[variant];
  h.plate(oct(0,0,2.0,1.71,.32),-.09,.20,P.carbon);
  const crate=(x,z,w,d,height,tint)=>{
    h.plate(oct(x,z,w,d,.19),.10,height,tint);
    const y=.11+height;
    h.box(x,y,z,w*.84,.034,d*.83,P.steel);
    h.box(x,y+.017,z,w*.67,.03,d*.70,tint);
    for(const s of [-1,1])h.box(x+s*w*.24,y+.043,z,w*.078,.045,d*.96,P.tan);
    h.box(x,y+.055,z,w*.15,.018,d*.27,P.cream);
  };
  crate(-.37,-.29,1.02,.76,.45,paint);
  crate(-.33,.47,.99,.52,.33,P.olive);
  for(const z of [-.46,.13,.58]){
    h.cylinder(.58,.34,z,.22,.23,.48,P.red,0,12);
    for(const y of [.23,.46])h.cylinder(.58,y,z,.23,.23,.048,P.carbon,0,12);
    h.cylinder(.58,.59,z,.198,.22,.036,P.copper,0,12);
    h.cylinder(.64,.616,z+.04,.031,.034,.022,P.gold,0,7);
  }
  return h.finish('depot');
}
function fieldGenerator(variant) {
  const h=new Hull(),paint=fieldPaint[variant];
  h.plate(oct(0,0,1.84,1.65,.54),-.12,.25,P.carbon);
  h.plate(oct(0,0,1.62,1.44,.52),.10,.18,paint);
  h.cylinder(0,.28,0,.54,.62,.22,P.steel,0,12);
  h.cylinder(0,.42,0,.41,.49,.21,P.black,0,12);
  h.cylinder(0,.57,0,.30,.34,.31,P.ice,0,12,'light');
  h.cylinder(0,.74,0,.35,.39,.09,P.silver,0,12);
  h.cylinder(0,.80,0,.19,.23,.061,P.ice,0,10,'light');
  for(let i=0;i<6;i++) {
    const a=Math.PI*i/3,x=Math.cos(a),z=Math.sin(a);
    h.beam([x*.46,.31,z*.46],[x*.36,.74,z*.36],.067,P.carbon);
  }
  for(const s of [-1,1]){
    vent(h,s*.64,.03,.30,.20,.74);
    h.box(s*.59,.314,-.49,.18,.036,.08,P.gold);
  }
  return h.finish('generator');
}
function alliedWingman() {
  const h=new Hull();
  h.plate([[0,-.75],[.19,-.25],[.18,.24],[0,.44],[-.18,.24],[-.19,-.25]],-.02,.21,P.copper);
  for(const s of [-1,1]){
    h.plate(mirrored([[.10,-.32],[.60,-.04],[.78,.18],[.70,.30],[.33,.18],[.19,.39],[.11,.27]],s),-.055,.115,P.copper);
    h.plate(mirrored([[.42,-.085],[.49,-.046],[.61,.245],[.52,.213]],s),.064,.014,P.cream);
    pod(h,s*.27,.10,.045,.19,.64,P.red);
    exhaust(h,s*.27,.10,.36,.065);
    gun(h,s*.41,.062,-.14,.69);
    h.box(s*.68,.075,.17,.05,.024,.067,P.ice,0,'light');
  }
  cockpit(h,0,-.16,.19,.103,.18);
  h.plate(oct(0,.20,.19,.19),.19,.043,P.dark);
  h.box(0,.241,.20,.11,.016,.045,P.ice,0,'light');
  return h.finish('wingman');
}

const aircraftKinds=new Set(['scout','interceptor','bomber']);
const groundKinds=new Set(['turret','tank','boat']);
const specialistModels={ flak:flakBattery, sam:missileBattery, stealth:stealthAircraft,
  radar:radarOutpost, depot:supplyDepot, generator:fieldGenerator, wingman:alliedWingman };
export function createEnemy(kind,variant=0) {
  const v=Math.abs(Math.trunc(variant)||0)%4;
  return instance('enemy/'+kind+'/'+v,()=>{
    if(aircraftKinds.has(kind)) return aircraft(kind,v);
    if(kind==='heli') return helicopter(v);
    if(groundKinds.has(kind)) return armoredEnemy(kind,v);
    if(Object.hasOwn(specialistModels,kind)) return specialistModels[kind](v);
    return drone(v);
  });
}

function bridge(h,x,z,y,w,d,accent) {
  h.plate(oct(x,z,w,d,.52),y,.30,P.carbon);
  h.plate(oct(x,z,w*.91,d*.84,.64),y+.25,.28,accent);
  h.plate(oct(x,z,w*.77,d*.68,.64),y+.52,.15,P.blue,.10,'glass');
  h.plate(oct(x,z,w*.76,d*.60,.64),y+.65,.09,P.silver);
  h.box(x+w*.25,y+.95,z-d*.12,.037,.53,.037,P.carbon);
  h.box(x+w*.25,y+1.19,z-d*.12,.084,.06,.084,P.hot,0,'light');
}
function lamps(h,x,z,y,w,number,tint) {
  for(let i=0;i<number;i++){
    h.box(x+(i-(number-1)/2)*w/number,y,z,.063,.035,.09,tint,0,'light');
  }
}
function intake(h,x,z,y,scale) {
  h.cylinder(x,y,z,.26*scale,.33*scale,.14*scale,P.carbon,0,12);
  h.cylinder(x,y+.09*scale,z,.19*scale,.20*scale,.05*scale,P.black,0,12);
  for(let i=0;i<3;i++)h.box(x,y+.13*scale,z,.39*scale,.035*scale,.055*scale,P.steel,i*Math.PI/3);
}
function mount(kind,x,z,y,accent,size=1) {
  const h=new Hull();
  h.plate(oct(0,0,.98,1.15,.45),0,.18,P.carbon);
  if(kind==='laser'){
    h.cylinder(0,.22,0,.46,.53,.26,P.silver,0,14);
    h.cylinder(0,.37,0,.36,.44,.19,accent,0,12);
    h.cylinder(0,.49,0,.25,.29,.17,P.black,0,12);
    h.cylinder(0,.58,0,.192,.21,.09,P.ice,0,12,'light');
    for(const s of [-1,1]){
      h.box(s*.269,.44,.12,.075,.065,.61,P.silver);
      h.box(s*.22,.51,.43,.105,.095,.28,P.ice,0,'light');
    }
  }else if(kind==='missiles'){
    h.plate(oct(0,-.01,.88,.97,.33),.14,.26,accent);
    for (const xx of [-.22,0,.22]) for(const zz of [-.22,.08,.36]) {
      h.cylinder(xx,.41,zz,.089,.10,.043,P.carbon,0,8);
      h.cylinder(xx,.44,zz,.060,.068,.033,P.hot,0,8);
    }
    h.box(0,.44,-.41,.66,.035,.063,P.silver);
  }else if(kind==='engine'){
    pod(h,0,0,.10,.86,1.41,accent);
    h.cylinder(0,.35,-.50,.23,.23,.40,P.carbon,Math.PI/2);
    h.cylinder(0,.35,-.703,.175,.18,.06,P.ice,Math.PI/2,12,'light');
    vent(h,0,.15,.585,.50,.48);
  }else{
    pylonGun(h,0,.17,0,kind==='heavy'?1.1:.80,accent,true);
    h.box(0,.66,-.10,.25,.048,.19,P.gold);
  }
  const part=h.finish('mount:'+kind);
  part.position.set(x,y,z);part.scale.setScalar(size);
  return part;
}
function ventsAt(h,x,z,y) {
  for(let i=-1;i<=1;i++)vent(h,x+i*.25,z,y,.17,.42);
}
function carrier() {
  const h=new Hull();
  shipHull(h,4.12,6.3,P.navy);
  const deck=[[-1.93,-2.87],[1.44,-2.87],[2.12,-2.13],[2.15,1.78],[1.37,2.77],[-1.56,2.77],[-2.08,2.15],[-2.08,-1.87]];
  h.plate(deck,.37,.17,P.steel);
  h.plate(deck.map(([x,z])=>[x*.96,z*.98]),.53,.035,P.navy);
  for(const x of [-1.66,.39])h.box(x,.577,-.17,.045,.018,4.97,P.white);
  for(let z=-2.36;z<2.46;z+=.54)h.box(-.65,.58,z,.046,.016,.28,P.cream);
  for(let x=-1.48;x<.30;x+=.23)h.box(x,.582,1.96,.085,.018,.43,P.cream);
  bridge(h,1.05,-.68,.55,.99,1.68,P.silver);
  intake(h,1.22,.44,.60,.84);
  for(const s of [-1,1]) {
    for(const z of [-1.58,1.55]) {
      h.plate(oct(s*2.10,z,1.02,1.52,.45),.16,.28,P.navy);
      h.box(s*2.40,.45,z,.083,.045,.78,P.gold);
    }
  }
  const g=h.finish('breakwater-carrier');
  for(const s of [-1,1]){
    g.add(mount('gun',s*2.15,1.55,.42,P.navy,.89));
    g.add(mount('missiles',s*2.15,-1.55,.42,P.navy,.85));
  }
  return g;
}
function siegeTrain(){
  const h=new Hull();
  for(let i=-1;i<=1;i++){
    const x=i*2.01,w=i===0?2.18:1.89;
    h.plate(oct(x,0,w,1.97,.46),-.13,.43,P.black);
    h.plate(oct(x,0,w-.09,1.72,.37),.19,.49,i===0?P.red:P.navy);
    h.plate(oct(x,-.05,w-.23,1.43,.42),.67,.13,P.steel);
    for(const z of [-.89,.89]) {
      h.beam([x-w*.38,.25,z],[x+w*.38,.25,z],.10,P.silver);
      for(const dx of [-.56,.0,.56])
        h.cylinder(x+dx,.035,z,.22,.22,.20,P.steel,Math.PI/2,10);
    }
  }
  for(const x of [-1.01,1.01]) { h.box(x,.18,0,.40,.21,.66,P.silver); }
  bridge(h,0,-.11,.77,1.17,.74,P.red);
  for(const x of [-.72,.72]) vent(h,x,-.09,.81,.27,.69);
  for(const s of [-1,1]) h.box(s*2.63,.80,-.16,.10,.024,1.10,P.gold);
  lamps(h,0,.82,.67,1.38,5,P.hot);
  const g=h.finish('iron-gorge-train');
  for(const s of [-1,1])g.add(mount('heavy',s*1.87,.06,.79,P.red,1.14));
  return g;
}
function twinRotorBoss() {
  const h=new Hull();
  pod(h,0,.08,0,1.37,3.68,P.olive);
  cockpit(h,0,1.01,.65,.48,.66);
  h.plate([[0,-2.18],[.32,-1.36],[.41,-.55],[-.41,-.55],[-.32,-1.36]],.13,.32,P.tan);
  h.plate(oct(0,-1.67,2.13,.38,.62),.32,.15,P.olive);
  for(const s of [-1,1]){
    h.plate(mirrored([[.36,-.52],[1.74,-.64],[1.92,-.23],[1.80,.14],[.45,.34]],s),.23,.24,P.olive);
    pod(h,s*1.77,-.23,.24,.72,1.42,P.tan);
    h.cylinder(s*1.77,.73,-.20,.095,.16,.38,P.carbon);
    vent(h,s*1.77,-.54,.64,.46,.38);
    h.beam([s*.34,.22,.36],[s*.76,-.18,.61],.10,P.steel);
    h.beam([s*.34,.22,-.56],[s*.76,-.18,-.77],.10,P.steel);
    h.box(s*.76,-.15,-.18,.12,.12,1.82,P.carbon);
  }
  const g=h.finish('canopy-twin-rotor');
  for(const s of [-1,1]){
    g.add(rotor(1.57,s*1.77,.95,-.20,s<0,4));
    g.add(mount('missiles',s*1.00,.24,.37,P.olive,.70));
  }
  return g;
}
function crawler() {
  const h=new Hull();
  h.plate(oct(0,0,4.65,3.78,.58),-.09,.57,P.carbon);
  h.plate(oct(0,.06,4.27,3.43,.46),.34,.47,P.tan);
  h.plate(oct(0,0,2.61,2.87,.59),.73,.34,P.olive);
  for(const s of [-1,1]){
    tread(h,s*2.25,-.07,-.18,1.15,4.77,P.tan);
    h.plate(oct(s*2.24,.01,.76,1.26,.52),.22,.28,P.olive);
    for(const z of [-1.42,1.38]) h.box(s*2.46,.40,z,.14,.07,.67,P.gold);
  }
  pylonGun(h,0,1.01,.04,1.16,P.tan,true);
  ventsAt(h,0,-1.11,1.093);
  const g=h.finish('salt-flats-crawler');
  for(const s of [-1,1]){
    g.add(mount('heavy',s*1.46,.82,.76,P.olive,.88));
    g.add(mount('missiles',s*1.49,-.74,.76,P.tan,.86));
  }
  return g;
}
function floodgate() {
  const h=new Hull();
  h.plate(oct(0,0,5.93,1.91,.56),-.16,.49,P.carbon);
  h.plate(oct(0,0,5.59,1.57,.52),.28,.23,P.navy);
  for(const s of [-1,1]) {
    h.plate(oct(s*2.15,0,1.61,2.89,.45),.07,.65,P.steel);
    h.plate(oct(s*2.15,0,1.31,2.47,.48),.69,.21,P.navy);
    h.box(s*2.71,.92,0,.075,.043,1.84,P.gold);
    for(const z of [-.44,0,.44]) {
      h.beam([s*.54,.55,z],[s*1.59,.55,z-.17],.13,P.silver);
    }
    intake(h,s*2.14,-.90,.93,.76);
  }
  h.cylinder(0,.56,0,.75,.87,.48,P.silver,0,8);
  h.cylinder(0,.84,0,.56,.65,.29,P.navy,0,8);
  h.ell(0,.98,0,.39,.17,.39,P.ice,'glass');
  const g=h.finish('floodgate-array');
  for(const s of [-1,1])g.add(mount('laser',s*2.15,.18,.90,P.navy,1.12));
  return g;
}
function blizzardGunship() {
  const h=new Hull();
  pod(h,0,.18,.03,1.35,4.12,P.snow);
  cockpit(h,0,1.02,.68,.43,.70);
  for(const s of [-1,1]) {
    h.plate(mirrored([[.36,.86],[1.01,.53],[2.66,-.23],[3.05,-.97],[2.60,-.86],[1.01,-.41],[.43,-.78]],s),.03,.26,P.snow);
    h.plate(mirrored([[1.62,.29],[1.90,.19],[2.22,-.64],[1.93,-.57]],s),.30,.025,P.navy);
    h.plate(mirrored([[2.33,-.03],[2.45,-.11],[2.72,-.79],[2.58,-.75]],s),.30,.025,P.copper);
    h.plate(mirrored([[.28,-1.16],[1.39,-1.44],[1.64,-1.94],[.31,-1.62]],s),.23,.15,P.navy);
    h.ell(s*.84,.32,-.24,.30,.29,.90,P.navy);
    h.cylinder(s*.84,.33,-1.04,.21,.25,.34,P.dark,Math.PI/2);
    h.cylinder(s*.84,.33,-1.22,.15,.16,.04,P.ice,Math.PI/2,10,'light');
    tailFin(h,s*.54,.35,-1.37,.57,.86,P.snow);
  }
  vent(h,0,-.58,.80,.52,.54);
  const g=h.finish('whiteout-gunship');
  for(const s of [-1,1])g.add(mount('gun',s*1.52,.00,.22,P.snow,.82));
  return g;
}
function submarine() {
  const h=new Hull();
  h.ell(0,.1,0,1.48,.67,2.97,P.dark);
  h.plate(oct(0,-.02,2.58,4.40,.60),.43,.19,P.navy);
  for(const s of [-1,1]){
    h.plate(mirrored([[.78,.97],[2.47,.73],[2.75,.21],[1.22,.25]],s),.03,.22,P.navy);
    h.plate(mirrored([[.80,-1.34],[2.42,-1.78],[2.55,-2.13],[.74,-1.73]],s),.05,.22,P.navy);
    h.ell(s*1.85,.13,-.03,.41,.35,1.77,P.steel);
    pod(h,s*1.85,.04,.30,.66,2.29,P.navy);
    intake(h,s*1.85,-.71,.65,.76);
    h.box(s*.90,.63,-.07,.095,.032,2.63,P.gold);
  }
  bridge(h,0,-.50,.62,.91,1.46,P.navy);
  h.cylinder(-.16,1.46,-.55,.033,.034,.65,P.silver,0,8);
  h.box(-.12,1.78,-.55,.15,.07,.067,P.carbon);
  for(let i=0;i<3;i++)h.box(0,.645,.52+i*.28,1.01,.049,.18,P.steel);
  const g=h.finish('blackwater-submarine');
  for(const s of [-1,1]){
    g.add(mount('missiles',s*1.82,.45,.62,P.navy,.82));
    g.add(mount('laser',s*1.02,-1.25,.50,P.navy,.59));
  }
  return g;
}
function foundryWalker(){
  const h=new Hull();
  for(const s of [-1,1]){
    for(const row of [-1,0,1]){
      const z=row*.99,x=2.15-Math.abs(row)*.16;
      h.cylinder(s*1.13,.48,z,.25,.26,.31,P.silver);
      h.beam([s*1.12,.55,z],[s*x,.45,z+row*.26],.33,P.red,.29);
      h.cylinder(s*x,.46,z+row*.26,.23,.26,.30,P.carbon);
      h.beam([s*x,.47,z+row*.26],[s*(x+.53),-.03,z+row*.46+.21],.21,P.steel);
      h.plate(oct(s*(x+.53),z+row*.46+.29,.60,.76,.53),-.14,.18,P.dark);
      h.box(s*(x+.53),.046,z+row*.46+.26,.11,.025,.41,P.gold);
    }
  }
  h.plate(oct(0,0,2.95,3.15,.55),.06,.44,P.black);
  h.plate(oct(0,0,2.49,2.88,.54),.42,.45,P.red);
  h.cylinder(0,.90,-.28,.78,.89,.32,P.carbon,0,12);
  h.cylinder(0,1.09,-.28,.58,.65,.20,P.silver,0,12);
  h.cylinder(0,1.20,-.28,.45,.48,.09,P.hot,0,12,'light');
  for(const x of [-.31,-.10,.10,.31])h.box(x,1.26,-.28,.086,.040,Math.abs(x)>.2?.58:.77,P.carbon);
  lamps(h,0,1.15,.91,1.21,5,P.hot);
  const g=h.finish('ember-walker');
  for(const s of [-1,1])g.add(mount('heavy',s*1.05,.64,.85,P.red,.87));
  return g;
}
function commandCruiser() {
  const h=new Hull();
  pod(h,0,.11,0,1.49,4.65,P.navy);
  for(const s of [-1,1]){
    h.plate(mirrored([[.40,1.49],[1.24,1.08],[2.45,.15],[3.24,-.91],[3.02,-1.23],[1.51,-.72],[.67,-1.13]],s),0,.34,P.navy);
    h.plate(mirrored([[.76,1.07],[1.13,.93],[2.69,-.81],[1.70,-.52]],s),.355,.07,P.steel);
    h.plate(mirrored([[1.34,.62],[1.48,.51],[2.46,-.64],[2.24,-.55]],s),.43,.025,P.cream);
    h.plate(mirrored([[.46,-.96],[1.41,-1.20],[1.93,-1.90],[1.00,-1.63],[.48,-1.78]],s),.27,.15,P.steel);
    pod(h,s*.85,-.28,.30,.54,2.47,P.carbon);
    vent(h,s*.85,-.67,.60,.36,.52);
    h.cylinder(s*.85,.46,-1.49,.16,.20,.26,P.dark,Math.PI/2,10);
    h.cylinder(s*.85,.46,-1.64,.13,.14,.05,P.violet,Math.PI/2,10,'light');
    tailFin(h,s*.49,.42,-1.57,.44,.79,P.navy);
  }
  cockpit(h,0,1.02,.76,.46,.69);
  bridge(h,0,-.34,.77,.91,1.07,P.navy);
  const g=h.finish('storm-command-cruiser');
  for(const s of [-1,1]){
    g.add(mount('missiles',s*1.48,.12,.42,P.navy,.80));
    g.add(mount('engine',s*2.38,-.64,.29,P.steel,.70));
  }
  return g;
}
function flagship() {
  const h=new Hull();
  h.plate([[0,2.96],[1.22,1.91],[1.53,-.41],[1.20,-2.04],[0,-2.51],[-1.20,-2.04],[-1.53,-.41],[-1.22,1.91]],-.08,.62,P.carbon);
  h.plate([[0,2.75],[1.05,1.74],[1.32,-.36],[.99,-1.94],[0,-2.27],[-.99,-1.94],[-1.32,-.36],[-1.05,1.74]],.49,.31,P.red);
  for(const s of [-1,1]){
    h.plate(mirrored([[.84,.93],[2.13,1.39],[2.93,.87],[2.66,-1.60],[1.65,-2.10],[.99,-1.39]],s),-.01,.50,P.navy);
    h.plate(mirrored([[1.42,.81],[2.16,1.10],[2.66,.73],[2.45,-1.37],[1.78,-1.78],[1.45,-1.14]],s),.45,.28,P.steel);
    h.plate(mirrored([[2.58,.64],[2.72,.57],[2.51,-1.31],[2.36,-1.49]],s),.74,.022,P.gold);
    pod(h,s*2.72,-.40,.16,.49,2.66,P.red);
    h.cylinder(s*2.72,.34,-1.70,.14,.17,.29,P.dark,Math.PI/2);
    h.cylinder(s*2.72,.34,-1.86,.115,.13,.048,P.hot,Math.PI/2,10,'light');
    for(const z of [-1.05,-.48,.08])h.box(s*1.24,.79,z,.34,.061,.090,P.cream,-s*.35);
  }
  bridge(h,0,-.34,.81,1.21,1.36,P.red);
  h.cylinder(0,.84,1.08,.57,.68,.24,P.black,0,12);
  h.cylinder(0,1.02,1.08,.41,.45,.17,P.silver,0,12);
  h.ell(0,1.12,1.08,.32,.14,.32,P.hot,'glass');
  vent(h,0,-1.52,.82,.80,.53);
  const g=h.finish('citadel-flagship');
  for(const s of [-1,1]){
    g.add(mount('heavy',s*1.93,.52,.70,P.red,.92));
    g.add(mount('laser',s*1.98,-.86,.70,P.navy,.94));
  }
  return g;
}
function ring(h,x,y,z,radius,tube,tint,surface='metal',stretch=1) {
  const key='torus/'+radius+'/'+tube;
  const geometry=primitive(key,()=>new THREE.TorusGeometry(radius,tube,6,36));
  h.geo(geometry,tint,[x,y,z],[1,stretch,1],[Math.PI/2,0,0],surface);
}
function prismBarge() {
  const h=new Hull();
  for(const s of [-1,1]){
    const pontoon=mirrored([[1.46,2.29],[2.12,2.67],[2.66,1.30],[2.77,-1.34],[2.38,-2.16],[1.68,-1.80]],s);
    h.plate(pontoon,-.09,.51,P.navy);
    h.plate(pontoon,.38,.20,P.silver,.14);
    for(const z of [-1.12,-.42,.34,1.03])
      h.beam([s*.47,.39,z-.18],[s*1.78,.40,z+.15],.22,P.teal);
    h.box(s*2.36,.59,-.19,.08,.037,.81,P.ice,0,'light');
  }
  h.plate([[0,2.02],[1.06,1.00],[.91,-1.42],[0,-2.10],[-.91,-1.42],[-1.06,1.00]],.31,.29,P.dark);
  h.plate([[0,1.77],[.84,.85],[.71,-1.26],[0,-1.81],[-.71,-1.26],[-.84,.85]],.57,.14,P.teal);
  h.cylinder(0,.75,-.10,.71,.83,.30,P.silver,0,6);
  h.cylinder(0,.94,-.10,.52,.67,.22,P.dark,0,6);
  const gem=primitive('optical-prism',()=>new THREE.OctahedronGeometry(1,0));
  h.geo(gem,P.ice,[0,1.31,-.10],[.55,.67,.55],[0,Math.PI/4,.14],'glass');
  for(let i=0;i<6;i++) {
    const a=i*Math.PI/3;
    h.box(.65*Math.cos(a),.97,-.10+.65*Math.sin(a),.068,.060,.16,P.ice,-a, 'light');
  }
  intake(h,0,-1.15,.74,.91);
  const g=h.finish('prism-barge');
  for(const s of [-1,1]){
    g.add(mount('laser',s*2.16,1.03,.55,P.teal,.98));
    g.add(mount('missiles',s*2.21,-.98,.55,P.navy,.80));
  }
  return g;
}
function kilnBreaker() {
  const h=new Hull();
  h.plate(oct(0,-.17,4.16,3.83,.40),.01,.50,P.carbon);
  for(const s of [-1,1]){
    tread(h,s*1.81,-.22,-.11,.96,4.00,P.red);
    h.plate(oct(s*1.80,-.31,.77,2.57,.38),.26,.24,P.carbon);
    h.beam([s*1.67,.43,.37],[s*2.32,.42,1.67],.27,P.tan);
    h.beam([s*1.20,.57,.60],[s*1.76,.62,1.70],.13,P.silver);
    h.cylinder(s*1.13,.91,-1.20,.24,.31,.89,P.black,0,8);
    h.cylinder(s*1.13,1.36,-1.20,.26,.25,.13,P.silver,0,8);
    h.cylinder(s*1.13,1.44,-1.20,.16,.17,.041,P.hot,0,8,'light');
  }
  const scoop=[[-2.90,1.50],[-1.63,1.62],[0,1.84],[1.63,1.62],[2.90,1.50],[2.72,2.19],[0,2.54],[-2.72,2.19]];
  h.plate(scoop,.14,.53,P.tan,.028);
  for(let i=-3;i<=3;i++){
    const x=i*.76,z=2.44-Math.abs(x)*.13;
    h.plate(polygonAt([[-.17,-.30],[.17,-.30],[.09,.19],[-.10,.19]],x,z),.16,.22,P.silver);
  }
  h.plate(oct(0,-.27,2.40,2.68,.56),.48,.39,P.red);
  h.cylinder(0,.90,-.34,.83,.94,.33,P.dark,0,8);
  h.cylinder(0,1.09,-.34,.68,.77,.15,P.tan,0,8);
  h.cylinder(0,1.18,-.34,.53,.58,.07,P.hot,0,8,'light');
  for(let i=-2;i<=2;i++)
    h.box(i*.20,1.24,-.34,.086,.07,1.00-Math.abs(i)*.15,P.carbon,.06);
  lamps(h,0,1.08,.88,.97,4,P.hot);
  const g=h.finish('kiln-breaker');
  for(const s of [-1,1])g.add(mount('heavy',s*1.58,-.11,.48,P.red,1.04));
  return g;
}
function borealisArray() {
  const h=new Hull();
  h.plate(oct(0,-.10,3.02,2.65,.70),.04,.43,P.navy);
  for(const s of [-1,1]){
    h.plate(mirrored([[.60,.36],[1.04,1.22],[2.35,1.83],[2.72,1.13],[1.84,-.03],[2.43,-1.52],[1.78,-1.80],[.61,-.59]],s),.11,.26,P.snow);
    for(const z of [-1.37,1.12]){
      const x=s*(z<0?2.16:2.46);
      h.cylinder(x,.28,z,.52,.67,.51,P.navy,0,8);
      h.cylinder(x,.56,z,.39,.49,.17,P.silver,0,8);
      h.cylinder(x,.66,z,.25,.28,.18,P.ice,0,8,'light');
    }
    h.cylinder(s*1.99,.64,-1.28,.099,.18,.98,P.silver,0,8);
    for(let i=0;i<3;i++){
      h.cylinder(s*1.99,.76+i*.17,-1.28,.26-i*.052,.22-i*.044,.053,i%2?P.ice:P.snow,0,8,i%2?'light':'metal');
    }
    const spar=[[s*1.11,.61,-.37],[s*1.27,1.15,-.33],[s*1.13,1.68,-.12],[s*.76,1.96,.14]];
    for(let i=0;i<spar.length-1;i++)h.beam(spar[i],spar[i+1],.13,P.silver);
    h.ell(s*.76,1.96,.14,.11,.11,.11,P.ice,'light');
  }
  h.cylinder(0,.49,0,.81,.94,.36,P.silver,0,12);
  h.cylinder(0,.71,0,.55,.72,.24,P.black,0,12);
  h.cylinder(0,.99,0,.32,.35,.47,P.ice,0,12,'light');
  for(let i=0;i<4;i++)ring(h,0,.82+i*.16,0,.43+i*.028,.052,i%2?P.snow:P.teal);
  const g=h.finish('borealis-array');
  for(const s of [-1,1])g.add(mount('laser',s*2.36,1.15,.68,P.snow,.99));
  return g;
}
function tempestArk() {
  const h=new Hull();
  h.ell(0,.22,-.16,.94,.63,2.55,P.navy);
  h.plate([[0,2.49],[.68,1.68],[.80,-.38],[.55,-1.86],[0,-2.45],[-.55,-1.86],[-.80,-.38],[-.68,1.68]],.54,.21,P.silver);
  cockpit(h,0,1.31,.72,.36,.57);
  for(const s of [-1,1]){
    h.plate(mirrored([[.41,.84],[1.56,1.18],[2.31,.61],[2.46,-1.21],[1.77,-1.70],[.51,-1.03]],s),.10,.30,P.navy);
    h.plate(mirrored([[.59,-1.12],[1.16,-1.34],[1.49,-2.26],[.74,-1.93],[.40,-1.66]],s),.25,.21,P.silver);
    h.ell(s*2.17,.35,-.18,.69,.32,1.64,P.navy);
    h.plate(oct(s*2.17,-.18,1.29,2.88,.75),.36,.15,P.steel);
    for(const z of [-.85,.50]){
      h.cylinder(s*2.17,.52,z,.51,.55,.11,P.carbon,0,18);
      ring(h,s*2.17,.625,z,.48,.073,P.silver);
      h.cylinder(s*2.17,.60,z,.15,.19,.09,P.gold,0,8);
    }
    h.box(s*2.72,.56,-.18,.069,.056,1.10,P.ice,0,'light');
  }
  bridge(h,0,-.39,.72,.96,1.21,P.navy);
  vent(h,0,-1.57,.76,.62,.47);
  const g=h.finish('tempest-ark');
  for(const s of [-1,1]){
    for(const z of [-.85,.50])g.add(rotor(.42,s*2.17,.63,z,s<0,5));
    g.add(mount('heavy',s*1.14,.66,.42,P.navy,.82));
    g.add(mount('missiles',s*1.21,-.79,.42,P.steel,.76));
  }
  return g;
}
function eclipseRegent() {
  const h=new Hull();
  const shell=0x392d45,gilt=0xcaa565;
  // Segmented crescents leave the circular core visibly suspended between them.
  for(const s of [-1,1]){
    const crescent=mirrored([[.94,1.73],[1.89,1.21],[2.37,.09],[2.24,-1.10],[1.41,-2.19],[.71,-2.68],
      [1.50,-2.55],[2.61,-1.74],[3.17,-.48],[3.03,.87],[2.28,1.94],[1.29,2.37]],s);
    h.plate(crescent,-.01,.46,shell,.030);
    h.plate(mirrored([[1.23,1.77],[2.20,1.17],[2.66,.08],[2.47,-1.26],[2.12,-1.90],
      [2.67,-1.39],[2.96,-.40],[2.86,.76],[2.12,1.73],[1.35,2.09]],s),.45,.056,gilt,.015);
    for(const z of [-.88,.87]){
      h.beam([s*.83,.36,z*.52],[s*2.38,.42,z],.18,P.carbon);
      h.beam([s*.91,.49,z*.56],[s*2.34,.54,z],.069,P.violet);
    }
    h.plate(mirrored([[.22,1.00],[.74,1.04],[1.03,1.47],[.53,2.39],[.37,2.16]],s),.18,.36,shell);
  }
  h.cylinder(0,.40,0,.88,1.13,.43,P.dark,0,16);
  ring(h,0,.64,0,.89,.14,gilt);
  ring(h,0,.72,0,.70,.061,P.violet,'light');
  h.ell(0,.70,0,.61,.31,.61,shell,'glass');
  h.plate([[0,-.43],[.075,-.15],[.046,.28],[0,.43],[-.046,.28],[-.075,-.15]],1.008,.021,P.hot,.01,'light');
  const g=h.finish('eclipse-regent');
  for(const s of [-1,1]){
    g.add(mount('laser',s*2.42,1.11,.48,shell,.89));
    g.add(mount('heavy',s*2.58,-.79,.48,shell,.89));
  }
  return g;
}
const bossBuilders=[carrier,siegeTrain,twinRotorBoss,crawler,floodgate,blizzardGunship,
  submarine,foundryWalker,commandCruiser,flagship,prismBarge,kilnBreaker,borealisArray,
  tempestArk,eclipseRegent];
export function createBoss(index) {
  const id = Math.max(0,Math.min(bossBuilders.length-1,Math.trunc(index)||0));
  return instance('boss/'+id,bossBuilders[id]);
}

function rescuePilot(water) {
  const h=new Hull(),suit=0xe66727,gloves=0x26373e,flightPants=0x354956;
  if(water){
    h.plate(oct(0,.02,1.14,1.37,.76),-.055,.115,P.carbon);
    ring(h,0,.078,.02,.51,.115,P.gold,'metal',1.25);
    for(const x of [-.53,.53])for(const z of [-.24,.25]){
      h.box(x,.188,z,.14,.042,.113,P.carbon);
    }
    h.cylinder(.43,.198,-.46,.096,.135,.18,P.carbon,0,8);
    h.cylinder(.43,.316,-.46,.070,.078,.104,P.hot,0,8,'light');
    h.cylinder(.43,.381,-.46,.078,.084,.030,P.silver,0,8);
  }
  const lift=water?.10:0;
  // Bent knees and an offset helmet keep the limbs visible from above.
  h.beam([-.093,.22+lift,.12],[-.182,.13+lift,.28],.127,flightPants);
  h.beam([-.182,.13+lift,.28],[-.192,.085+lift,.40],.115,flightPants);
  h.beam([.097,.23+lift,.11],[.155,.17+lift,.33],.13,flightPants);
  h.beam([.155,.17+lift,.33],[.234,.075+lift,.45],.115,flightPants);
  for(const [x,z,r] of [[-.20,.421,-.18],[.24,.475,.25]]){
    h.box(x,.060+lift,z,.139,.11,.20,P.black,r);
    h.box(x,.105+lift,z+.035,.126,.041,.067,P.steel,r);
  }
  h.ell(0,.335+lift,.006,.173,.215,.240,suit);
  h.ell(0,.40+lift,-.006,.155,.143,.173,P.gold);
  h.box(0,.49+lift,.052,.194,.047,.068,P.cream);
  h.box(0,.348+lift,.177,.241,.059,.054,P.carbon);
  for(const s of [-1,1])h.beam([s*.102,.506+lift,-.08],[s*.074,.485+lift,.11],.026,P.cream);
  h.ell(-.003,.53+lift,-.211,.148,.143,.151,P.white);
  h.ell(-.003,.609+lift,-.281,.128,.065,.093,P.blue,'glass');
  h.box(-.003,.667+lift,-.196,.039,.023,.131,P.copper);
  h.beam([-.126,.39+lift,-.102],[-.237,.282+lift,.030],.104,suit);
  h.beam([-.237,.282+lift,.030],[-.271,.237+lift,.158],.089,suit);
  h.ell(-.281,.239+lift,.180,.063,.071,.061,gloves);
  const pilot=h.finish(water?'ditched-pilot':'downed-pilot');
  const arm=new Hull();
  arm.beam([0,0,0],[.151,.075,-.120],.108,suit);
  arm.ell(.149,.079,-.121,.064,.071,.061,suit);
  arm.beam([.149,.081,-.125],[.206,.21,-.219],.089,suit);
  arm.ell(.217,.241,-.242,.064,.080,.063,gloves);
  arm.box(.216,.289,-.240,.090,.037,.060,P.cream);
  const waving=arm.finish('rescue-wave');
  waving.position.set(.13,.41+lift,-.105);
  pilot.add(waving);
  return pilot;
}
export function createRescuePilot(water=false) {
  const model=instance('rescue/'+Boolean(water),()=>rescuePilot(Boolean(water)));
  Object.defineProperty(model.userData,'wavingArm',{value:model.getObjectByName('rescue-wave')});
  return model;
}

export function animateModel(group,time,delta) {
  const arm=group.userData.wavingArm;
  if(arm){
    arm.rotation.z=.17*Math.sin(time*6.8);
    arm.rotation.y=.27*Math.sin(time*6.8+.65);
  }
  const rotors=group.userData.rotors;
  if(!rotors?.length)return;
  for(const rotor of rotors) {
    const speed=rotor.name==='rotor:radar'?1.45:rotor.name==='rotor:-'?-27:27;
    rotor.rotation.y = time*speed;
  }
}
export function setBossDamage(group,fraction) {
  const parts=group.userData.parts;
  if(!parts?.length)return;
  const damage=THREE.MathUtils.clamp(Number(fraction)||0,0,1);
  for(let i=0;i<parts.length;i++){
    // Independent direct hits may already have disabled a mount.
    if(damage >= (i+1)/(parts.length+1))parts[i].visible=false;
  }
}
