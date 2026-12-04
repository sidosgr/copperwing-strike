import {MISSIONS} from './campaign.js';
import {auxiliaryFire,rankThresholds} from './armament.js';
export const LIMIT={x:5.8,top:-7.6,bottom:8};
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const TAU=Math.PI*2;
function generator(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}
const layouts=[
  ['vee','bank','line','pincer','column','cross'],
  ['column','cross','pincer','bank','line','cross'],
  ['bank','pincer','vee','cross','column','bank'],
  ['cross','column','line','pincer','cross','vee'],
  ['line','bank','column','pincer','vee','line'],
  ['pincer','vee','bank','cross','column','vee'],
  ['column','line','pincer','cross','bank','pincer'],
  ['cross','pincer','column','line','bank','column'],
  ['vee','line','cross','pincer','bank','line'],
  ['pincer','cross','vee','column','bank','pincer'],
  ['pincer','cross','bank','line','vee','column'],['column','line','cross','bank','pincer','cross'],
  ['bank','vee','pincer','bank','cross','line'],['cross','pincer','column','vee','line','bank'],
  ['pincer','bank','cross','vee','pincer','line']
];
const facilities=['radar','depot','generator'];
const STATS={flak:[7,.62,2.15],sam:[8,.65,2.15],stealth:[10,.55,3.9],radar:[9,1,2.15],depot:[12,1,2.15],generator:[11,.9,2.15],scout:[2,.49,3],interceptor:[3,.47,3.6],bomber:[7,.76,1.8],heli:[5,.65,2.0],drone:[2,.44,3.1],turret:[5,.59,2.15],tank:[7,.67,2.15],boat:[6,.71,2.15]};
export const grounded=kind=>['turret','tank','boat','flak','sam',...facilities].includes(kind);
export class Flight {
  constructor(mode,index,levels,seed=Date.now()){
    this.mode=mode;this.index=index;this.levels={...levels};this.rand=generator(seed);
    this.t=0;this.stageT=0;this.distance=0;this.cycle=0;this.wave=0;this.nextWave=1.4;
    this.spawned=0;this.kills=0;this.rescues=0;this.stars=0;this.score=0;this.hits=0;this.chain=0;this.chainTime=0;
    this.p={x:0,z:5.4,tx:0,tz:5.4,hp:4+levels.armor,maxHp:4+levels.armor,inv:2,shield:0,cooldown:0,bombs:2,fire:.4,bank:0};
    this.enemies=[];this.shots=[];this.hostile=[];this.pickups=[];this.lasers=[];this.events=[];this.pending=[];this.boss=null;
    this.visibleTop=-11.4;this.entryZ=-13.6;this.exitZ=13;this.lead=0;this.nextSite=12;this.siteSequence=0;this.sites=0;this.rank=0;this.rankKills=0;this.flawlessBonus=0;this.medBonus=0;this.escort={x:1.35,z:6};this.reload={drone:0,missile:0,railgun:1,laser:1,pulse:0};this.missileSide=1;this.burst=0;
    this.nextRescue=40;this.nextSupply=76;this.nextField=30;this.status='flying';this.finishIn=0;
    this.emit('notice',{title:MISSIONS[index].name,small:mode==='endless'?'ENDLESS ARCADE':'MISSION '+String(index+1).padStart(2,'0')});
  }
  emit(type,data={}){this.events.push({type,...data})}
  get pressure(){return this.mode==='endless'?Math.min(9,.13+this.t/116):this.index*.65+.2}
  get duration(){return this.mode==='endless'?150:MISSIONS[this.index].duration}
  viewport(top,bottom){this.visibleTop=top;this.entryZ=top-2.2;this.exitZ=bottom+2;this.lead=Math.max(0,(-13.6-this.entryZ)/2.8)}
  target(x,z){this.p.tx=clamp(x,-LIMIT.x,LIMIT.x);this.p.tz=clamp(z,LIMIT.top,LIMIT.bottom)}
  shield(){const p=this.p;if(this.status!=='flying'||p.cooldown>0)return false;
    p.shield=2.9+.65*this.levels.shield;p.cooldown=15-1.5*this.levels.shield;this.emit('shield');return true}
  bomb(){const p=this.p;if(this.status!=='flying'||p.bombs<=0)return false;
    p.bombs--;p.inv=Math.max(.85,p.inv);this.hostile=[];this.lasers=[];this.emit('bomb',{x:p.x,z:p.z});
    this.enemies.forEach(e=>this.hitEnemy(e,12));if(this.boss)this.hitBoss(22);return true}
  hurt(){const p=this.p;if(p.inv>0||p.shield>0||this.finishIn>0)return;
    p.hp--;p.inv=1.7;this.hits++;this.chain=0;this.emit('hurt',{x:p.x,z:p.z});
    if(p.hp<=0){this.status='defeat';this.emit('explosion',{x:p.x,z:p.z,big:true})}}
  firePlayer(){const p=this.p,gun=this.levels.cannon,w=this.levels.wing;
    p.fire=Math.max(.107,.231-.018*gun-.006*this.rank);const damage=1+gun*.38+.15*this.rank;
    const add=(offset,vx,power)=>this.shots.push({x:p.x+offset,z:p.z-.62,vx,vz:-18,dmg:power});
    add(-.21,0,damage);add(.21,0,damage);
    if(w){add(-.72,-.5-w*.4,.65+w*.18);add(.72,.5+w*.4,.65+w*.18)}
    if(w>=3)add(0,0,1.2);this.emit('shot')}
  drop(kind,x,z,amount=1){
    if(this.pickups.length>125&&kind==='star')return;
    this.pickups.push({kind,x,z,amount,water:kind==='pilot'&&!!this.surfaceAt&&this.surfaceAt(x,z)<-1.35,age:0,vx:kind==='star'?(this.rand()-.5)*2:0,vz:kind==='pilot'?.94:1.55,phase:this.rand()*TAU});
  }
  targetable(e){return !e.dead&&(e.visibleTime===undefined||(e.z>=this.visibleTop+.95&&e.visibleTime>=.30))}
  hitEnemy(e,damage){
    if(!this.targetable(e))return;e.hp-=damage;e.flash=.08;
    if(e.hp>0)return;
    e.dead=true;this.kills++;this.rankKills++;
    if(facilities.includes(e.kind)){this.sites++;this.stars+=4;this.score+=180}
    if(this.rankKills>=rankThresholds[this.rank]){this.rank++;this.emit('notice',{title:'Cannon boost '+this.rank,small:'SORTIE UPGRADE · FASTER, STRONGER FIRE'})}
    this.chain=this.chainTime>0?this.chain+1:1;this.chainTime=2.5;
    this.score+=Math.floor((grounded(e.kind)?145:100)*(1+Math.min(this.chain,12)*.08));
    this.emit('explosion',{x:e.x,z:e.z,big:e.kind==='bomber'||e.kind==='tank'});
    const count=e.kind==='scout'||e.kind==='drone'?1:2;for(let k=0;k<count;k++)this.drop('star',e.x+(k-.3)*.34,e.z);
  }
  hitBoss(damage,part=null){
    const b=this.boss;if(!b||b.dead||b.z<-7.5)return;
    b.hp=Math.max(0,b.hp-damage);b.flash=.065;
    if(part&&part.hp>0){part.hp-=damage;if(part.hp<=0){this.score+=350;this.emit('explosion',{x:b.x+part.x,z:b.z+part.z,big:true});
      for(let k=0;k<4;k++)this.drop('star',b.x+part.x+(this.rand()-.5),b.z+part.z);}}
    if(b.hp<=0){b.dead=true;this.kills++;this.score+=2400+this.index*320;
      this.emit('explosion',{x:b.x,z:b.z,big:true,boss:true});this.hostile=[];this.lasers=[];this.enemies=[];this.pending=[];
      if(!this.hits&&this.mode==='campaign'){this.flawlessBonus=25+5*this.index;this.stars+=this.flawlessBonus}
      this.stars+=15+this.index*2;this.finishIn=2.2;this.emit('notice',{title:'Target destroyed',small:'AIRSPACE CLEAR'});}
  }
  makeWave(){
    const n=this.wave++,m=MISSIONS[this.index],pressure=this.pressure;
    const form=layouts[this.index][n%6];
    const kind=this.index>=4&&n%(this.index>=7?3:6)===2?'stealth':(n<2&&this.stageT<16)?'scout':m.roster[(n+Math.floor(n/5))%4];
    const count=grounded(kind)||kind==='bomber'?2+Number(pressure>3):Math.min(6,3+Math.floor(pressure*.44)+Number(n%5===3));
    const center=(this.rand()-.5)*4,dir=n%2?1:-1;
    for(let j=0;j<count;j++){
      const f=count===1?0:j/(count-1)-.5;
      let x=center+f*5.6,delay=j*.33,base=x;
      if(form==='vee')delay=Math.abs(f)*1.85;
      if(form==='column'){x=center+dir*.3*j;delay=j*.85}
      if(form==='line'){x=f*9;delay=0}
      if(form==='pincer'){x=(j%2?1:-1)*(3.9+.3*Math.floor(j/2));delay=Math.floor(j/2)*.85}
      if(form==='cross'){x=dir*(4.6-.2*j);delay=j*.65}
      base=clamp(x,-5.1,5.1);
      this.pending.push({at:this.t+delay,kind,base,dir,form,j});
    }
    this.nextWave=this.stageT+this.lead+Math.max(2.75,6.7-pressure*.36)+(n%5===4?2.4:0);
  }
  spawn(w){
    if(this.enemies.length>=29)return;
    const persistent=facilities.includes(w.kind)||['flak','sam'].includes(w.kind);
    if(this.surfaceAt&&grounded(w.kind)){
      const wantsWater=w.kind==='boat',base=w.base;
      let best=null,bestDistance=Infinity;
      for(let x=-5.5;x<=5.5;x+=.5){
        const y=this.surfaceAt(x,this.entryZ),d=Math.abs(x-base);
        if((wantsWater?y< -1.6:y> -1.05)&&d<bestDistance){best=x;bestDistance=d}
      }
      if(best!==null)w.base=best;
      else if(!persistent)w.kind=wantsWater?'tank':'boat';
    }
    const [hp,r,speed]=STATS[w.kind];
    const ace=w.kind==='stealth'&&this.index>=6&&(this.spawned+w.j)%3===0;
    this.enemies.push({...w,ace,maneuver:0,aimX:w.base,x:w.base,z:this.entryZ,age:0,visibleTime:0,hp:hp+(ace?7:0)+this.pressure*(w.kind==='stealth'?.85:.35),r,speed:speed*(ace?1.27:1),
      fire:1.15+this.rand()*1.3,phase:w.j*.4,flash:0,dead:false});this.spawned++;
  }
  pellet(x,z,angle,speed,style=0){
    if(this.hostile.length>=190)return;
    this.hostile.push({x,z,vx:Math.sin(angle)*speed,vz:Math.cos(angle)*speed,style,age:0});
  }
  aimed(x,z){return Math.atan2(this.p.x-x,this.p.z-z)}
  laser(x,z,slope=0,sweep=0,source=this.boss){this.lasers.push({x,z,slope,sweep,source,dx:source?x-source.x:0,dz:source?z-source.z:0,age:0,warn:1.55+Math.min(.7,this.lead*.2),live:sweep?1.25:.72});this.emit('charge')}
  updateWaves(dt){
    if(this.stageT+this.lead>=this.duration&&!this.boss){this.pending=[];this.beginBoss()}
    if(!this.boss&&this.stageT+this.lead>=this.nextWave)this.makeWave();
    if(!this.boss&&this.stageT>=this.nextRescue){
      let x=(this.rand()-.5)*8;
      
      this.drop('pilot',x,this.entryZ);this.nextRescue+=64;
      this.emit('notice',{title:'Pilot beacon',small:'FLY CLOSE TO RESCUE'});}
    if(!this.boss&&this.stageT>=this.nextSupply){this.drop('repair',(this.rand()-.5)*7,this.entryZ);this.nextSupply+=83}
    if(!this.boss&&this.stageT+this.lead>=this.nextSite){
      const siteNo=this.siteSequence++, lane=(siteNo%2?1:-1)*(2.2+this.rand()*2);
      this.spawn({kind:facilities[siteNo%3],base:lane,form:'line',j:0,dir:1});
      this.spawn({kind:this.index>=2&&siteNo%2?'sam':'flak',base:-lane,form:'line',j:1,dir:-1});
      this.nextSite+=Math.max(14,24-this.index*.8);
    }
    if(!this.boss&&this.stageT+this.lead>=this.nextField){
      const field=this.index;this.nextField+=30+this.rand()*6;
      if(field===4||field===7||field===9){this.spawn({kind:'generator',emitter:true,base:(this.rand()-.5)*8,form:'line',j:0,dir:1})}
      else if(field===1||field===3||field===8){for(let j=0;j<3;j++)this.pending.push({at:this.t+j*.9,kind:field===8?'bomber':'tank',base:(j-1)*3.3,dir:1,form:'line',j})}
    }
    for(const w of this.pending)if(w.at<=this.t)this.spawn(w);this.pending=this.pending.filter(w=>w.at>this.t);
    for(const e of this.enemies){
      if(e.dead)continue;e.age+=dt;e.flash=Math.max(0,e.flash-dt);e.z+=(grounded(e.kind)?this.scrollSpeed:e.speed)*dt;
      if(!grounded(e.kind)){
        if(e.ace){e.maneuver-=dt;if(e.maneuver<=0){
          const incoming=this.shots.some(s=>s.z>e.z&&s.z<e.z+5&&Math.abs(s.x-e.x)<.65);
          const side=e.x>4?-1:e.x< -4?1:(this.rand()<.5?-1:1);
          e.aimX=clamp(incoming?e.x+side*2.15:this.p.x+side*1.35,-5.5,5.5);e.maneuver=.78+this.rand()*.42;
        }e.x+=clamp(e.aimX-e.x,-3.8*dt,3.8*dt);
        }else if(e.form==='cross')e.x=clamp(e.base-e.dir*e.age*1.36,-6.6,6.6);
        else if(e.form==='pincer')e.x=e.base*Math.cos(e.age*.44);
        else e.x=clamp(e.base+Math.sin(e.age*(e.form==='bank'?.94:.65)+e.phase)*(e.form==='bank'?1.75:.58),-6.2,6.2);
      }else e.x=e.base+(e.kind==='boat'?.4*Math.sin(e.age*.6):0);
      if(e.z>=this.visibleTop+.95)e.visibleTime+=dt;
      if(!this.targetable(e))continue;
      e.fire-=dt;
      if(facilities.includes(e.kind)){
        if(e.emitter&&e.z>this.entryZ+4&&e.age>1.8&&e.fire<=0&&e.z<this.p.z-4){this.laser(e.x,e.z,this.aimedSlope(e),this.index===4?.12:0,e);e.fire=5.8}
        continue;
      }
      if(e.fire<=0&&e.z>-7.6&&e.z<this.p.z-1){
        const a=this.aimed(e.x,e.z),v=2.8+this.pressure*.18;
        if(e.kind==='sam'){this.pellet(e.x,e.z,a,2.9,2)}
        else if(e.kind==='flak'||e.kind==='stealth'){for(const spread of [-.24,0,.24])this.pellet(e.x,e.z,a+spread,v+.38,1)}
        else if(e.kind==='bomber'||e.kind==='turret'||(this.pressure>3&&e.kind==='heli')){
          for(let i=-1;i<=1;i++)this.pellet(e.x,e.z,a+i*.24,v,1)
        }else this.pellet(e.x,e.z,a,v+.25,0);
        e.fire=(e.ace?.78:1)*Math.max(1.48,3.05-this.pressure*.12)+this.rand()*.7;
      }
      if(!grounded(e.kind)&&Math.hypot(e.x-this.p.x,e.z-this.p.z)<e.r+.23){this.hurt();this.hitEnemy(e,2)}
    }
    this.enemies=this.enemies.filter(e=>!e.dead&&e.z<this.exitZ);
  }
  aimedSlope(e){return clamp((this.p.x-e.x)/Math.max(4,this.p.z-e.z),-.48,.48)}
  get scrollSpeed(){return this.boss?1.28:2.15}
  beginBoss(){
    const maxHp=100+this.index*23+this.index*this.index*5+(this.mode==='endless'?this.cycle*16:0);
    this.boss={x:0,z:this.entryZ-3,hp:maxHp,maxHp,age:0,attack:1.4,turn:0,flash:0,dead:false,
      parts:[{x:-1.55,z:.2,hp:maxHp*.22},{x:1.55,z:.2,hp:maxHp*.22}]};
    this.spawned++;this.emit('boss');this.emit('notice',{title:MISSIONS[this.index].boss,small:'BOSS INBOUND'});
  }
  signature(b,tier,turn,speed){
    const side=turn%2?1:-1,aim=this.aimed(b.x,b.z);
    const fan=(x,z,center,count,gap,v,style)=>{
      for(let i=0;i<count;i++)this.pellet(x,z,center+(i-(count-1)/2)*gap,v,style);
    };
    const escort=(kind,side)=>{
      this.pending.push({at:this.t+.4,kind,base:side*4.65,dir:side,form:'pincer',j:side+1});
    };
    switch(this.index){
      case 0: escort('scout',-1);escort('scout',1);break;
      case 1: for(let i=0;i<5;i++)this.pellet(b.x+(i-2)*.64,b.z,side*.19,speed+i*.14,1);break;
      case 2: for(const s of [-1,1])fan(b.x+s*1.6,b.z,s*(.38+Math.sin(turn)*.19),5,.26,speed,0);break;
      case 3: for(const s of [-1,1])fan(b.x+s*1.7,b.z,aim,3,.14,speed*(s===side?1.26:.83),1);break;
      case 4: this.laser(b.x+side*1.7,b.z,-side*.39,side*.38);break;
      case 5: fan(b.x,b.z,aim,5,.15,speed*1.35,0);escort('interceptor',side);break;
      case 6: for(const m of b.parts.filter(m=>m.hp>0)){fan(b.x+m.x,b.z+m.z,this.aimed(b.x+m.x,b.z+m.z)*.42,3,.18,speed*.92,2)}break;
      case 7: this.laser(b.x+1.6,b.z,-.15);this.laser(b.x-1.6,b.z,.15);break;
      case 8: escort('interceptor',-1);escort('interceptor',1);fan(b.x,b.z,0,5,.31,speed,1);break;
      case 10: this.laser(b.x+side*1.6,b.z,-side*.19,side*.18);fan(b.x-side*1.5,b.z,aim,5+tier*2,.21,speed*.86,1);break;
      case 11: for(let i=0;i<7;i++)this.pellet(b.x+(i-3)*.65,b.z,side*.16,speed*(.76+i*.08),1);escort('stealth',side);break;
      case 12: for(const s of [-1,1])this.laser(b.x+s*1.75,b.z,-s*.16);if(tier)fan(b.x,b.z,aim,3,.22,speed,2);break;
      case 13: escort('bomber',side);fan(b.x,b.z,aim,3,.42,speed,2);fan(b.x,b.z,0,9,.24,speed*.82,1);break;
      case 14: this.laser(b.x-side*1.4,b.z,side*.28,-side*.21);fan(b.x+side*1.4,b.z,aim,7+tier*2,.18,speed,1);if(tier===2)escort('stealth',side);break;
      case 9: if(tier===0){fan(b.x,b.z,aim,9,.22,speed,1)}
        else if(tier===1){escort('drone',side);this.laser(b.x,b.z,side*.34,-side*.27)}
        else{this.laser(b.x-1.7,b.z,.21);fan(b.x+1.7,b.z,aim,7,.18,speed,0)}break;
    }
  }
  bossStep(dt){
    const b=this.boss;if(!b||b.dead)return;
    b.age+=dt;b.flash=Math.max(0,b.flash-dt);b.z=Math.min(-5.95,b.z+dt*2.3);
    b.x=Math.sin(b.age*(.33+this.index*.018))*Math.min(2.75,1.3+this.index*.16);
    if(b.z<-7.4)return;
    b.attack-=dt;if(b.attack>0)return;
    const tier=b.hp/b.maxHp<.34?2:b.hp/b.maxHp<.69?1:0,t=b.turn++;
    const family=(this.index+t+tier)%5,velocity=3.0+this.pressure*.28;
    if(this.index>=4&&tier>0&&t%(this.index>=7?3:5)===2){this.pellet(b.x,b.z+.5,this.aimed(b.x,b.z),velocity+.45,2)}
    if(this.index>=6&&t%7===5)this.pending.push({at:this.t+.6,kind:'stealth',base:b.x>0?-4:4,dir:1,form:'bank',j:0});
    if(t%3===0){this.signature(b,tier,Math.floor(t/3),velocity)}
    else if(family===4&&(this.index===4||this.index>=7)){this.laser(b.x,b.z+.7,(this.p.x-b.x)/Math.max(6,this.p.z-b.z));}
    else if(family===0||family===3){
      const count=7+tier*2;const shift=Math.sin(t*1.3)*.2;
      for(let i=0;i<count;i++)this.pellet(b.x,b.z+.8,-1.14+(i/(count-1))*2.28+shift,velocity,1);
    }else{
      const guns=b.parts.filter(p=>p.hp>0);const mounts=guns.length?guns:[{x:0,z:.5}];
      for(const m of mounts){const a=this.aimed(b.x+m.x,b.z+m.z);
        for(let j=-1;j<=1;j++)this.pellet(b.x+m.x,b.z+m.z,a+j*(.17+.035*tier),velocity+.24,0)}
    }
    b.attack=Math.max(.72,2.48-this.index*.127-tier*.23-(this.mode==='endless'?this.pressure*.04:0));
  }
  step(dt){
    if(this.status!=='flying')return;this.t+=dt;this.stageT+=dt;this.distance+=dt*this.scrollSpeed;
    const p=this.p;const dx=p.tx-p.x,dz=p.tz-p.z,dist=Math.hypot(dx,dz);
    const step=Math.min(1,11*dt/Math.max(.001,dist));p.x+=dx*step;p.z+=dz*step;
    p.bank+=(clamp(dx*.55,-.53,.53)-p.bank)*Math.min(1,dt*12);
    for(const k of ['inv','shield','cooldown','fire'])p[k]=Math.max(0,p[k]-dt);
    this.chainTime-=dt;
    if(this.finishIn>0){
      this.finishIn-=dt;if(this.finishIn<=0){
        if(this.mode==='campaign'){this.status='victory';return}
        this.cycle++;this.index=(this.index+1)%MISSIONS.length;this.stageT=0;this.wave=0;this.nextSite=12;this.nextWave=4;this.nextField=35;this.nextSupply=76;this.nextRescue=40;
        this.boss=null;p.hp=Math.min(p.maxHp,p.hp+1);p.bombs=Math.min(3,p.bombs+1);this.emit('sector');this.emit('notice',{title:MISSIONS[this.index].name,small:'SECTOR '+(this.cycle+1)});
      }
    }else{auxiliaryFire(this,dt);if(!p.fire)this.firePlayer();this.updateWaves(dt);this.bossStep(dt)}
    this.shots=this.shots.filter(s=>{
      if(s.type==='missile'&&s.target&&!s.target.dead){const a=Math.atan2(s.target.x-s.x,s.z-s.target.z);s.vx+=(Math.sin(a)*11-s.vx)*dt*5;s.vz+=(-Math.cos(a)*11-s.vz)*dt*5}
      s.x+=s.vx*dt;s.z+=s.vz*dt;if(s.z<this.entryZ-2||s.z>this.exitZ||Math.abs(s.x)>10)return false;
      for(const e of this.enemies){if(this.targetable(e)&&!s.pierced?.has(e)&&Math.abs(e.x-s.x)<e.r&&Math.abs(e.z-s.z)<e.r+.25){this.hitEnemy(e,s.dmg);if(s.pierced)s.pierced.add(e);else return false}}
      const b=this.boss;if(b&&!b.dead&&b.z>-7.5){
        const part=b.parts.find(m=>m.hp>0&&Math.abs(b.x+m.x-s.x)<.65&&Math.abs(b.z+m.z-s.z)<.92);
        if(part||(Math.abs(b.x-s.x)<1.13&&Math.abs(b.z-s.z)<2.15)){this.hitBoss(s.dmg,part);return false}
      }return true;
    });
    this.hostile=this.hostile.filter(s=>{
      s.age+=dt;if(s.style===2&&s.age<1.6){const a=this.aimed(s.x,s.z);s.vx+=(Math.sin(a)*3.8-s.vx)*dt*1.6;s.vz+=(Math.cos(a)*3.8-s.vz)*dt*1.6} s.x+=s.vx*dt;s.z+=s.vz*dt;
      if(Math.hypot(s.x-p.x,s.z-p.z)<(p.shield>0?.95:.33)){this.hurt();return false}
      return s.age<9&&Math.abs(s.x)<9&&s.z<this.exitZ&&s.z>this.entryZ-1;
    });
    this.lasers=this.lasers.filter(l=>{
      if(l.source){if(l.source.dead)return false;l.x=l.source.x+l.dx;l.z=l.source.z+l.dz} l.age+=dt;if(l.age>=l.warn){l.slope+=l.sweep*dt;if(p.z>=l.z&&Math.abs(p.x-l.x-(p.z-l.z)*l.slope)<.48)this.hurt()}
      return l.age<l.warn+l.live;
    });
    if(this.boss&&!this.boss.dead&&Math.abs(p.x-this.boss.x)<1.15&&Math.abs(p.z-this.boss.z)<1.8)this.hurt();
    this.pickups=this.pickups.filter(o=>{
      o.age+=dt;o.z+=(o.kind==='pilot'?this.scrollSpeed:o.vz)*dt;o.x+=o.vx*dt;o.vx*=Math.exp(-dt*2);
      const ax=p.x-o.x,az=p.z-o.z,d=Math.hypot(ax,az);
      if(o.kind==='star'&&d<1.65+this.levels.magnet*.82){const m=Math.min(1,dt*(6+this.levels.magnet)/Math.max(.05,d));o.x+=ax*m;o.z+=az*m;}
      if(d<(o.kind==='pilot'?.98:.66)){
        if(o.kind==='star'){this.stars+=o.amount;this.score+=25}
        else if(o.kind==='pilot'){this.rescues++;this.stars+=8;this.score+=600;this.emit('notice',{title:'Pilot rescued',small:'+8 STARS'})}
        else{const full=p.hp===p.maxHp;if(full){this.stars+=10;this.medBonus+=10}p.hp=Math.min(p.hp+2,p.maxHp);p.bombs=Math.min(3,p.bombs+1);this.emit('notice',{title:'Field resupply',small:full?'FULL HULL · +10 STARS':'HULL + ORDNANCE'})}
        this.emit('pickup',{kind:o.kind,x:o.x,z:o.z});return false;
      }return o.z<this.exitZ;
    });
  }
}
