'use strict';
// Regression: Cache Storage vNEXT is not fresh merely because its name is
// new. A still-fresh HTTP cache may supply an obsolete fsk.js to addAll().
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../web/sw.js'),'utf8');
const base='https://example.test/auduino/web/';
const assets=['./','./index.html','./fsk.js','./manifest.webmanifest','./legacy.html','./legacy.appcache'];
const online=new Map(assets.map(p=>[new URL(p,base).href,'CURRENT:'+p]));
const httpCache=new Map(assets.map(p=>[new URL(p,base).href,'OBSOLETE:'+p]));
const stores=new Map(),handlers={},requests=[];
function WorkerRequest(url,options){
 this.url=new URL(url,base).href;
 this.cache=(options&&options.cache)||'default';
}
const caches={
 async open(name){
  if(!stores.has(name))stores.set(name,new Map());
  return {async addAll(resources){
   for(const req of resources){
    const url=typeof req==='string'?new URL(req,base).href:req.url;
    const mode=typeof req==='string'?'default':req.cache;
    requests.push({url,mode});
    // HTTP-cache 'default' can return old assets while still fresh.
    const data=mode==='reload'?online.get(url):httpCache.get(url)||online.get(url);
    assert(data,'expected remote asset '+url);
    stores.get(name).set(url,data);
   }
  }};
 },
 keys:async()=>Array.from(stores.keys()),
 delete:async name=>stores.delete(name)
};
const self={
 registration:{scope:base},
 addEventListener(name,handler){handlers[name]=handler;},
 skipWaiting:async()=>{},
 clients:{claim:async()=>{}}
};
vm.runInNewContext(source,{URL,Request:WorkerRequest,Set,caches,self,fetch:async()=>{}});
(async()=>{
 let installed;
 handlers.install({waitUntil(p){installed=p;}});
 await installed;
 assert.equal(requests.length,6,'must install all shell assets');
 const current=Array.from(stores.entries()).find(([name])=>/^auduino-shell-v[0-9]+$/.test(name));
 assert(current,'release cache must exist');
 for(const asset of assets){
  const url=new URL(asset,base).href;
  assert.equal(current[1].get(url),online.get(url),
   'new offline release retained stale HTTP response for '+asset);
  assert.equal(requests.find(r=>r.url===url).mode,'reload',
   'new release must bypass HTTP cache for '+asset);
 }
 console.log('PASS: shell refresh bypasses stale HTTP responses before offline install');
})().catch(e=>{console.error(e);process.exitCode=1;});
