const APP_VERSION = "2026-12-30.2";
const PREFIX = "fire-bros-";
const CACHE = PREFIX + APP_VERSION;
const ASSETS = [
  "./", "./index.html", "./stops.json", "./manifest.webmanifest", "./version.json",
  "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png",
  "./qr-zelle.png", "./qr-venmo.png"
];
let sequence=0;
const cleanURL = value => {
 const u=new URL(value,self.registration.scope);
 const scope=new URL(self.registration.scope);
 if(u.pathname===scope.pathname)return new URL("./index.html",scope).href;
 return new URL(u.pathname,u.origin).href;
};
async function network(value,timeout=8000){
 const u=new URL(cleanURL(value));
 u.searchParams.set("v",APP_VERSION);
 u.searchParams.set("_",Date.now()+"-"+(++sequence));
 const controller=new AbortController();
 const timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(u.href,{cache:"no-store",credentials:"same-origin",signal:controller.signal});
  // Read the body before clearing the timeout so a stalled download also falls back.
  const body=await response.arrayBuffer();
  if(response.redirected||response.ok||!response.ok){
   return new Response([204,205,304].includes(response.status)?null:body,{status:response.status,statusText:response.statusText,headers:response.headers});
  }
  return response;
 }finally{clearTimeout(timer);}
}
async function versionOf(response){
 const text=await response.clone().text();
 const m=text.match(/const APP_VERSION\s*=\s*["']([^"']+)["']/);
 return m?m[1]:null;
}
self.addEventListener("install",event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await Promise.all(ASSETS.filter(a=>a!=="./").map(async asset=>{
   const response=await network(asset,15000);
   if(!response.ok)throw new Error("Unable to cache "+asset);
   if(asset==="./index.html"){
    const v=await versionOf(response);
    if(v&&v<APP_VERSION)throw new Error("Stale app version");
   }
   await cache.put(cleanURL(asset),response);
  }));
  await self.skipWaiting();
 })());
});
self.addEventListener("activate",event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith(PREFIX)&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
  const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
  clients.forEach(client=>client.postMessage({type:"FIRE_BROS_VERSION",version:APP_VERSION}));
 })());
});
self.addEventListener("message",event=>{
 if(event.data&&event.data.type==="SKIP_WAITING")self.skipWaiting();
 if(event.data&&event.data.type==="GET_VERSION"&&event.source)event.source.postMessage({type:"FIRE_BROS_VERSION",version:APP_VERSION});
});
self.addEventListener("fetch",event=>{
 const req=event.request;
 if(req.method!=="GET")return;
 const url=new URL(req.url);
 const scope=new URL(self.registration.scope);
 if(url.origin===scope.origin&&url.pathname.startsWith(scope.pathname)){
  const target=req.mode==="navigate"?new URL("./index.html",scope).href:cleanURL(req.url);
  if(!ASSETS.some(a=>cleanURL(a)===target))return;
  // Version checks must reach the server; the page handles its own update checks.
  event.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   try{
    const response=await network(target);
    if(!response.ok)throw new Error("Server returned "+response.status);
    if(target===new URL("./index.html",scope).href){
     const incoming=await versionOf(response);
     const cached=await cache.match(target);
     if(incoming&&cached){
      const saved=await versionOf(cached);
      // A lagging server response must not replace a newer cached app.
      if(saved&&incoming<saved)return cached;
     }
    }
    await cache.put(target,response.clone()).catch(()=>{});
    return response;
   }catch(error){
    const cached=await cache.match(target);
    if(cached)return cached;
    const fallback=await caches.match(target);
    return fallback||Response.error();
   }
  })());
 }else if(url.hostname==="fonts.googleapis.com"||url.hostname==="fonts.gstatic.com"){
  event.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(req);
   if(cached)return cached;
   try{
    const response=await fetch(req);
    if(response.ok||response.type==="opaque")await cache.put(req,response.clone()).catch(()=>{});
    return response;
   }catch(error){return Response.error();}
  }));
 }
});
