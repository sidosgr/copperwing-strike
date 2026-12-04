export const rankThresholds=[8,22,42,70,105];
export function auxiliaryFire(g,dt){
  const u=g.levels,p=g.p,d=g.escort;
  const targets=g.boss&&!g.boss.dead?[...g.enemies,g.boss]:g.enemies;
  function nearest(x,z,range){
    let best=null,dist=range;
    for(const e of targets){const r=Math.hypot(e.x-x,e.z-z);if(g.targetable(e)&&e.z<z-.65&&e.z>g.entryZ+1&&r<dist){best=e;dist=r}}
    return best;
  }
  function shot(type,x,z,vx,vz,dmg,extra={}){g.shots.push({type,x,z,vx,vz,dmg,...extra})}
  for(const key of Object.keys(g.reload))g.reload[key]-=dt;
  if(u.drone){
    d.x+=(Math.max(-6,Math.min(6,p.x+(p.x>3?-1.35:1.35)))-d.x)*Math.min(1,dt*4);
    d.z+=(p.z+.78-d.z)*Math.min(1,dt*4);
    if(g.reload.drone<=0){
      const aim=u.droneAim||0,e=nearest(d.x,d.z,5+aim*2),a=e?Math.max(-.22-aim*.10,Math.min(.22+aim*.10,Math.atan2(e.x-d.x,d.z-e.z))):0;
      shot('drone',d.x,d.z,Math.sin(a)*16,-Math.cos(a)*16,.85+.4*u.drone);
      g.reload.drone=.86/(1+.24*(u.droneFire||0));
    }
  }
  if(u.missile&&g.reload.missile<=0){const e=nearest(p.x,p.z,24);
    if(e){for(const side of (u.missile>=4?[-1,1]:[g.missileSide*=-1]))shot('missile',p.x+side*.78,p.z,side*1.6,-8,3+u.missile,{target:e});
      g.reload.missile=2.65-.19*u.missile}}
  if(u.railgun&&g.reload.railgun<=0){shot('rail',p.x,p.z-.6,0,-28,3.8+.95*u.railgun,{pierced:new Set()});g.reload.railgun=2.15-.14*u.railgun}
  if(u.laser&&g.reload.laser<=0){g.burst=3+Math.floor(u.laser/2);g.reload.laser=2.1-.12*u.laser}
  if(g.burst&&g.reload.pulse<=0){shot('laser',p.x,p.z-.65,0,-23,.85+.4*u.laser);g.burst--;g.reload.pulse=.09}
}
