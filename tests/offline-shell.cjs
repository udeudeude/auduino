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
      return {async match(req,opts){
        const wanted=new URL(req.url);
        for(const [key,response] of stores.get(name)){
          const found=new URL(key);
          if(found.origin===wanted.origin&&found.pathname===wanted.pathname&&
             (opts&&opts.ignoreSearch||found.search===wanted.search))return response;
        }
      },async addAll(assets){
        if(failInstall)throw Error('installation fetch failed');
        for(const asset of assets){
          if(!online)throw Error('offline');
          if(typeof asset!=='string')assert.equal(asset.cache,'reload','install must bypass HTTP cache');
          const url=typeof asset==='string'?new URL(asset,base).href:asset.url;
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
  vm.runInNewContext(source,{URL,Request,Set,caches,self,fetch:async req=>{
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
    versionReply(data){
      const replies=[];
      assert.equal(typeof listeners.message,'function','worker must answer release identity');
      listeners.message({data,source:{postMessage(reply){replies.push(reply);}}});
      return replies;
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
  const version=source.match(/CACHE_NAME='(auduino-shell-v[0-9]+)'/);
  assert(version);
  const response=worker.versionReply({type:'auduino-version-request',id:'test-request'});
  assert.equal(response.length,1,'active worker sends one release identity');
  assert.equal(response[0].type,'auduino-version-response');
  assert.equal(response[0].id,'test-request');
  assert.equal(response[0].cache,version[1],
    'actual active worker must identify the exact release it serves');
  assert.deepEqual(worker.versionReply({type:'some-other-message'}),[],
    'unrelated messages cannot trigger offline release replies');
  assert.equal(Array.from(worker.stores.values())[0].size,6);
  worker.stores.set('auduino-shell-obsolete',new Map());
  worker.stores.set('unrelated-app',new Map());
  await worker.phase('activate');
  assert(worker.activated);
  assert(!worker.stores.has('auduino-shell-obsolete'));
  assert(worker.stores.has('unrelated-app'));
  worker.setOffline();
  for(const url of ['./','./index.html','./fsk.js','./manifest.webmanifest','./legacy.html','./legacy.appcache','./index.html?x=1']){
    const result=await worker.get(url);
    assert(result,'must intercept '+url);
    assert((await result).url.startsWith(base),'offline result '+url);
  }
  assert.equal(worker.requests,0,'offline shell must make zero network calls');

  // Attack: a different Cache Storage owner has the same URL cached with an
  // obsolete encoder. Global caches.match() searches other owners' caches.
  // The active worker must serve ONLY its own current-version cache.
  const current=Array.from(worker.stores.entries()).find(([name])=>
    /^auduino-shell-v[0-9]+$/.test(name));
  assert(current,'current release cache present');
  const [currentName,currentStore]=current;
  const encoderUrl=new URL('./fsk.js',base).href;
  const correct=currentStore.get(encoderUrl);
  assert(correct,'current encoder installed');
  const foreign=worker.stores.get('unrelated-app');
  foreign.set(encoderUrl,{url:'obsolete-foreign-encoder'});
  // Force the foreign cache to the front of Cache Storage enumeration.
  worker.stores.delete('unrelated-app');
  worker.stores.delete(currentName);
  worker.stores.set('unrelated-app',foreign);
  worker.stores.set(currentName,currentStore);
  assert.strictEqual(await worker.get('./fsk.js'),correct,
    'active worker must never serve another cache\'s obsolete encoder');
  // A damaged current cache must fail offline instead of silently taking
  // an unrelated cache's old file as a substitute.
  currentStore.delete(encoderUrl);
  await assert.rejects(worker.get('./fsk.js'),/network unavailable/,
    'missing current-version encoder must fail, not accept a stale fallback');
  currentStore.set(encoderUrl,correct);

  assert.equal(await worker.get('../unrelated.html'),null);
  assert.equal(await worker.get('https://elsewhere.test/auduino/web/index.html'),null);
  assert.equal(await worker.get('./fsk.js','POST'),null);
  console.log('PASS: offline installed app, live release identity, zero-network loading, safe fetch scope');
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
