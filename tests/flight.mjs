import assert from 'node:assert/strict';
import {Flight} from '../js/flight.js';
import {SYSTEMS,loadPilot,upgradeCost} from '../js/campaign.js';
const levels=Object.fromEntries(SYSTEMS.map(s=>[s.key,0]));
const game=(i=0,u={})=>new Flight('campaign',i,{...levels,...u},99);
const dt=1/60;
for(const aspect of [1080/2400,320/900,390/844,16/9]){
  const h=Math.max(10.85,6.95/aspect),top=(-h-.5)/.98;
  const g=game(7);g.viewport(top,-top);g.surfaceAt=()=>0;
  g.spawn({kind:'generator',emitter:true,base:2,form:'line',j:0,dir:1});
  const site=g.enemies[0];assert.ok(site.z+1<top);
  let ray;for(let i=0;i<600&&!ray;i++){g.updateWaves(dt);ray=g.lasers[0]}
  assert.equal(ray.source,site);assert.ok(site.age>=1.8);assert.ok(ray.warn>=1.55);
  const old=ray.z;g.step(dt);assert.ok(ray.z>old);g.hitEnemy(site,999);g.step(dt);assert.ok(!g.lasers.includes(ray));
  g.spawn({kind:'stealth',base:0,form:'line',dir:1,j:0});const plane=g.enemies.at(-1),startHp=plane.hp;
  g.hitEnemy(plane,999);g.bomb();assert.equal(plane.hp,startHp);
  plane.z=top+1;for(let i=0;i<17;i++)g.updateWaves(dt);
  g.hitEnemy(plane,999);assert.equal(plane.hp,startHp);
  g.updateWaves(dt);g.updateWaves(dt);g.hitEnemy(plane,999);assert.ok(plane.dead);
  g.beginBoss();assert.ok(g.boss.z+4<top);
}
const g=game(4);g.surfaceAt=()=>.5;g.drop('pilot',2,-5);
const pilot=g.pickups[0],station=pilot.z-g.distance;
for(let i=0;i<90;i++)g.step(dt);
assert.ok(Math.abs(station-(pilot.z-g.distance))<1e-8);
g.drop('repair',g.p.x,g.p.z);g.step(dt);assert.equal(g.medBonus,10);
g.p.hp--;g.drop('repair',g.p.x,g.p.z);g.step(dt);assert.equal(g.medBonus,10);assert.equal(g.p.hp,g.p.maxHp);
for(let i=0;i<22;i++)g.hitEnemy({hp:1,kind:'scout',x:0,z:-5},1);
assert.equal(g.rank,2);g.beginBoss();g.boss.z=-5;g.hitBoss(1e5);assert.equal(g.flawlessBonus,45);
const dented=game();dented.p.inv=0;dented.hurt();dented.p.hp=dented.p.maxHp;dented.beginBoss();dented.boss.z=-5;dented.hitBoss(1e5);assert.equal(dented.flawlessBonus,0);
const armed=game(8,{missile:2,railgun:2,laser:2,drone:2,droneFire:2,droneAim:2});armed.spawn({kind:'depot',base:2,form:'line',dir:1,j:0});armed.enemies[0].z=-6;
const seen=new Set();for(let i=0;i<100;i++){armed.step(dt);for(const shot of armed.shots)seen.add(shot.type)}
for(const kind of ['missile','rail','laser','drone'])assert.ok(seen.has(kind),kind);
let last=0;for(let i=0;i<15;i++){const stage=game(i);stage.beginBoss();assert.ok(stage.boss.maxHp>last);last=stage.boss.maxHp;}
globalThis.localStorage={getItem:()=>JSON.stringify({unlocked:7,stars:81,levels:{cannon:3}})};
const old=loadPilot();assert.equal(old.levels.cannon,3);assert.equal(old.levels.drone,0);assert.equal(old.stars,81);assert.equal(old.unlocked,7);assert.ok(isFinite(upgradeCost(5,'missile')));
console.log('PASS viewport entry, attached beams, rescue anchoring, rewards, armament, boosts, boss scaling and save migration');