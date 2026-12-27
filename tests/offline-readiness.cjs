'use strict';
// Assert offline status against actual CURRENT-version CacheStorage assets.
// A previously active service worker may make .ready resolve even when the
// new install failed, and a pending .ready never rejects on installation fail.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
const worker=fs.readFileSync(path.join(__dirname,'../web/sw.js'),'utf8');
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
const controller=scripts.find(s=>s.includes("navigator.serviceWorker.register('./sw.js')"));
assert(controller,'actual browser offline status controller exists');
const version=worker.match(/CACHE_NAME='(auduino-shell-v\d+)'/);
assert(version,'service worker version is explicit');
assert(controller.includes(version[1]),'UI must check the current service worker cache version');
const origin='https://example.test/auduino/web/';
const assets=['./','./index.html','./fsk.js','./manifest.webmanifest'];

async function scenario({cacheVersions=[],missing=[],rejectRegistration=false,pending=false,standalone=false,serviceWorker=true,appearsAfter=0}={}){
  const label={textContent:'Offline availability: checking'};
  let watchdog=null, cancelled=false, polls=0;
  const installed=new Map(cacheVersions.map(version=>[version,new Set(assets
    .filter(asset=>!missing.includes(asset)).map(asset=>new URL(asset,origin).href))]));
  const caches={
    keys(){
      polls++;
      if(appearsAfter&&polls>=appearsAfter)installed.set(version[1],new Set(assets.map(asset=>new URL(asset,origin).href)));
      return Promise.resolve(Array.from(installed.keys()));
    },
    open(name){return Promise.resolve({match(url){assert.equal(typeof url,'string','Cache.match should receive a standard URL string');return Promise.resolve(installed.get(name)?.has(url)?{ok:true}:undefined);}});}
  };
  const navigator=serviceWorker?{serviceWorker:{
    register(){return rejectRegistration?Promise.reject(Error('failed to register')):Promise.resolve({});},
    ready:pending?new Promise(()=>{}):Promise.resolve({})
  }}:{};
  const context={document:{getElementById(name){assert.equal(name,'offline');return label;}},
    navigator,location:{protocol:'https:',href:origin+'index.html'},window:{matchMedia(){return {matches:standalone};}},
    caches,URL,Promise,setTimeout(fn,ms){
      if(ms===8000){watchdog=fn;return 1;}
      assert.equal(ms,500,'cache retry cadence');
      Promise.resolve().then(fn);
      return 2;
    },clearTimeout(){cancelled=true;}};
  vm.runInNewContext(controller,context,{filename:'web-index-offline-controller'});
  for(let i=0;i<12;i++)await Promise.resolve();
  if(pending){assert(watchdog,'pending installs need a status watchdog');watchdog();}
  await new Promise(resolve=>setImmediate(resolve));
  return {status:label.textContent,cancelled,polls};
}

(async()=>{
  const complete=await scenario({cacheVersions:[version[1]]});
  assert.match(complete.status,/Offline ready/);
  assert(complete.cancelled,'completed verification clears pending status watchdog');
  const recovering=await scenario({cacheVersions:['auduino-shell-v15'],appearsAfter:4});
  assert.match(recovering.status,/Offline ready/,'current release installing after old ready should recover without reload');
  assert(recovering.polls>=4,'must recheck current release during installation');
  const stale=await scenario({cacheVersions:['auduino-shell-v15']});
  assert.match(stale.status,/Offline not ready/,'old active worker is not evidence the new shell is cached');
  const partial=await scenario({cacheVersions:[version[1]],missing:['./fsk.js']});
  assert.match(partial.status,/Offline not ready/,'missing encoder means offline mode is unusable');
  const empty=await scenario();
  assert.match(empty.status,/Offline not ready/,'missing cache must not be advertised as ready');
  const failed=await scenario({rejectRegistration:true});
  assert.match(failed.status,/Offline not ready/,'failed registration must be reported');
  const hung=await scenario({pending:true});
  assert.match(hung.status,/pending/i,'pending install must not leave checking indefinitely');
  assert.doesNotMatch(hung.status,/Offline ready/);
  const unsupported=await scenario({serviceWorker:false});
  assert.match(unsupported.status,/unavailable/);
  const installed=await scenario({cacheVersions:[version[1]],standalone:true});
  assert.match(installed.status,/Home Screen/);
  console.log('PASS: offline readiness is proven by complete current-version shell, not old worker .ready');
  console.log('PASS: missing cache, partial install, rejected and hung setup, unsupported iOS, standalone mode');
})().catch(e=>{console.error(e);process.exitCode=1;});
