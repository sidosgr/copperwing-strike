export const MISSIONS = [
  ['Breakwater Bay','Harbor patrol carrier','Follow the island chain. Rescue the pilot near the piers, then break the harbor blockade.','COASTAL ARCHIPELAGO','scout,boat,heli,turret','#5cd8d1'],
  ['Iron Gorge','Armored siege train','Run the trestles and intercept the siege train before it clears the canyon.','RAIL CORRIDOR','interceptor,tank,scout,turret','#e3a16c'],
  ['Canopy Relay','Twin-rotor gunship','Follow the river through the canopy. Watch for batteries in the clearings.','JUNGLE RIVER','heli,turret,drone,scout','#8ecc95'],
  ['Salt Flats','Multi-turret crawler','Cross the convoy road and cut off the armored crawler in the dust.','DESERT CONVOY','tank,bomber,interceptor,turret','#e8cc84'],
  ['Floodgate','Gatekeeper laser array','Slip through the dam’s sweeping beams and disable the gatekeeper.','HYDROELECTRIC DAM','turret,boat,drone,heli','#77cddb'],
  ['Whiteout Pass','Heavy snowfield gunship','Follow the beacons through the pass and intercept the gunship.','ALPINE PASS','interceptor,heli,tank,bomber','#bbe5ec'],
  ['Blackwater Rigs','Submersible missile carrier','Track the lights across the offshore rigs to find the submerged carrier.','OFFSHORE PLATFORMS','boat,drone,heli,turret','#829cc8'],
  ['Ember Foundry','Walking forge engine','Thread the furnace vents and bring down the walking forge.','VOLCANIC WORKS','tank,turret,bomber,drone','#f18f58'],
  ['Storm Fleet','Flying command cruiser','Punch through the fleet’s layered escort in the eye of the storm.','OPEN OCEAN','bomber,interceptor,boat,heli','#a1b4d9'],
  ['Citadel Dawn','Fortress flagship','Return to the coast for a final assault on the fortress flagship.','COASTAL FORTRESS','interceptor,turret,tank,drone','#ebbf83'],
  ['Glass Delta','Prism Barge','Cross the solar mirrors and open a lane through the delta.','FLOODED SOLAR FARMS','boat,stealth,sam,heli','#7fe5e3'],
  ['Cinder Viaduct','Kiln Breaker','Run the furnace railway through the slag canyon.','INDUSTRIAL RAIL CANYON','tank,flak,bomber,stealth','#e58b60'],
  ['Aurora Array','Borealis Array','Follow the polar lights to the radar array.','POLAR RADAR BELT','stealth,drone,sam,interceptor','#a3e8cf'],
  ['Tempest Anchorage','Tempest Ark','Break the storm blockade before the ark sails.','STORM HARBOR','boat,bomber,stealth,heli','#91bdd6'],
  ['Eclipse Spire','Eclipse Regent','Climb the volcanic approach and silence the Regent.','VOLCANIC CITADEL','stealth,sam,bomber,tank','#ed977b']
].map(([name,boss,brief,region,roster,color],index)=>({name,boss,brief,region,roster:roster.split(','),color,index,duration:174+index*5}));
export const SYSTEMS = [
  {key:'cannon',name:'Main cannon',desc:'Faster fire and harder hits.'},
  {key:'wing',name:'Wing guns',desc:'Extra barrels widen your volley.'},
  {key:'armor',name:'Hull plating',desc:'Adds one hull point per level.'},
  {key:'shield',name:'Pulse shield',desc:'Longer cover, faster recharge.'},
  {key:'magnet',name:'Star magnet',desc:'Collect stars from farther away.'},
  {key:'missile',name:'Homing missiles',desc:'Seeker pods track nearby targets. Higher ranks reload faster.'},
  {key:'railgun',name:'Railgun',desc:'Fire a piercing slug through aligned targets.'},
  {key:'laser',name:'Pulse laser',desc:'Fire rapid bursts of concentrated light.'},
  {key:'drone',name:'Escort drone',desc:'Launch a wingman. Higher ranks strengthen its cannon.'},
  {key:'droneFire',name:'Drone repeater',desc:'Shorten the time between escort volleys.',requires:'drone'},
  {key:'droneAim',name:'Drone guidance',desc:'Increase tracking range and lateral firing angle.',requires:'drone'}
];
export const upgradeCost=(level,key='cannon')=>{const base=[24,62,128,210,315,460][level]??Infinity;
  return Math.round(base*({missile:2,railgun:3,laser:2.5,drone:3.5,droneFire:1.75,droneAim:1.5}[key]??1))};
const KEY='copperwing-strike.flightlog.v1';
const integer=(value,max=99999999)=>Math.max(0,Math.min(max,Math.floor(Number(value)||0)));
export function loadPilot(){
  let raw={};try{raw=JSON.parse(localStorage.getItem(KEY))||{}}catch{}
  const levels=Object.fromEntries(SYSTEMS.map(s=>[s.key,integer(raw.levels?.[s.key],6)]));
  const medals=MISSIONS.map((_,i)=>integer(raw.medals?.[i],7));
  const scores=MISSIONS.map((_,i)=>integer(raw.scores?.[i]));
  const volume=(n,d)=>Number.isFinite(n)?Math.max(0,Math.min(1,n)):d;
  return {stars:integer(raw.stars),unlocked:Math.min(MISSIONS.length,Math.max(1,integer(raw.unlocked,MISSIONS.length),medals.reduce((n,m,i)=>m&1?Math.max(n,i+2):n,1))),levels,medals,scores,
    best:integer(raw.best),bestTime:integer(raw.bestTime),music:volume(raw.music,.48),sfx:volume(raw.sfx,.72),muted:!!raw.muted};
}
export function savePilot(pilot){try{localStorage.setItem(KEY,JSON.stringify(pilot))}catch{}}
export const fmtTime=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
export const fmtScore=n=>Math.floor(n).toLocaleString('en-US');
export const num=n=>String(n).padStart(2,'0');
