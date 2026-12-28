/* Auduino offline application shell. Bump version on every release. */
'use strict';
const CACHE_NAME='auduino-shell-v20';
const SHELL=['./','./index.html','./fsk.js','./manifest.webmanifest'];
const scope=new URL(self.registration.scope);
const shellPaths=new Set(SHELL.map(path=>new URL(path,scope).pathname));
self.addEventListener('install',event=>{
  // Cache Storage and the browser HTTP cache are different. An old, still-\n  // fresh HTTP response would otherwise be saved under the new release name.\n  // Explicit reload requests fetch the actual new bytes before offline install.\n  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(\n    SHELL.map(path=>new Request(new URL(path,scope).href,{cache:'reload'}))))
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
