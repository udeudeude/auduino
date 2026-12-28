'use strict';
// Adversarial regression: iOS 9-11.2 has no Service Worker API, but Safari's
// historical AppCache can retain an exact legacy page and encoder together.
// Static tests cannot establish device storage, HTTP MIME, or audio output.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const web=path.join(__dirname,'../web');
const legacy=fs.readFileSync(path.join(web,'legacy.html'),'utf8');
const modern=fs.readFileSync(path.join(web,'index.html'),'utf8');
const sw=fs.readFileSync(path.join(web,'sw.js'),'utf8');
const manifest=fs.readFileSync(path.join(web,'legacy.appcache'),'utf8');
const builder=require('../scripts/build-legacy.cjs');
const generated=builder.render(modern);
assert.equal(legacy,generated,'legacy edition must remain byte-for-byte generated from modern sender');
// Attack: a transmitter hotfix under an unchanged release label previously
// left the AppCache manifest byte-identical, so older Safari kept stale code.
const encoder=fs.readFileSync(path.join(web,'fsk.js'),'utf8');
assert.equal(manifest,builder.manifestFor(legacy,encoder,sw),
 'offline manifest must be bound to the actual cached page and encoder');
assert.notEqual(builder.manifestFor(legacy+'\n<!--hotfix-->',encoder,sw),manifest,
 'HTML-only hotfix must invalidate the manifest');
assert.notEqual(builder.manifestFor(legacy,encoder+'\n// modem fix',sw),manifest,
 'encoder-only hotfix without a release bump must invalidate the manifest');
assert.throws(function(){
 builder.manifestFor(legacy,encoder,sw.replace('CACHE_NAME=', 'REMOVED='));
},/Missing modern service worker release/,
 'release identity must be present');
assert.match(legacy,/<html lang="en" manifest="\.\/legacy\.appcache">/);
assert.doesNotMatch(modern,/<html[^>]+manifest="\.\/legacy\.appcache"/,
  'AppCache must never claim the modern service-worker entry');
assert(!legacy.includes('serviceWorker.register'),'legacy must not attempt modern offline installation');
const expectedVersion=sw.match(/CACHE_NAME='auduino-shell-(v\d+)'/)[1];
assert(manifest.startsWith('CACHE MANIFEST\n'));
assert(manifest.includes('# auduino-legacy-'+expectedVersion+':'),
 'legacy manifest must change with every modern release to refresh stale cached code');
assert.match(manifest,/CACHE:\n\.\/legacy\.html\n\.\/fsk\.js\n/);
assert(!manifest.includes('./index.html'),'old AppCache must never own the modern app');
assert(!manifest.includes('./sw.js'),'old AppCache must not replace the service worker');
assert.equal((legacy.match(/<script src="fsk\.js"><\/script>/g)||[]).length,1,
 'legacy page must load unchanged original FSK encoder cached by the manifest');
const scripts=Array.from(legacy.matchAll(/<script>([\s\S]*?)<\/script>/g),match=>match[1]);
assert.equal(scripts.length,2,'expected original sender and legacy cache controller');
assert(!/=>|\b(?:const|let|async|await)\b|\?\.|\?\?|\x60/.test(scripts.join('\n')),
 'legacy controllers must parse in iOS 9');
assert.equal(scripts[0],Array.from(modern.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])[0],
 'legacy mode must not fork or modify the actual transmitted-byte controller');
function scenario({supported=true,initial=0,event=null,eventState=null}={}){
 const listeners={},label={textContent:'Legacy offline cache: checking'};
 const cache={UNCACHED:0,IDLE:1,CHECKING:2,DOWNLOADING:3,UPDATEREADY:4,OBSOLETE:5,
  status:initial,addEventListener(type,fn){listeners[type]=fn;}};
 vm.runInNewContext(scripts[1],{document:{getElementById(){return label;}},
  window:{applicationCache:supported?cache:undefined}});
 if(event){cache.status=eventState===null?cache.status:eventState;listeners[event]();}
 return label.textContent;
}
assert.match(scenario({supported:false}),/unavailable/);
assert.match(scenario({initial:0}),/not installed/);
assert.match(scenario({initial:2}),/pending/);
assert.match(scenario({initial:1}),/offline ready/);
assert.match(scenario({initial:0,event:'cached',eventState:1}),/offline ready/);
assert.match(scenario({initial:2,event:'noupdate',eventState:1}),/offline ready/);
assert.match(scenario({initial:1,event:'updateready',eventState:4}),/update was downloaded/);
assert.match(scenario({initial:2,event:'error'}),/not ready/);
assert.match(scenario({initial:1,event:'error'}),/older version/);
console.log('PASS: iOS 9 AppCache edition, pinned manifest updates, unchanged sender, truthful offline states');
