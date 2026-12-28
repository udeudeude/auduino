/* Auduino offline application shell. Bump version on every release. */
'use strict';
const CACHE_NAME='auduino-shell-v25';
const SHELL=['./','./index.html','./fsk.js','./manifest.webmanifest','./legacy.html','./legacy.appcache'];
const scope=new URL(self.registration.scope);
const shellPaths=new Set(SHELL.map(path=>new URL(path,scope).pathname));
self.addEventListener('install',event=>{
  // Cache Storage and the browser HTTP cache are different. An old, still-
  // fresh HTTP response would otherwise be saved under the new release name.
  // Explicit reload requests fetch the actual new bytes before offline install.
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(
    SHELL.map(path=>new Request(new URL(path,scope).href,{cache:'reload'}))))
    .then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys
    .filter(key=>key.startsWith('auduino-shell-')&&key!==CACHE_NAME)
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==scope.origin||!shellPaths.has(url.pathname))return;
  // Cache first: never block packet control on a failed network.
  // Browser SW updates activate a new versioned cache after installation.
  // CacheStorage.match searches ALL origin caches, including those owned by
  // other workers or leftover older releases. Never mix transmitter versions.
  event.respondWith(caches.open(CACHE_NAME)
    .then(cache=>cache.match(request,{ignoreSearch:true}))
    .then(cached=>cached||fetch(request)));
});

// Cache presence does not establish which worker will serve the next offline
// navigation. The page asks the ACTIVE worker for its live release identity;
// an obsolete worker cannot certify a newer cache created by a waiting one.
self.addEventListener('message',event=>{
  if(!event.data||event.data.type!=='auduino-version-request'||
     typeof event.data.id!=='string'||!event.source||
     typeof event.source.postMessage!=='function')return;
  // Reply directly to the requesting client rather than transferring a
  // MessageChannel port. Early iOS 11.3 WebKit had transferred-port bugs.
  event.source.postMessage({type:'auduino-version-response',
    id:event.data.id,cache:CACHE_NAME});
});
