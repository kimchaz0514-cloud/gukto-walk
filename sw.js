const C='gtj-shell-v1';
const SHELL=['./','index.html','style.css','app.js','manifest.webmanifest','icon-180.png','icon-192.png',
 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css','https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET') return;
  const shell=u.origin===location.origin||u.host==='cdnjs.cloudflare.com'||u.host==='cdn.jsdelivr.net';
  if(!shell) return; // 지도 타일·API는 항상 네트워크
  // 네트워크 우선, 실패 시 캐시 (업데이트가 바로 보이도록)
  e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r;}).catch(()=>caches.match(e.request)));
});
