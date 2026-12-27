'use strict';
// Exercise the real service worker with network disabled after installation.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../web/sw.js'),'utf8');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../web/manifest.webmanifest'),'utf8'));
const base='https://example.test/auduino/web/';
function makeWorker(failInstall=false){
  const listeners={},stores=new Map();
  let online=true,requests=0,activated=false,skipped=false;
  const caches={
    async open(name){
      if(!stores.has(name))stores.set(name,new Map());
      return {async addAll(assets){
        if(failInstall)throw Error('installation fetch failed');
        for(const asset of assets){
          if(!online)throw Error('offline');
          const url=new URL(asset,base).href;
          stores.get(name).set(url,{url});
        }
      }};
    },
    keys:async()=>Array.from(stores.keys()),
    delete:async name=>stores.delete(name),
    async match(req,opts){
      const wanted=new URL(req.url);
      for(const entries of stores.values())for(const [key,response] of entries){
        const found=new URL(key);
        if(found.origin===wanted.origin&&found.pathname===wanted.pathname&&
          (opts&&opts.ignoreSearch||found.search===wanted.search))return response;
      }
    }
  };
  const self={
    registration:{scope:base},
    addEventListener(name,fn){listeners[name]=fn;},
    skipWaiting:async()=>{skipped=true;},
    clients:{claim:async()=>{activated=true;}}
  };
  vm.runInNewContext(source,{URL,Set,caches,self,fetch:async req=>{
    requests++;
    if(!online)throw Error('network unavailable');
    return {url:req.url};
  }});
  return {
    stores,
    setOffline(){online=false;},
    get requests(){return requests;},
    get skipped(){return skipped;},
    get activated(){return activated;},
    async phase(name){
      let task;
      listeners[name]({waitUntil(p){task=p;}});
      assert(task,name+' must wait for completion');
      return task;
    },
    async get(relative,method='GET'){
      let response;
      const request={url:new URL(relative,base).href,method};
      listeners.fetch({request,respondWith(p){response=p;}});
      return response===undefined?null:response;
    }
  };
}
(async()=>{
  assert.equal(manifest.start_url,'./index.html');
  assert.equal(manifest.scope,'./');
  assert.equal(manifest.display,'standalone');
  const worker=makeWorker();
  await worker.phase('install');
  assert(worker.skipped,'worker must activate only after complete caching');
  assert.equal(Array.from(worker.stores.values())[0].size,4);
  worker.stores.set('auduino-shell-obsolete',new Map());
  worker.stores.set('unrelated-app',new Map());
  await worker.phase('activate');
  assert(worker.activated);
  assert(!worker.stores.has('auduino-shell-obsolete'));
  assert(worker.stores.has('unrelated-app'));
  worker.setOffline();
  for(const url of ['./','./index.html','./fsk.js','./manifest.webmanifest','./index.html?x=1']){
    const result=await worker.get(url);
    assert(result,'must intercept '+url);
    assert((await result).url.startsWith(base),'offline result '+url);
  }
  assert.equal(worker.requests,0,'offline shell must make zero network calls');
  assert.equal(await worker.get('../unrelated.html'),null);
  assert.equal(await worker.get('https://elsewhere.test/auduino/web/index.html'),null);
  assert.equal(await worker.get('./fsk.js','POST'),null);
  console.log('PASS: offline installed app, zero-network loading, safe fetch scope');
  const failed=makeWorker(true);
  await assert.rejects(failed.phase('install'),/installation fetch failed/);
  assert(!failed.skipped,'incomplete installation must not claim ready');
  console.log('PASS: failed cache installation does not activate');
  const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
  assert.match(html,/rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html,/serviceWorker\.register\('\.\/sw\.js'\)/);
  assert.match(html,/navigator\.serviceWorker\.ready/);
  assert.match(html,/id="offline"/);
  assert.match(html,/<script src="fsk\.js"><\/script>/);
  console.log('PASS: real UI registers complete offline shell');
})().catch(e=>{console.error(e);process.exitCode=1});
