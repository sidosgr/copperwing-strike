const PREFIX='copperwing-strike:'+new URL(self.registration.scope).pathname+':';
const CACHE=PREFIX+'flight-4';
const FILES=['./','./index.html','./style.css','./game.webmanifest','./js/app.js','./js/armament.js','./js/briefings.js','./js/sound.js','./js/flight.js','./js/campaign.js','./js/graphics.js','./js/models.js','./js/terrain.js','./vendor/three.module.js','./vendor/three.core.min.js','./assets/display.ttf','./assets/interface.ttf','./assets/title.webp','./assets/favicon.ico','./assets/apple-touch-icon.png','./assets/icon-192.png','./assets/icon-512.png','./assets/icon-maskable-512.png'];
const songs=['Final Boss Approach','Final Boss Engagement','Iron Sky Run','Neon Velocity','Neon Velocity Deep','Vector Asult','Sky Ace Protocol - Boss','Sky Strike Protocol','Sky Strike Protocol Fast'];
FILES.push(...songs.map(title=>'./assets-music/'+encodeURIComponent(title)+'.mp3'));
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const c=await caches.open(CACHE);
  await c.addAll(FILES.map(file=>new Request(new URL(file+(file.startsWith('./js/')||file.endsWith('.css')?'?r=4':''),self.registration.scope),{cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!event.request.url.startsWith(self.registration.scope))return;
  event.respondWith((async()=>{
    const c=await caches.open(CACHE);
    if(event.request.mode==='navigate')return (await c.match(new URL('./index.html',self.registration.scope)))||fetch(event.request);
    const cached=await c.match(event.request,{ignoreSearch:true});
    const range=event.request.headers.get('Range');
    if(cached&&range&&new URL(event.request.url).pathname.endsWith('.mp3')){
      const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m)return fetch(event.request);
      const blob=await cached.blob(),size=blob.size;
      const start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
      const end=m[1]&&m[2]?Math.min(size-1,Number(m[2])):size-1;
      if(start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
      return new Response(blob.slice(start,end+1),{status:206,headers:{'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Content-Range':'bytes '+start+'-'+end+'/'+size,'Content-Length':String(end-start+1)}});
    }
    return cached||fetch(event.request);
  })());
});