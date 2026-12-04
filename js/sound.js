const clamp=v=>Math.max(.0001,v);
const tracks=['Iron Sky Run','Neon Velocity','Vector Asult','Sky Strike Protocol','Neon Velocity Deep','Sky Strike Protocol Fast'];
const bossTracks=['Final Boss Approach','Sky Ace Protocol - Boss','Final Boss Engagement'];
const fadeSeconds=4;
export class FlightAudio {
  constructor(pilot){this.pilot=pilot;this.mode='menu';this.stage=0;this.song='';this.pendingPlay=false;this.lastTry=0;this.lastFx={};}
  async wake(){try{
    if(!this.ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      this.ctx=new Audio();this.master=this.ctx.createGain();this.music=this.ctx.createGain();this.fx=this.ctx.createGain();
      const comp=this.ctx.createDynamicsCompressor();this.music.connect(this.master);this.fx.connect(this.master);this.master.connect(comp);comp.connect(this.ctx.destination);
      this.noise=this.ctx.createBuffer(1,this.ctx.sampleRate*.65,this.ctx.sampleRate);const buf=this.noise.getChannelData(0);
      for(let i=0;i<buf.length;i++)buf[i]=Math.random()*2-1;
      this.motor=this.ctx.createOscillator();this.motor.type='triangle';this.motor.frequency.value=58;
      this.motorLevel=this.ctx.createGain();this.motorLevel.gain.value=0;this.motor.connect(this.motorLevel);this.motorLevel.connect(this.fx);this.motor.start();
      this.decks=[0,1].map(()=>{
        const media=new window.Audio(),gain=this.ctx.createGain();
        this.ctx.createMediaElementSource(media).connect(gain);gain.connect(this.music);gain.gain.value=0;
        return {media,gain,title:'',pool:''};
      });
      this.active=0;this.mix=1;this.cursor={flight:0,boss:0,menu:4};
      try{const saved=JSON.parse(localStorage.getItem('copperwing.playlist')||'{}');
        for(const key of ['flight','boss'])if(Number.isSafeInteger(saved[key])&&saved[key]>=0)this.cursor[key]=saved[key];
      }catch{}
      this.apply();this.timer=setInterval(()=>this.syncMusic(),180);
    }
    if(this.ctx.state==='suspended')await this.ctx.resume();this.syncMusic();
  }catch{}}
  apply(){if(!this.ctx)return;const t=this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.pilot.muted?0:.68,t,.025);
    this.music.gain.setTargetAtTime(this.pilot.music*.47,t,.04);this.fx.gain.setTargetAtTime(this.pilot.sfx*.63,t,.04);}
  tone(f,t,len,gain,wave,out,end=f){
    const c=this.ctx,o=c.createOscillator(),v=c.createGain();o.type=wave;
    o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(18,end),t+len);
    v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(clamp(gain),t+.009);v.gain.exponentialRampToValueAtTime(.0001,t+len);
    o.connect(v);v.connect(out);o.start(t);o.stop(t+len+.015);o.onended=()=>{o.disconnect();v.disconnect()};}
  burst(t,len,gain,cut,out){
    const c=this.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),v=c.createGain();s.buffer=this.noise;
    f.type='lowpass';f.frequency.setValueAtTime(cut,t);f.frequency.exponentialRampToValueAtTime(120,t+len);
    v.gain.setValueAtTime(gain,t);v.gain.exponentialRampToValueAtTime(.0001,t+len);
    s.connect(f);f.connect(v);v.connect(out);s.start(t);s.stop(t+len);s.onended=()=>{s.disconnect();f.disconnect();v.disconnect()};}
  play(name){if(!this.ctx||this.ctx.state!=='running'||this.pilot.muted||!this.pilot.sfx)return;
    const t=this.ctx.currentTime;if(t-(this.lastFx[name]??-1)<(name==='pickup'?.09:.048))return;this.lastFx[name]=t;
    const tone=(a,b,d,v,w='triangle')=>this.tone(a,t,d,v,w,this.fx,b);
    switch(name){
      case 'shot':tone(310,74,.063,.055,'sawtooth');break;
      case 'explosion':this.burst(t,.36,.38,2100,this.fx);tone(98,27,.3,.22);break;
      case 'bomb':this.burst(t,.64,.6,4300,this.fx);tone(146,23,.61,.42);break;
      case 'pickup':tone(860,1310,.11,.105,'sine');break;
      case 'hurt':this.burst(t,.26,.32,1400,this.fx);tone(170,45,.27,.3,'sawtooth');break;
      case 'shield':tone(190,715,.43,.14,'sine');break;
      case 'charge':tone(155,360,.6,.09,'triangle');break;
      case 'boss':tone(290,175,.65,.18,'sawtooth');break;
      case 'ui':tone(470,650,.085,.13,'sine');break;
      case 'upgrade':[0,4,7,12].forEach((n,i)=>this.tone(330*2**(n/12),t+i*.06,.25,.16,'triangle',this.fx));break;
    }}
  engine(bank,active){if(!this.motor)return;const t=this.ctx.currentTime;this.motor.frequency.setTargetAtTime(56+Math.abs(bank)*21,t,.15);this.motorLevel.gain.setTargetAtTime(active?.045:0,t,.10)}
  showSong(song){const label=document.getElementById('now-playing');if(label){label.textContent=song?'♫  '+song+'  ·  Sidos':'';label.hidden=!song}}
  syncMusic(){
    if(!this.decks)return;
    const time=this.ctx.currentTime,dt=Math.min(.35,time-(this.lastMix??time));this.lastMix=time;
    const silent=document.hidden||this.mode==='paused'||this.pilot.muted||!this.pilot.music;
    if(this.mode!=='flight'&&this.mode!=='boss'||document.hidden)this.motorLevel.gain.setTargetAtTime(0,time,.05);
    if(silent){for(const d of this.decks)d.media.pause();this.showSong('');return}
    const pool=this.mode==='boss'||(this.mode==='flight'&&this.approaching)?'boss':this.mode==='menu'?'menu':'flight';
    let current=this.decks[this.active],old=this.decks[1-this.active];
    const remaining=current.media.duration-current.media.currentTime;
    if(!current.title||current.pool!==pool||(this.mix>=1&&(remaining<=fadeSeconds+.2||current.media.ended))){
      const list=pool==='boss'?bossTracks:tracks,index=this.cursor[pool]++%list.length;
      let title=list[index];if(title===current.title){title=list[this.cursor[pool]++%list.length]}
      try{localStorage.setItem('copperwing.playlist',JSON.stringify(this.cursor))}catch{}
      old.media.pause();old.title=title;old.pool=pool;old.media.src=window.copperwingScores?.[title]||'./assets-music/'+encodeURIComponent(title)+'.mp3';
      old.gain.gain.cancelScheduledValues(time);old.gain.gain.value=0;
      this.active=1-this.active;[current,old]=[old,current];this.mix=old.title?0:1;
    }
    const play=d=>{if(d.media.paused&&!d.media.ended&&!d.waiting){d.waiting=true;d.media.play().catch(()=>{}).finally(()=>d.waiting=false)}};
    play(current);if(this.mix<1&&old.title)play(old);
    if(!current.media.paused&&current.media.readyState>=2){
      this.mix=Math.min(1,this.mix+dt/fadeSeconds);this.showSong(current.title);
    }
    current.gain.gain.setTargetAtTime(Math.sin(this.mix*Math.PI/2),time,.08);
    old.gain.gain.setTargetAtTime(Math.cos(this.mix*Math.PI/2),time,.08);
    if(this.mix===1)old.media.pause();
  }
}
