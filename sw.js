'use strict';
const PREFIX='floor-board:'+self.registration.scope+':';
const CACHE=PREFIX+'v4';
const files=['./','./index.html','./sync-config.js','./sync.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'].map(p=>new URL(p,self.registration.scope).href);
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(files.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(!files.includes(url.origin+url.pathname))return;
  const known=url.origin+url.pathname;
  const recovery=()=>caches.open(CACHE).then(cache=>cache.match(known)).then(response=>response||Response.error());
  if(event.request.mode==='navigate'||known.endsWith('.js'))event.respondWith(fetch(event.request).catch(recovery));
  else event.respondWith(recovery().then(response=>response.type==='error'?fetch(event.request):response));
});
