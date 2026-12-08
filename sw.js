const CACHE = 'meal-app-e8b862dfe75d';
const SHELL = ['./index.html','./manifest.webmanifest','./icons/app-192.png','./icons/app-512.png','./vendor/supabase.js'];
const PHOTOS = Array.from({length:14},(_,i)=>'./photos/'+String(i+1).padStart(2,'0')+'.jpg');
const NETWORK_WAIT = 2500; // 이 시간 안에 응답이 없으면 저장본을 먼저 보여줍니다.

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll(SHELL);
    await Promise.allSettled(PHOTOS.map(path=>cache.add(path)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('meal-app-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request=event.request,url=new URL(request.url),root=new URL('./',self.registration.scope);
  if(request.method!=='GET'||url.origin!==root.origin||!url.pathname.startsWith(root.pathname))return;
  const path='./'+url.pathname.slice(root.pathname.length);
  const isPage=request.mode==='navigate'&&(path==='./'||path==='./index.html');
  const isAsset=SHELL.includes(path)&&!isPage||PHOTOS.includes(path);
  // Auth requests, the meal API and third-party services are never cached.
  if(!isPage&&!isAsset)return;
  const key=new URL(isPage?'index.html':path,root).href;
  if(isAsset){
    event.respondWith((async()=>{
      const cache=await caches.open(CACHE),cached=await cache.match(key);
      if(cached)return cached;
      const response=await fetch(request);
      if(response.ok)await cache.put(key,response.clone()).catch(()=>{});
      return response;
    })());
    return;
  }
  const network=(async()=>{
    const response=await fetch(request,{cache:'no-cache'});
    if(response.ok&&!response.redirected)await (await caches.open(CACHE)).put(key,response.clone()).catch(()=>{});
    return response;
  })();
  event.waitUntil(network.catch(()=>{}));
  event.respondWith((async()=>{
    const cached=await (await caches.open(CACHE)).match(key);
    if(!cached)return network;
    const slow=new Promise(resolve=>setTimeout(()=>resolve(cached),NETWORK_WAIT));
    return Promise.race([network.then(r=>r.ok?r:cached,()=>cached),slow]);
  })());
});
