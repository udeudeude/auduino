'use strict';
// WebKit bug 198015 recommends an explicit <source type="audio/wav"> for
// blob media whose type cannot otherwise be determined in older Safari.
// A failed play must not autoplay a fallback without a second user gesture.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const F=require('../web/fsk.js');
const {receive}=require('./receiver-sync.cjs');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
assert.match(html,/<audio\b[^>]*id="player"[^>]*>[\s\S]*?<source\b[^>]*type="audio\/wav"/,'typed WAV source is available');
const script=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]).find(s=>s.includes("getElementById('send')"));
assert(script);
async function check(code){
 const els={message:{value:'HELLO'},receiver:{value:'arduino'},volume:{value:'0.45'},level:{textContent:'45%'},send:{},check:{},download:{},stop:{},status:{textContent:''}};
 const source={src:'',removeAttribute(name){assert.equal(name,'src');this.src='';}};
 let count=0,serial=0;
 const buffers=new Map(),revoked=[];
 const player={src:'',currentSrc:'',error:null,currentTime:0,paused:true,
   querySelector(selector){assert.match(selector,/source/);return source;},
   pause(){this.paused=true;},
   removeAttribute(name){assert.equal(name,'src');this.src='';this.currentSrc='';},
   load(){this.error=null;this.currentSrc=this.src||source.src;},
   play(){count++;this.paused=false;this.currentSrc=this.src||source.src;}};
 els.player=player;
 const URL={createObjectURL(blob){let id='blob:typed-'+(++serial);buffers.set(id,blob);return id;},revokeObjectURL(id){revoked.push(id);}};
 const document={getElementById(id){assert(els[id],id);return els[id];},createElement(){return {click(){}};}};
 vm.runInNewContext(script,{document,URL,Blob,AuduinoFSK:F,window:{addEventListener(){}},setTimeout(){}});
 await els.send.onclick();
 const first=player.src;
 assert.match(first,/^blob:/);
 assert.equal(source.src,'','first attempt uses original audio path');
 player.error={code};player.onerror();
 assert.equal(player.src,'');
 assert.equal(source.src,'');
 assert(revoked.includes(first));
 assert.match(els.status.textContent,/Playback failed/);
 assert.match(els.status.textContent,/retry/i);
 assert.equal(count,1,'no unauthorized automatic replay');
 await els.send.onclick();
 assert.equal(count,2);
 assert.equal(player.src,'','direct src must not override MIME-hinted source');
 assert.match(source.src,/^blob:/);
 assert.notEqual(source.src,first);
 assert.equal(player.currentSrc,source.src);
 const view=new DataView(await buffers.get(source.src).arrayBuffer());
 assert.equal(view.getUint32(24,true),44100);
 assert.equal(view.getUint32(40,true),F.samples([72,69,76,76,79],F.MOBILE_PREAMBLE_BITS,.45).length*2);
 const pcm=new Int16Array(view.getUint32(40,true)/2);
 for(let i=0;i<pcm.length;i++)pcm[i]=view.getInt16(44+i*2,true);
 assert.deepEqual(receive(pcm),[72,69,76,76,79],
  'independent decoder must recover exactly the bytes from typed playback source');
 els.stop.onclick();
 assert.equal(source.src,'','Stop must remove alternate source too');
 assert(revoked.includes('blob:typed-2'));
 // A fallback must never retain the prior receiver's waveform.
 els.receiver.value='webjack';els.receiver.onchange();
 await els.send.onclick();
 assert.equal(player.src,'');
 const webjackSource=source.src;
 assert.match(webjackSource,/^blob:/);
 const webjackBytes=await buffers.get(webjackSource).arrayBuffer();
 const samples=new Int16Array(new DataView(webjackBytes).getUint32(40,true)/2);
 const wavView=new DataView(webjackBytes);
 for(let i=0;i<samples.length;i++)samples[i]=wavView.getInt16(44+i*2,true);
 assert.deepEqual(receive(samples),[72,69,76,76,79],
  'fallback must still honor WebJack receiver selection');
 els.stop.onclick();
 assert.equal(source.src,'');
}
(async()=>{await check(3);await check(4);
 console.log('PASS: old-Safari typed-WAV fallback, explicit gesture, no stale replay, unchanged waveform');
})().catch(e=>{console.error(e);process.exitCode=1;});
