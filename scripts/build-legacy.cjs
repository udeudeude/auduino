'use strict';
// Build an iOS 9-11.2 AppCache entry without duplicating the maintained UI.
// Keep it separate from the modern service-worker entry to avoid AppCache
// claiming the modern main page on browsers that support both mechanisms.
const fs=require('node:fs');
const path=require('node:path');
const web=path.join(__dirname,'..','web');
const source=fs.readFileSync(path.join(web,'index.html'),'utf8');
const dest=path.join(web,'legacy.html');
const manifestDest=path.join(web,'legacy.appcache');
// AppCache checks the manifest bytes, not the files it lists. Without a
// manifest change, Safari can indefinitely replay an obsolete transmitter.
function fingerprint(content){
  let hash=0xcbf29ce484222325n;
  for(let i=0;i<content.length;i++){
    hash^=BigInt(content.charCodeAt(i));
    hash=BigInt.asUintN(64,hash*0x100000001b3n);
  }
  return hash.toString(16).padStart(16,'0');
}
function manifestFor(page,encoder,worker){
  const match=worker.match(/CACHE_NAME='auduino-shell-(v\d+)'/);
  if(!match)throw Error('Missing modern service worker release');
  return 'CACHE MANIFEST\n# auduino-legacy-'+match[1]+': generated from offline assets\n'+
    '# content-fingerprint-fnv64: '+fingerprint(page+'\0'+encoder)+'\n'+
    'CACHE:\n./legacy.html\n./fsk.js\n\nNETWORK:\n*\n';
}
function exactlyOnce(s,oldText,newText,reason){
  const first=s.indexOf(oldText);
  if(first<0||s.indexOf(oldText,first+1)!==-1)throw Error('Legacy generator mismatch: '+reason);
  return s.replace(oldText,newText);
}
function render(html){
  let out=exactlyOnce(html,'<html lang="en">',
    '<html lang="en" manifest="./legacy.appcache">','html manifest');
  out=exactlyOnce(out,'<link rel="manifest" href="./manifest.webmanifest">','',
    'remove modern PWA manifest');
  out=exactlyOnce(out,'<title>Auduino | Audio data</title>',
    '<title>Auduino | Legacy offline audio</title>','title');
  out=exactlyOnce(out,'<h1>Auduino</h1>',
    '<h1>Auduino</h1><p><small>Legacy Safari offline edition (iOS 9-11.2): visit this URL online, wait for the offline-ready message, and return to this same URL offline. Actual playback on a physical older iPad remains unverified.</small></p>',
    'legacy instructions');
  out=exactlyOnce(out,
    '<p><small id="offline" aria-live="polite">Offline availability: checking</small></p>',
    '<p><small id="offline" aria-live="polite">Legacy offline cache: checking</small></p>',
    'offline status');
  out=exactlyOnce(out,
    '<p><small>Safari on iOS 9 through 11.2 lacks service workers. Open the <a href="./legacy.html">legacy offline edition</a> once while online, then return to that same address offline. Its older Application Cache is separate from this app.</small></p>',
    '', 'remove self-link');
  // Replace ONLY the separate offline controller. All original transmitter,
  // calibration, framing, and media-error handling code stays byte-for-byte.
  const modern=/<script>\s*\(function\(\)\{\s*var label=document\.getElementById\('offline'\);[\s\S]*?<\/script><\/body><\/html>\s*$/;
  if(!modern.test(out))throw Error('Modern offline controller not found');
  const legacy=String.raw`<script>
(function(){
 var label=document.getElementById('offline');
 var cache=window.applicationCache;
 if(!cache){
  label.textContent='Legacy offline cache unavailable in this browser. Use the current app on newer Safari.';
  return;
 }
 function status(eventType){
  if(eventType==='error'){
   label.textContent=cache.status===cache.IDLE?
     'Legacy offline copy present, but update failed. It may be an older version.':
     'Legacy offline not ready. Reconnect and reload.';
   return;
  }
  if(cache.status===cache.UPDATEREADY){
   label.textContent='Legacy offline copy ready. An update was downloaded; reload when playback is stopped.';
  }else if(cache.status===cache.IDLE){
   label.textContent='Legacy offline ready while Safari retains application storage. Reopen this exact address.';
  }else if(cache.status===cache.UNCACHED||cache.status===cache.OBSOLETE){
   label.textContent='Legacy offline not installed. Stay online and reload if installation fails.';
  }else{
   label.textContent='Legacy offline installation pending. Stay online until ready.';
  }
 }
 ['cached','noupdate','updateready','checking','downloading','obsolete','error'].forEach(function(name){
  cache.addEventListener(name,function(){status(name);});
 });
 status();
})();
</script>`;
  out=out.replace(modern,legacy+'</body></html>');
  return out;
}
if(require.main===module){
  const output=render(source);
  const manifest=manifestFor(output,fs.readFileSync(path.join(web,'fsk.js'),'utf8'),
    fs.readFileSync(path.join(web,'sw.js'),'utf8'));
  if(process.argv.indexOf('--check')!==-1){
    if(!fs.existsSync(dest)||fs.readFileSync(dest,'utf8')!==output){
      console.error('web/legacy.html is stale. Run node scripts/build-legacy.cjs');
      process.exitCode=1;
    }
    if(!fs.existsSync(manifestDest)||fs.readFileSync(manifestDest,'utf8')!==manifest){
      console.error('web/legacy.appcache is stale. Run node scripts/build-legacy.cjs');
      process.exitCode=1;
    }
    if(!process.exitCode)console.log('PASS: legacy page and content-bound offline manifest match current transmitter');
  }else{
    fs.writeFileSync(dest,output);
    fs.writeFileSync(manifestDest,manifest);
    console.log('Updated web/legacy.html and web/legacy.appcache');
  }
}
module.exports={render,manifestFor,fingerprint};
