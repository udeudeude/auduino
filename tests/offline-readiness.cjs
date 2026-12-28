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

async function scenario({cacheVersions=[],missing=[],rejectRegistration=false,pending=false,standalone=false,serviceWorker=true,appearsAfter=0,activeVersion='current',activateAfter=0}={}){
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
  // A populated vNEXT cache does not prove the ACTIVE worker is vNEXT:
  // a previous worker can continue serving a stale app while vNEXT installs.
  // MessageChannel mock deliberately keeps navigator.serviceWorker.controller
  // absent, as on a first install before clients.claim().
  function Channel(){
    const first={onmessage:null,close(){}};
    const second={postMessage(data){
      Promise.resolve().then(()=>{if(first.onmessage)first.onmessage({data});});
    },close(){}};
    this.port1=first;this.port2=second;
  }
  const registration={active:{postMessage(request,ports){
    assert.equal(request.type,'auduino-version-request');
    if(activeVersion==='silent')return; // Older workers have no version responder.
    const current=activeVersion==='current'||
      (activateAfter>0&&polls>=activateAfter);
    ports[0].postMessage({cache:current?version[1]:'auduino-shell-v21'});
  }}};
  const navigator=serviceWorker?{serviceWorker:{
    register(){return rejectRegistration?Promise.reject(Error('failed to register')):Promise.resolve(registration);},
    ready:pending?new Promise(()=>{}):Promise.resolve(registration)
  }}:{};
  let timerId=0;
  const pendingTimers=new Map();
  const context={document:{getElementById(name){assert.equal(name,'offline');return label;}},
    navigator,location:{protocol:'https:',href:origin+'index.html'},window:{matchMedia(){return {matches:standalone};}},
    caches,URL,Promise,MessageChannel:Channel,setTimeout(fn,ms){
      if(ms===8000){watchdog=fn;return 1;}
      if(ms===500){Promise.resolve().then(fn);return 2;}
      assert.equal(ms,400,'active worker reply deadline');
      const id=++timerId+100;
      const item={active:true};pendingTimers.set(id,item);
      setImmediate(()=>{if(item.active)fn();});
      return id;
    },clearTimeout(id){
      if(id===1)cancelled=true;
      const item=pendingTimers.get(id);
      if(item)item.active=false;
    }};
  vm.runInNewContext(controller,context,{filename:'web-index-offline-controller'});
  for(let i=0;i<60;i++)await new Promise(resolve=>setImmediate(resolve));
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
  const wrongActive=await scenario({cacheVersions:[version[1]],activeVersion:'old'});
  assert.match(wrongActive.status,/Offline not ready/,
    'fresh cache with OLD active worker must not falsely report offline ready');
  const upgraded=await scenario({cacheVersions:[version[1]],activeVersion:'old',activateAfter:4});
  assert.match(upgraded.status,/Offline ready/,
    'worker activation during retry should permit offline ready');
  const noReply=await scenario({cacheVersions:[version[1]],activeVersion:'silent'});
  assert.match(noReply.status,/Offline not ready/,
    'an older active worker without a version responder is not proof of readiness');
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
  console.log('PASS: offline readiness requires matching active worker and current cached shell');
  console.log('PASS: missing cache, partial install, rejected and hung setup, unsupported iOS, standalone mode');
})().catch(e=>{console.error(e);process.exitCode=1;});
