import * as THREE from '../vendor/three.module.js';
import {createFighter,createEnemy,createBoss,createRescuePilot,animateModel} from './models.js';
import {createTerrain} from './terrain.js';
import {grounded} from './flight.js';
const TAU=Math.PI*2;
function discTexture(shadow=false){
  const c=document.createElement('canvas');c.width=c.height=64;const ctx=c.getContext('2d');
  const g=ctx.createRadialGradient(32,32,0,32,32,32);
  for(const [pos,alpha] of (shadow?[[0,.48],[.42,.32],[.78,.10],[1,0]]:[[0,1],[.13,.95],[.28,.48],[.55,.13],[1,0]]))g.addColorStop(pos,'rgba(255,255,255,'+alpha+')');
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);
}
function starGeometry(){
  const s=new THREE.Shape();for(let i=0;i<10;i++){let a=i*Math.PI/5+Math.PI/2,r=i%2?.45:1;
    const x=Math.cos(a)*r,y=Math.sin(a)*r;i?s.lineTo(x,y):s.moveTo(x,y)}
  s.closePath();const geo=new THREE.ExtrudeGeometry(s,{depth:.18,bevelEnabled:true,bevelSegments:1,bevelSize:.095,bevelThickness:.10});
  geo.rotateX(-Math.PI/2);return geo;
}
function light(scene){
  scene.add(new THREE.HemisphereLight(0xd9eeff,0x6b6249,1.63));
  const sun=new THREE.DirectionalLight(0xffe0ad,2.22);sun.position.set(-9,16,-7);scene.add(sun);
  const fill=new THREE.DirectionalLight(0x8bd6ee,.72);fill.position.set(9,5,6);scene.add(fill);return {sun,fill};
}
class Batch {
  constructor(scene,geo,mat,count){
    this.mesh=new THREE.InstancedMesh(geo,mat,count);this.mesh.count=0;this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.size=count;this.n=0;this.temp=new THREE.Object3D();this.tint=new THREE.Color();scene.add(this.mesh);
  }
  put(x,y,z,sx,sy,sz,color,ay=0){
    if(this.n>=this.size)return;const o=this.temp;o.position.set(x,y,z);o.rotation.set(0,ay,0);o.scale.set(sx,sy,sz);o.updateMatrix();
    this.mesh.setMatrixAt(this.n,o.matrix);this.mesh.setColorAt(this.n,this.tint.set(color));this.n++;
  }
  finish(){const m=this.mesh;m.count=this.n;m.visible=!!this.n;m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;this.n=0}
}
export class Graphics {
  constructor(canvas){
    this.canvas=canvas;this.r=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
    this.r.outputColorSpace=THREE.SRGBColorSpace;this.r.toneMapping=THREE.ACESFilmicToneMapping;this.r.toneMappingExposure=1.04;
    this.scene=new THREE.Scene();this.lights=light(this.scene);this.cam=new THREE.OrthographicCamera(-8,8,12,-12,.1,130);
    this.cam.position.set(0,31,6.1);this.cam.lookAt(0,0,0);this.cam.updateMatrixWorld();
    this.hangar=new THREE.Scene();this.hangar.background=new THREE.Color(0x142d32);this.hangar.fog=new THREE.FogExp2(0x142d32,.07);light(this.hangar);
    this.hCam=new THREE.PerspectiveCamera(33,1,.1,60);this.hCam.position.set(3.7,3.75,4.65);this.hCam.lookAt(0,0,0);
    const platform=new THREE.Mesh(new THREE.CylinderGeometry(2.4,2.45,.14,64),new THREE.MeshStandardMaterial({color:0x233c40,metalness:.47,roughness:.63}));
    platform.position.y=-.36;this.hangar.add(platform);
    for(const radius of [1.9,2.21]){const ring=new THREE.Mesh(new THREE.TorusGeometry(radius,.008,4,96),new THREE.MeshBasicMaterial({color:0x75a7a0}));
      ring.rotation.x=Math.PI/2;ring.position.y=-.28;this.hangar.add(ring)}
    const grid=new THREE.GridHelper(34,40,0x537578,0x2e4c50);grid.position.y=-.49;this.hangar.add(grid);
    this.alive=new Map();this.pool=new Map();this.fighters=new Map();this.particles=[];this.quality=Math.min(devicePixelRatio||1,1.65);
    this.tex=discTexture();const plane=new THREE.PlaneGeometry(2,2);plane.rotateX(-Math.PI/2);
    const basic=new THREE.MeshBasicMaterial({color:0xffffff,toneMapped:false});
    this.b={smoke:new Batch(this.scene,plane,new THREE.MeshBasicMaterial({map:this.tex,transparent:true,opacity:.83,depthWrite:false,toneMapped:false}),110),ball:new Batch(this.scene,new THREE.SphereGeometry(1,8,5),basic,800),
      glow:new Batch(this.scene,plane,new THREE.MeshBasicMaterial({map:this.tex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false}),1150),
      shadow:new Batch(this.scene,plane,new THREE.MeshBasicMaterial({map:discTexture(true),transparent:true,depthWrite:false}),80),
      star:new Batch(this.scene,starGeometry(),new THREE.MeshStandardMaterial({color:0xffffff,emissive:0xe88c0a,emissiveIntensity:.54,metalness:.52,roughness:.31}),145),
      solid:new Batch(this.scene,new THREE.BoxGeometry(1,1,1),basic,450)};
    this.b.glow.mesh.renderOrder=4;this.b.shadow.mesh.renderOrder=1;
    this.forceSize=true;this.active='';this.fxTime=0;this.slow=0;this.shake=0;
  }
  size(){
    const w=Math.max(1,this.canvas.clientWidth),h=Math.max(1,this.canvas.clientHeight);
    if(w===this.w&&h===this.h&&!this.forceSize)return;
    this.forceSize=false;this.w=w;this.h=h;this.r.setPixelRatio(this.quality);this.r.setSize(w,h,false);
    const a=w/h,halfH=Math.max(10.85,6.95/a);this.halfH=halfH;this.halfW=halfH*a;
    this.cam.left=-this.halfW;this.cam.right=this.halfW;this.cam.top=halfH;this.cam.bottom=-halfH;this.cam.updateProjectionMatrix();
    this.hCam.aspect=a;this.hCam.updateProjectionMatrix();
  }
  fighterFor(levels){
    const key=JSON.stringify(levels);if(!this.fighters.has(key))this.fighters.set(key,createFighter(levels));return this.fighters.get(key);
  }
  showHangar(levels){
    this.active='hangar';if(this.displayShip)this.hangar.remove(this.displayShip);
    this.displayShip=this.fighterFor(levels);this.hangar.add(this.displayShip);this.displayShip.visible=true;
    this.displayShip.position.set(0,.08,0);this.displayShip.rotation.set(0,2.25,0);this.displayShip.scale.setScalar(1.48);this.forceSize=true;
  }
  drawHangar(t){
    this.size();if(this.displayShip){this.displayShip.rotation.y=2.5+Math.sin(t*.32)*.52;
      this.displayShip.position.y=.08+Math.sin(t*1.3)*.035;animateModel(this.displayShip,t,.016)}
    this.r.render(this.hangar,this.hCam);
  }
  start(game){
    this.clearModels();this.active='game';this.ship=this.fighterFor(game.levels);
    this.scene.add(this.ship);this.ship.scale.setScalar(1);this.ship.visible=true;this.ship.rotation.set(0,0,0);
    this.sector(game.index);game.surfaceAt=(x,z)=>this.environment.heightAt(x,z,game.distance);
    this.particles=[];this.shake=0;this.forceSize=true;
  }
  sector(i){this.environment?.dispose();this.environment=createTerrain(this.scene,i,911+i*133);this.index=i;const night=[5,6,8,12,13,14].includes(i);this.lights.sun.color.setHex(night?0xa9c9ee:0xffe0ad);this.lights.sun.intensity=night?1.64:2.22;}
  recycle(key,slot){this.scene.remove(slot.model);slot.model.visible=false;
    if(!this.pool.has(slot.type))this.pool.set(slot.type,[]);this.pool.get(slot.type).push(slot.model);this.alive.delete(key);}
  clearModels(){for(const [key,slot] of this.alive)this.recycle(key,slot);if(this.ship)this.scene.remove(this.ship);}
  model(key,type,build){
    let entry=this.alive.get(key);if(!entry){const group=this.pool.get(type)?.pop()||build();
      group.visible=true;group.rotation.set(0,0,0);this.scene.add(group);entry={type,model:group};this.alive.set(key,entry);}
    return entry.model;
  }
  sync(g,t,dt){
    const active=new Set(g.enemies.filter(e=>!e.dead));if(g.boss&&!g.boss.dead)active.add(g.boss);
    for(const o of g.pickups)if(o.kind==='pilot')active.add(o);
    if(g.levels.drone)active.add(g.escort);
    for(const [key,value] of this.alive)if(!active.has(key))this.recycle(key,value);
    const p=g.p;this.ship.position.set(p.x,1.75,p.z);this.ship.rotation.z=-p.bank;this.ship.visible=p.hp>0;
    if(p.inv>.02){const pulse=.32+.18*Math.sin(t*25);this.b.glow.put(p.x,2.04,p.z,pulse,1,pulse*1.8,0x6edfe9)}
    animateModel(this.ship,t,dt);this.b.shadow.put(p.x+.28,.18,p.z+.45,1.05,1,.75,0x132c30);
    if(this.ship.visible){
      for(const side of [-1,1]){
        this.b.glow.put(p.x+side*.39,1.74,p.z+.85,.22,1,.50+.09*Math.sin(t*39),0xff8e27);
        this.b.ball.put(p.x+side*.39,1.74,p.z+.76,.066,.06,.23,0xfff1b2);
      }
    }
    if(g.levels.drone){const drone=this.model(g.escort,'wingman',()=>createEnemy('wingman'));drone.position.set(g.escort.x,1.67,g.escort.z);drone.rotation.z=-p.bank*.8;animateModel(drone,t,dt)}
    if(p.shield>0){for(let i=0;i<32;i++){const ang=TAU*i/32+t*.8;
      this.b.glow.put(p.x+Math.sin(ang)*1.17,1.8,p.z+Math.cos(ang)*1.17,.16,1,.16,0x68e8ff)}}
    for(const e of g.enemies){if(e.dead)continue;const model=this.model(e,e.kind,()=>createEnemy(e.kind,e.j));const floor=grounded(e.kind);
      const groundY=floor?Math.max(this.environment.seaLevel,g.surfaceAt(e.x,e.z))+.13:1.56;
      model.position.set(e.x,groundY,e.z);model.rotation.y=e.form==='cross'&&!floor?-e.dir*.23:0;
      model.rotation.z=floor?0:Math.sin(e.age*1.5+e.phase)*.095;animateModel(model,t,dt);
      if(!floor)this.b.shadow.put(e.x+.22,.12,e.z+.38,.95,1,.72,0x18353b);
      if(['radar','depot','generator','sam','flak'].includes(e.kind)){for(const side of [-1,1])this.b.solid.put(e.x+side*.7,groundY+.24,e.z+.46,.22,.07,.10,0xff8d53);if(e.flash>0)this.b.glow.put(e.x,groundY+.48,e.z,.89,1,.76,0xff8b43)}
      if(e.ace)for(const side of [-1,1])this.b.glow.put(e.x+side*.52,model.position.y+.18,e.z-.26,.15,1,.28,0xffa344);
      if(e.flash>0)this.b.glow.put(e.x,model.position.y+.45,e.z,.66,1,.75,0xffb04f);
    }
    const boss=g.boss;if(boss&&!boss.dead){
      const m=this.model(boss,'boss'+g.index,()=>createBoss(g.index));
      m.position.set(boss.x,[0,1,3,4,6,7,10,11,12,13,14].includes(g.index)?.38:1.42,boss.z);animateModel(m,t,dt);
      const parts=m.userData.parts||[];
      if(!boss.partsSynced&&parts.length){
        boss.parts=parts.map(part=>({x:part.userData.hitX??part.position.x,z:part.userData.hitZ??part.position.z,hp:boss.maxHp*.55/parts.length}));
        boss.partsSynced=true;
      }
      parts.forEach((part,i)=>{part.visible=boss.parts[i]?.hp>0});
      this.b.shadow.put(boss.x+.25,.12,boss.z+.65,3.1,1,2.65,0x19333b);
      if(boss.flash>0)this.b.glow.put(boss.x,m.position.y+.6,boss.z+1,.85,1,1.2,0xffac43);
    }
  }
  objects(g,t){
    const b=this.b;
    for(const s of g.shots){const rail=s.type==='rail',laser=s.type==='laser',rocket=s.type==='missile';
      const tint=rail?0xa9d7ff:laser?0x37ffcd:rocket?0xff5322:s.type==='drone'?0x71d9ff:0xff6b10;
      b.glow.put(s.x,1.81,s.z,rail?.26:.19,1,rail||laser?1:.6,tint);b.ball.put(s.x,1.83,s.z,rocket?.12:.058,.06,rail?.9:laser?.66:.255,rocket?0xe7d5bc:laser?0xadffdf:0xffefae);
      if(rocket)b.glow.put(s.x-s.vx*.028,1.81,s.z-s.vz*.028,.19,1,.44,0xff842b);}
    for(const s of g.hostile){const outline=s.style===2?0xff5819:s.style?0xf33d93:0x278dff,core=s.style?0xffbfea:0xc5f8ff;
      if(s.style===2)b.glow.put(s.x-s.vx*.09,1.81,s.z-s.vz*.09,.24,1,.31,0xff7c28);
      b.glow.put(s.x,1.84,s.z,.33,1,.37,outline);b.ball.put(s.x,1.86,s.z,.127,.11,.154,outline);
      b.ball.put(s.x,1.94,s.z,.071,.064,.084,core);}
    for(const o of g.pickups){let y=1.38+.08*Math.sin(t*4+o.phase);
      if(o.kind==='star'){b.glow.put(o.x,y-.06,o.z,.34,1,.34,0xd1850d);b.star.put(o.x,y,o.z,.21,.22,.21,0xffce50,.18*Math.sin(t*4+o.phase));}
      else if(o.kind==='repair'){
        b.glow.put(o.x,y-.05,o.z,.65,1,.65,0x2bdaa9);b.solid.put(o.x,y,o.z,.68,.14,.65,0x085e54);
        b.solid.put(o.x,y+.11,o.z,.42,.06,.13,0xbbffdf);b.solid.put(o.x,y+.11,o.z,.14,.06,.45,0xbbffdf);
      }else{
        y=Math.max(this.environment.seaLevel,g.surfaceAt(o.x,o.z))+.045;
        const pilot=this.model(o,o.water?'swimmer':'survivor',()=>createRescuePilot(o.water));
        pilot.position.set(o.x,y,o.z);animateModel(pilot,t,0);
        // Drifting puffs stretch away from the flare so the pilot stays legible underneath.
        for(let i=0;i<20;i++){const f=(i+(t*5%1))/20,drift=.14*Math.sin(f*9-t*1.6)*f;
          const size=(.19+.23*f)*(1-.56*f*f);
          b.smoke.put(o.x+.30+f*1.18+drift,y+.16+f*.9,o.z-.12-f*1.67,size*1.4,1,size, f<.27?0xeb291b:f<.7?0xc52c39:0xd36870);
        }
        b.glow.put(o.x+.3,y+.14,o.z-.12,.17,1,.17,0xff6035);
        if(o.water){const f=(t*.85+o.phase)%1;for(let i=0;i<24;i++){const a=i*TAU/24,r=.56+.57*f;
          b.glow.put(o.x+Math.cos(a)*r,y+.085,o.z+Math.sin(a)*r,.085*(1-f*.65),1,.085,0x71ffff)}
          b.glow.put(o.x+.43,y+.40,o.z-.46,.17+.14*Math.max(0,Math.sin(t*7)),1,.2,0xffff80);
        }
      }
    }
    for(const l of g.lasers){const end=g.exitZ+1,len=(end-l.z)*Math.hypot(1,l.slope),x=l.x+(end-l.z)*l.slope/2,angle=Math.atan(l.slope),on=l.age>=l.warn;
      if(l.source&&!l.source.maxHp){const y=Math.max(this.environment.seaLevel,g.surfaceAt(l.x,l.z))+.6;b.solid.put(l.x,(1.75+y)/2,l.z,.1,Math.max(.1,1.75-y),.1,0xff8584);b.glow.put(l.x,1.8,l.z,.46,1,.46,0xff8064)}
      b.solid.put(x,1.73,(end+l.z)/2,on?.36:.072,.05,len,on?0xff4587:0xff928d,angle);
      if(on)b.solid.put(x,1.79,(end+l.z)/2,.12,.04,len,0xffeaf0,angle);}
  }
  effects(ev){
    if(ev.type==='explosion'||ev.type==='hurt'||ev.type==='bomb'||ev.type==='pickup'){
      const bomb=ev.type==='bomb',pickup=ev.type==='pickup';
      const n=bomb||ev.boss?76:pickup?5:ev.big?30:15;this.shake=Math.max(this.shake,bomb||ev.boss?.36:pickup?0:.10);
      for(let i=0;i<n&&this.particles.length<280;i++){
        const a=Math.random()*TAU,v=(.6+Math.random()*4)*(bomb||ev.boss?2.1:1);
        this.particles.push({x:ev.x,z:ev.z,y:1.65,vx:Math.sin(a)*v,vz:Math.cos(a)*v,vy:.8+Math.random()*2.6,
          life:0,max:pickup?.25:.34+Math.random()*.63,kind:pickup?2:i%5===0?1:0,size:(.08+Math.random()*.15)*(ev.big?1.4:1)});
      }
    }
  }
  fx(dt){
    this.particles=this.particles.filter(v=>{
      v.life+=dt;if(v.life>=v.max)return false;v.x+=v.vx*dt;v.z+=v.vz*dt;v.y+=v.vy*dt;v.vy-=4*dt;
      const k=1-v.life/v.max,s=v.size*k;
      if(v.kind===1)this.b.solid.put(v.x,v.y,v.z,s,s,s*2,0x463d34,v.life*9);
      else{this.b.glow.put(v.x,v.y,v.z,s*3,1,s*3,v.kind===2?0xffce53:k>.5?0xffaa35:0xf4420d);this.b.ball.put(v.x,v.y,v.z,s*.6,s*.6,s*.8,k>.5?0xffe19e:0xbd481c);}
      return true;
    });
  }
  draw(g,dt){
    this.size();g.viewport((-this.halfH-.5)/.98,(this.halfH+.5)/.98);if(g.index!==this.index)this.sector(g.index);this.environment.update(g.distance,g.t);
    this.sync(g,g.t,dt);this.objects(g,g.t);this.fx(dt);
    for(const batch of Object.values(this.b))batch.finish();
    this.shake=Math.max(0,this.shake-dt);this.cam.position.x=this.shake*Math.sin(g.t*82)*.38;
    this.r.render(this.scene,this.cam);
  }
  adapt(frameSeconds){if(frameSeconds>.027&&frameSeconds<.25)this.slow++;else this.slow=Math.max(0,this.slow-.4);
    if(this.slow>72&&this.quality>.72){this.quality=Math.max(.72,this.quality*.82);this.forceSize=true;this.slow=0;}}
}
