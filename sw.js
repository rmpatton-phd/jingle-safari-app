const CACHE='jingle-safari-alpha-0.1.30';
const FILES=['./','./index.html','./style.css','./core.js','./history.js','./planning.js','./catalog.js','./app.js','./provider.js','./map.js','./brand.js','./guide-audio.js','./guide-player.js','./navigation.js','./navigation-voice.js','./vehicle-cutout.webp','./garland.webp','./header-b4.webp','./jingle-lodge.webp','./icon.png','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(new URL(f,self.location.href),{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('jingle-safari-alpha-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==self.location.origin||!FILES.some(f=>new URL(f,self.location.href).pathname===u.pathname))return;
 e.respondWith(caches.open(CACHE).then(async c=>{try{return await fetch(e.request)}catch{const cached=await c.match(e.request,{ignoreSearch:true});return cached||Response.error()}}))
});





