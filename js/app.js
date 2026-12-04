import {MISSIONS,SYSTEMS,upgradeCost,loadPilot,savePilot,fmtTime,fmtScore,num} from './campaign.js';
import {BRIEFINGS} from './briefings.js';
import {rankThresholds} from './armament.js';
import {Flight} from './flight.js';
import {FlightAudio} from './sound.js';
const $=id=>document.getElementById(id);
const icon=name=>'<svg class="ic" aria-hidden="true"><use href="#i-'+name+'"></use></svg>';
const button=(action,label,symbol,cls='alloy')=>'<button class="action '+cls+'" data-do="'+action+'">'+(symbol?icon(symbol):'')+label+'</button>';
$('studio-email').textContent='info@sidos.gr';$('studio-email').href='mailto:info@sidos.gr';
const pilot=loadPilot(),audio=new FlightAudio(pilot),dialog=$('dialog'),canvas=$('game-canvas');
const screens=['home','campaign','hangar','flight','result'],keys=new Set();
let screen='home',selected=pilot.unlocked-1,game=null,gfx=null,gfxPromise=null,paused=false,requestId=0;
let previousFrame=0,acc=0,banked=0,noticeUntil=0,lastHud=-1,lastSaved=0,drag=null,dialogType='',installEvent=null,offlineReady=location.protocol==='file:';
let toastTimer,frameHandle=0,resizeTimer,savePending=false;
const coarse=()=>matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const medalNames=['Mission clear','Pilot rescue','Flawless hull'];
function medals(bits){return medalNames.map((name,i)=>'<span class="medal '+(bits&(1<<i)?'earned':'')+'">'+(bits&(1<<i)?'✓ ':'')+name+'</span>').join('')}
function toast(message){const e=$('toast');e.textContent=message;e.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>e.classList.remove('show'),3000)}
function store(){savePilot(pilot);savePending=false}
function bank(){if(game&&game.stars>banked){pilot.stars+=game.stars-banked;banked=game.stars;savePending=true}}
function recordEndless(){if(game?.mode==='endless'){
  const score=Math.floor(game.score),time=Math.floor(game.t);
  if(score>pilot.best||time>pilot.bestTime)savePending=true;
  pilot.best=Math.max(pilot.best,score);pilot.bestTime=Math.max(pilot.bestTime,time);
}}
function show(name){
  requestId++;screen=name;for(const s of screens)$(s).hidden=s!==name;
  if(dialog.open)dialog.close();dialogType='';keys.clear();drag=null;acc=0;previousFrame=0;
  audio.mode=name==='flight'?'flight':'menu';if(name==='home')drawHome();
  $(name).scrollTop=0;schedule();
}
function drawHome(){
  $('home-missions').textContent=pilot.medals.filter(v=>v&1).length+' / '+MISSIONS.length;
  $('home-stars').textContent=fmtScore(pilot.stars);$('home-best').textContent=fmtScore(pilot.best);
  const m=MISSIONS[pilot.unlocked-1];$('next-copy').innerHTML='Next sortie <strong>'+num(m.index+1)+' · '+m.name+'</strong>';
  [...document.querySelectorAll('[data-do=sound]')].forEach(b=>{b.innerHTML=icon(pilot.muted?'mute':'sound');b.setAttribute('aria-label',pilot.muted?'Unmute audio':'Mute audio')});
  document.querySelector('.full').disabled=!document.documentElement.requestFullscreen&&!document.fullscreenEnabled;
  const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  document.querySelector('.install').hidden=!!installed;
}
function mapDraw(){
  if(screen!=='campaign')return;const c=$('map'),rect=c.getBoundingClientRect();if(!rect.width)return;
  const d=Math.min(devicePixelRatio||1,2);c.width=Math.round(rect.width*d);c.height=Math.round(rect.height*d);
  const ctx=c.getContext('2d');ctx.scale(d,d);const w=rect.width,h=rect.height,m=MISSIONS[selected];
  ctx.fillStyle='#143338';ctx.fillRect(0,0,w,h);const top=(x,band)=>h*(.26+.1*Math.sin(x*.013+selected)+.11*Math.cos(x*.022+1.4*selected)+.045*Math.sin(x*.068)+band*.058);
  for(let i=0;i<5;i++){
    ctx.beginPath();ctx.moveTo(0,0);for(let x=0;x<=w+4;x+=4)ctx.lineTo(x,top(x,4-i));ctx.lineTo(w,0);ctx.closePath();
    ctx.fillStyle=['#39645f','#325954','#2d514b','#294b46','#284540'][i];ctx.fill();ctx.strokeStyle='#66948666';ctx.lineWidth=1;ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,h);for(let x=0;x<=w+4;x+=4)ctx.lineTo(x,h-top(w-x+43,4-i)*.86);ctx.lineTo(w,h);ctx.closePath();ctx.fill();ctx.stroke();
  }
  ctx.strokeStyle='#a8c5b92b';ctx.lineWidth=.6;ctx.beginPath();for(let x=16;x<w;x+=27){ctx.moveTo(x,0);ctx.lineTo(x,h)}for(let y=12;y<h;y+=27){ctx.moveTo(0,y);ctx.lineTo(w,y)}ctx.stroke();
  const pts=[[.13,.70],[.31,.46],[.48,.56],[.64,.37],[.83,.52]];
  ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x*w,y*h):ctx.moveTo(x*w,y*h));ctx.setLineDash([5,5]);ctx.strokeStyle='#fac377';ctx.lineWidth=1.6;ctx.stroke();ctx.setLineDash([]);
  for(let i=0;i<pts.length;i++){const [x,y]=pts[i];ctx.beginPath();ctx.arc(x*w,y*h,i===4?8:3,0,Math.PI*2);ctx.fillStyle=i===4?'#193c40':'#ffbc5d';ctx.fill();ctx.strokeStyle='#ffd08a';ctx.stroke()}
  ctx.fillStyle='#c9dbd3';ctx.font='11px Consolas,monospace';ctx.fillText('FLIGHT PATH   /   '+num(selected+1),14,h-12);
}
function drawCampaign(){
  const m=MISSIONS[selected];
  $('mission-list').innerHTML=MISSIONS.map((x,i)=>'<button class="mission-row '+(i===selected?'selected':'')+'" data-mission="'+i+'" '+(i>=pilot.unlocked?'disabled':'')+' aria-label="Mission '+(i+1)+', '+x.name+(i>=pilot.unlocked?', locked':'')+'"><span>'+num(i+1)+'</span><span>'+x.name+'</span>'+(i>=pilot.unlocked?icon('lock'):pilot.medals[i]&1?icon('check'):'')+'</button>').join('');
  $('region').textContent=m.region;$('mission-title').textContent=m.name;const brief=BRIEFINGS[selected];$('mission-brief').innerHTML=['objective','intel','tactic'].map(key=>'<span class="intel-line"><b>'+key+'</b> '+brief[key]+'</span>').join('');$('mission-boss').textContent=m.boss;
  $('mission-medals').innerHTML=medals(pilot.medals[selected]);requestAnimationFrame(mapDraw);
}
async function graphics(){
  if(gfx)return gfx;if(!gfxPromise)gfxPromise=import('./graphics.js').then(({Graphics})=>gfx=new Graphics(canvas)).catch(e=>{gfxPromise=null;throw e});
  return gfxPromise;
}
function drawSystems(){
  $('hangar-stars').textContent=fmtScore(pilot.stars);
  $('systems').innerHTML=SYSTEMS.map(s=>{const n=pilot.levels[s.key],cost=upgradeCost(n,s.key),locked=s.requires&&!pilot.levels[s.requires];
    const pips='<span class="ranks" aria-label="Level '+n+' of 6">'+[0,1,2,3,4,5].map(i=>'<i class="'+(i<n?'on':'')+'"></i>').join('')+'</span>';
    return '<div class="system"><strong>'+s.name+pips+'</strong><p>'+(locked?'Install the escort drone first. ': '')+s.desc+'</p><button class="buy" data-buy="'+s.key+'" '+(locked||pilot.stars<cost?'disabled':'')+' aria-label="Upgrade '+s.name+(n<6?' for '+cost+' stars':' fully upgraded')+'">'+(n<6?icon('star')+' '+cost:'MAX')+'</button></div>'
  }).join('');
}
async function openHangar(){
  show('hangar');drawSystems();const token=requestId;
  try{const v=await graphics();if(token!==requestId)return;$('preview-frame').append(canvas);v.showHangar(pilot.levels);schedule()}
  catch(e){if(token===requestId)displayGraphicsError(e)}
}
function displayGraphicsError(e){
  console.error(e);show('home');openDialog('error','<h2>3D unavailable</h2><p class="dialog-copy">The graphics engine could not start. Enable hardware acceleration or open the game in a WebGL 2 capable browser.</p>'+button('close','Back to menu','back'));
}
async function start(mode,index){
  if(game&&screen==='flight'&&game.status==='flying'){bank();recordEndless();store()}
  show('flight');game=null;paused=false;$('flight-frame').append(canvas);$('notice').classList.remove('show');$('boss-bar').hidden=true;
  $('control-tip').hidden=false;$('control-tip').textContent='Preparing flight…';
  const token=requestId;
  try{const v=await graphics();if(token!==requestId)return;
    audio.approaching=false;audio.stage=index;game=new Flight(mode,index,pilot.levels);banked=0;lastSaved=0;lastHud=-1;
    v.start(game);v.draw(game,0);previousFrame=0;acc=0;noticeUntil=0;
    $('control-tip').textContent=coarse()?'Drag anywhere to fly · Weapons fire automatically':'WASD / arrows to fly · Space for shield · B for bomb';
    if(document.hidden)setPause();else {audio.mode='flight';schedule()}updateHud();
  }catch(e){if(token===requestId)displayGraphicsError(e)}
}
function updateHud(){
  if(!game)return;const g=game,p=g.p;
  const hull=Array.from({length:p.maxHp},(_,i)=>'<i class="'+(i<p.hp?'on':'')+'"></i>').join('');
  if($('hull').dataset.value!==p.hp+'/'+p.maxHp){$('hull').innerHTML=hull;$('hull').dataset.value=p.hp+'/'+p.maxHp;$('hull').setAttribute('aria-label',p.hp+' hull points remaining')}
  $('score').textContent=String(g.score).padStart(6,'0');$('run-stars').textContent=g.stars;$('run-clock').textContent=fmtTime(g.t);
  $('run-mode').textContent=g.mode==='endless'?'ENDLESS · '+num(g.cycle+1):'MISSION '+num(g.index+1)+' / '+MISSIONS.length;
  $('flight-record').textContent=(g.hits?'Hull hit':'◆ Flawless')+' · Boost '+g.rank+(g.rank<rankThresholds.length?' · '+g.rankKills+'/'+rankThresholds[g.rank]+' kills':' · MAX');
  $('flight-record').classList.toggle('clean',!g.hits);
  if(gfx?.environment?.nightVision(g.distance)>.45)$('run-mode').textContent+=' · NV';
  $('shield-btn').disabled=p.cooldown>0;$('shield-label').textContent=p.shield>0?'ACTIVE':p.cooldown>0?Math.ceil(p.cooldown)+'s':'SHIELD';
  $('bomb-btn').disabled=!p.bombs;$('bomb-label').textContent='BOMB ×'+p.bombs;
  const boss=g.boss&&!g.boss.dead?g.boss:null;$('boss-bar').hidden=!boss;
  if(boss){$('boss-label').textContent=MISSIONS[g.index].boss.toUpperCase();$('boss-hp').style.width=(boss.hp/boss.maxHp*100)+'%'}
  $('control-tip').hidden=g.t>6.4;$('notice').classList.toggle('show',g.t<noticeUntil);
}
function events(){
  for(const e of game.events){if(e.type==='notice'){
    $('notice').querySelector('small').textContent=e.small;$('notice').querySelector('strong').textContent=e.title;noticeUntil=game.t+2.35;
  }else if(e.type==='sector'){audio.approaching=false;audio.stage=game.index;audio.mode='flight'}else{audio.play(e.type);gfx.effects(e);if(e.type==='boss')audio.mode='boss'}}
  game.events.length=0;
}
function endRun(aborted=false){
  if(!game)return;bank();recordEndless();const g=game,won=g.status==='victory';
  let bits=0;if(won&&g.mode==='campaign'){bits=1|(g.rescues?2:0)|(g.hits===0?4:0);
    pilot.medals[g.index]|=bits;pilot.unlocked=Math.max(pilot.unlocked,Math.min(MISSIONS.length,g.index+2));pilot.scores[g.index]=Math.max(pilot.scores[g.index],g.score);}
  store();paused=false;if(aborted){game=null;show('home');return}
  show('result');$('result-kicker').textContent=g.mode==='endless'?'ENDLESS ARCADE':'MISSION '+num(g.index+1)+' / '+MISSIONS.length;
  $('result-title').textContent=won?(g.index===MISSIONS.length-1?'Campaign clear':'Mission clear'):'Sortie ended';
  $('result-place').textContent=MISSIONS[g.index].name+(won?' · '+MISSIONS[g.index].boss+' destroyed':' · '+fmtTime(g.t)+' in flight');
  $('result-stats').innerHTML=[['SCORE',fmtScore(g.score)],['STARS','+'+g.stars],['RESCUES',g.rescues]].map(([k,v])=>'<div><small>'+k+'</small><strong>'+v+'</strong></div>').join('');
  $('result-medals').innerHTML=(won?medals(bits):'')+'<span class="medal">Sites destroyed '+g.sites+'</span>'+(g.flawlessBonus?'<span class="medal earned">Flawless +'+g.flawlessBonus+' stars</span>':'')+(g.medBonus?'<span class="medal earned">Full-hull supplies +'+g.medBonus+' stars</span>':'');
  $('result-actions').innerHTML=(won&&g.index<MISSIONS.length-1?button('next','Next mission','play','primary'):button('retry',won?'Fly again':'Retry sortie','play','primary'))+button('hangar','Aircraft hangar','wrench')+button('home','Main menu','back');
}
function openDialog(type,html){
  dialogType=type;$('dialog-body').innerHTML=html;if(!dialog.open)dialog.showModal();
}
function setPause(){
  if(screen!=='flight'||!game||paused||game.status!=='flying')return;
  paused=true;keys.clear();drag=null;bank();recordEndless();store();acc=0;audio.mode='paused';previousFrame=0;
  openDialog('pause','<h2>Flight paused</h2><p class="dialog-copy">'+MISSIONS[game.index].name+' · '+fmtTime(game.t)+'</p><div class="stack">'+button('resume','Resume flight','play','primary')+button('settings','Settings & controls','settings')+button('abandon','End sortie','back')+'</div>');
}
function resume(){if(!paused)return;paused=false;dialogType='';dialog.close();previousFrame=0;acc=0;audio.mode=game?.boss?'boss':'flight';audio.wake();schedule()}
function closeDialog(){if(dialogType==='pause')return resume();if(paused){dialog.close();paused=false;setPause();return}dialog.close();dialogType=''}
function settings(){
  const install=matchMedia('(display-mode: standalone)').matches||navigator.standalone;
  openDialog('settings','<h2>Settings</h2><label class="setting-row">Music <input type="range" id="music" min="0" max="100" value="'+Math.round(pilot.music*100)+'"></label><label class="setting-row">Sound effects <input type="range" id="sfx" min="0" max="100" value="'+Math.round(pilot.sfx*100)+'"></label><h3>Flight controls</h3><p class="key-help">Drag anywhere to steer. Your guns fire automatically. Tap the shield or bomb during combat.<br>Keyboard: WASD or arrows to move, Space for shield, B for bomb, Esc to pause.</p><h3>Credits</h3><p class="dialog-copy">Game by Sidos - <a href="mailto:info@sidos.gr">info@sidos.gr</a><br>Original AI-made scores by Sidos.</p><h3>Offline play</h3><p class="dialog-copy" id="offline-status">'+offlineText()+'</p>'+(install?'':button('install','Install game','down')));
}
function offlineText(){return offlineReady?'Ready offline. All fifteen missions and Endless Arcade are stored on this device.':'Open the game online to download the offline files.'}
function schedule(){if(!frameHandle&&!document.hidden)frameHandle=requestAnimationFrame(loop)}
function loop(now){
  frameHandle=0;if(document.hidden)return;
  if(screen==='hangar'&&gfx?.active==='hangar'){gfx.drawHangar(now/1000);schedule();return}
  if(screen!=='flight'||!gfx||!game||paused)return;
  const raw=previousFrame?(now-previousFrame)/1000:0;previousFrame=now;gfx.adapt(raw);acc+=Math.min(.1,raw);const dt=1/60;
  while(acc>=dt&&game.status==='flying'){
    let x=Number(keys.has('arrowright')||keys.has('d'))-Number(keys.has('arrowleft')||keys.has('a'));
    let z=Number(keys.has('arrowdown')||keys.has('s'))-Number(keys.has('arrowup')||keys.has('w'));
    if(x||z){const k=8.65*dt/Math.hypot(x,z);game.target(game.p.x+x*k,game.p.z+z*k)}
    game.step(dt);events();acc-=dt;
  }
  if(game.events.length)events();audio.approaching=!!game.boss||game.stageT+game.lead>=game.duration-60;audio.engine(game.p.bank,game.status==='flying');bank();if(savePending&&game.t-lastSaved>=2){store();lastSaved=game.t}
  gfx.draw(game,Math.min(raw,.10));if(game.t-lastHud>.075){updateHud();lastHud=game.t}
  if(game.status!=='flying')endRun();else schedule();
}
async function install(){
  if(location.protocol==='file:'){
    openDialog('install','<h2>Install game</h2><p class="dialog-copy">This local edition already plays offline. Open the hosted edition to install Copperwing Strike as an app.</p><a class="action primary" href="https://sidos.gr/skyforceclone/">Open hosted game</a>');return;
  }
  if(installEvent){const e=installEvent;installEvent=null;await e.prompt();await e.userChoice;return}
  const ios=/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  openDialog('install','<h2>Install game</h2><p class="dialog-copy">'+(ios?'In Safari, open Share, select Add to Home Screen, then tap Add.':'Open your browser menu and choose Install app or Add to Home screen. In desktop Chrome or Edge, you can also use the install icon in the address bar.')+'</p><p class="dialog-copy" id="offline-status">'+offlineText()+'</p>');
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;audio.wake();const a=b.dataset.do;
  if(a!=='shield'&&a!=='bomb')audio.play('ui');
  if(b.dataset.mission!==undefined){selected=+b.dataset.mission;drawCampaign();return}
  if(b.dataset.buy){const key=b.dataset.buy,n=pilot.levels[key],cost=upgradeCost(n,key);
    if(pilot.stars>=cost){pilot.stars-=cost;pilot.levels[key]++;store();drawSystems();gfx?.showHangar(pilot.levels);audio.play('upgrade')}return}
  switch(a){
    case 'home':game=null;show('home');break;
    case 'campaign':selected=pilot.unlocked-1;show('campaign');drawCampaign();requestAnimationFrame(()=>document.querySelector('.mission-row.selected')?.scrollIntoView({block:'nearest',inline:'nearest'}));break;
    case 'launch':await start('campaign',selected);break;
    case 'endless':await start('endless',0);break;
    case 'next':selected=Math.min(MISSIONS.length-1,game.index+1);show('campaign');drawCampaign();break;
    case 'retry':await start(game.mode,game.mode==='endless'?0:game.index);break;
    case 'hangar':await openHangar();break;
    case 'sound':pilot.muted=!pilot.muted;audio.apply();store();drawHome();break;
    case 'settings':settings();break;case 'install':await install();break;
    case 'pause':setPause();break;case 'resume':resume();break;case 'close':closeDialog();break;
    case 'abandon':openDialog('abandon','<h2>End this sortie?</h2><p class="dialog-copy">Collected stars are banked. Your next sortie starts from the beginning.</p><div class="stack">'+button('resume','Keep flying','play','primary')+button('leave','End sortie','back')+'</div>');break;
    case 'leave':endRun(true);break;
    case 'shield':if(!paused)game?.shield();break;case 'bomb':if(!paused)game?.bomb();break;
    case 'full':try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Fullscreen is unavailable in this browser.')}break;
  }
});
canvas.addEventListener('webglcontextlost',()=>{setPause();toast('Graphics paused while the browser restores the display.')});
canvas.addEventListener('webglcontextrestored',()=>{if(gfx)gfx.forceSize=true;schedule()});
document.addEventListener('input',e=>{if(e.target.id==='sfx'||e.target.id==='music'){pilot[e.target.id]=+e.target.value/100;audio.apply();store()}});
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
canvas.addEventListener('pointerdown',e=>{if(screen!=='flight'||paused||!game||drag)return;canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};e.preventDefault()});
canvas.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId||!game||paused)return;
  const kx=gfx.halfW*2/gfx.w*1.24,kz=gfx.halfH*2/gfx.h*1.24;
  game.target(game.p.tx+(e.clientX-drag.x)*kx,game.p.tz+(e.clientY-drag.y)*kz);drag.x=e.clientX;drag.y=e.clientY;});
for(const ev of ['pointerup','lostpointercapture','pointercancel'])canvas.addEventListener(ev,e=>{if(drag?.id===e.pointerId)drag=null});
window.addEventListener('keydown',e=>{if(dialog.open||screen!=='flight'||!game)return;const k=e.key.toLowerCase();
  if(['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d',' ','b','escape','p'].includes(k)){e.preventDefault();keys.add(k);if(e.repeat)return;if(k===' ')game.shield();if(k==='b')game.bomb();if(k==='escape'||k==='p')setPause()}});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));window.addEventListener('blur',()=>{keys.clear();setPause()});
document.addEventListener('visibilitychange',()=>{if(document.hidden){setPause();if(frameHandle)cancelAnimationFrame(frameHandle);frameHandle=0;}else{previousFrame=0;schedule()}});
window.addEventListener('pagehide',()=>{bank();recordEndless();if(savePending)store()});
window.addEventListener('resize',()=>{drag=null;if(gfx)gfx.forceSize=true;clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{mapDraw();if(screen==='flight'&&paused&&game)gfx?.draw(game,0)},70)});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e});
window.addEventListener('appinstalled',()=>{installEvent=null;drawHome();toast('Copperwing Strike installed.')});
if('serviceWorker' in navigator && window.isSecureContext && location.protocol!=='file:'){
  (async()=>{try{await navigator.serviceWorker.register('./sw.js?r=4',{scope:'./'});await navigator.serviceWorker.ready;
    offlineReady=true;const el=$('offline-status');if(el)el.textContent=offlineText();
  }catch(e){console.warn('Offline download unavailable',e)}})();
}
drawHome();
