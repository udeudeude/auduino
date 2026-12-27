'use strict';
// The original WebJack decoder accepts only preambles 12..(49+20) bits.
// Source: publiclab/webjack src/decoder.js, PREAMBLE branch. A 250 ms carrier
// (307 bits) cannot acquire in that receiver even though Arduino accepts it.
// Exercise the REAL browser controller and its generated WAV, not FSK.bits().
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const F=require('../web/fsk.js');
const {receive}=require('./receiver-sync.cjs');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
const script=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])
  .find(s=>s.includes("getElementById('send')"));
assert(script,'actual UI playback controller exists');
const elems={
 message:{value:'HELLO'},volume:{value:'0.45'},level:{textContent:'45%'},receiver:{value:'arduino'},
 send:{},check:{disabled:false},download:{},stop:{},status:{textContent:'Ready'}
};
const player={pause(){},currentTime:0,async play(){},src:'',
 removeAttribute(name){assert.equal(name,'src');this.src='';},
 load(){this.currentTime=0;}};
elems.player=player;
let serial=0,downloads=[];
const urls=new Map();
const url={
 createObjectURL(blob){const key='blob:test-'+(++serial);urls.set(key,blob);return key;},
 revokeObjectURL(){}
};
const document={
 getElementById(k){if(!(k in elems))throw Error('Missing UI field '+k);return elems[k];},
 createElement(k){assert.equal(k,'a');return {click(){downloads.push(this.href);}}}
};
vm.runInNewContext(script,{document,URL:url,Blob,AuduinoFSK:F,setTimeout(){},window:{addEventListener(){}}});
// Independent frequency correlation; find first LOW symbol in the real WAV.
function samples(wav){
 const view=new DataView(wav);
 assert.equal(view.getUint32(24,true),44100);
 const n=view.getUint32(40,true)/2;
 const pcm=new Float64Array(n);
 for(let i=0;i<n;i++)pcm[i]=view.getInt16(i*2+44,true);
 return pcm;
}
function energy(pcm,start,hz){
 let re=0,im=0;
 for(let i=0;i<36;i++){
  const angle=2*Math.PI*hz*i/44100;
  re+=pcm[start+i]*Math.cos(angle);
  im+=pcm[start+i]*Math.sin(angle);
 }
 return re*re+im*im;
}
function isHigh(pcm,bit){
 const start=bit*36;
 assert(start+36<=pcm.length,'bit not found');
 return energy(pcm,start,7350)>energy(pcm,start,4900);
}
function markRun(pcm){
 for(let bit=0;bit<600;bit++){
  const start=bit*36;
  assert(start+36<=pcm.length,'start bit not found');
  if(energy(pcm,start,4900)>energy(pcm,start,7350))return bit;
 }
 throw Error('No start bit');
}
async function actual(){
 const blob=urls.get(player.src);
 assert(blob,'browser must produce WAV');
 return samples(await blob.arrayBuffer());
}
(async()=>{
 const bytes=[72,69,76,76,79];
 await elems.send.onclick();
 const arduino=await actual();
 assert.equal(markRun(arduino),307,'Arduino mode retains clipped-startup carrier');
 assert.deepEqual(receive(arduino),bytes,'Arduino receiver synchronizes');
 assert(307>49+20,'long Arduino carrier rejected by WebJack browser');
 elems.receiver.value='webjack';
 elems.receiver.onchange();
 assert.equal(elems.check.disabled,true,'Arduino-only diagnostic disabled in browser mode');
 await elems.send.onclick();
 const webjack=await actual();
 assert.equal(F.WEBJACK_WAKE_BITS,429,'350 ms LOW mobile wake-up');
 const burst=4,paired=Math.floor((F.WEBJACK_WAKE_BITS-1)/(burst*2))*(burst*2);
 assert(F.bits([],F.PREAMBLE_BITS,1,0,F.WEBJACK_WAKE_BITS).slice(0,F.WEBJACK_WAKE_BITS).every(b=>b===0),
   'legacy/custom callers still get continuous LOW unless bursts are explicit');
 assert(F.bits([],F.PREAMBLE_BITS,1,0,F.WEBJACK_WAKE_BITS,'bursts').slice(0,F.WEBJACK_WAKE_BITS).some(b=>b===1),
   'explicit burst wake is available in low-level encoder');
 let last=null,run=0,maxRun=0;
 for(let bit=0;bit<F.WEBJACK_WAKE_BITS;bit++){
  const high=isHigh(webjack,bit);
  const expected=bit<paired?Math.floor(bit/burst)%2===1:false;
  assert.equal(high,expected,'wake-up burst tone at bit '+bit);
  run=high===last?run+1:1;
  maxRun=Math.max(maxRun,run);
  last=high;
 }
 assert(maxRun<12,'wake-up must never impersonate upstream WebJack 12-bit acquisition');
 for(let bit=F.WEBJACK_WAKE_BITS;bit<F.WEBJACK_WAKE_BITS+49;bit++)
  assert(isHigh(webjack,bit),'original WebJack carrier must stay HIGH at bit '+bit);
 assert(!isHigh(webjack,F.WEBJACK_WAKE_BITS+49),'first payload start bit LOW');
 assert.equal(markRun(webjack.subarray(F.WEBJACK_WAKE_BITS*36)),49,
   'WebJack 49-bit carrier preserved after non-carrier wake-up');
 assert(49>=12&&49<=49+20,'upstream WebJack acquisition permits this HIGH run');
 assert.deepEqual(receive(webjack),bytes,'independent receiver decodes WebJack output');
 const active=player.src;
 elems.download.onclick();
 assert.notEqual(downloads[0],active,'saved audio must not interrupt playing audio');
 const saved=samples(await urls.get(downloads[0]).arrayBuffer());
 assert.deepEqual(saved,webjack,'saved WAV keeps full wake-up and payload');
 assert.equal(markRun(saved.subarray(F.WEBJACK_WAKE_BITS*36)),49,'saved WAV respects selected receiver');
 assert.deepEqual(receive(saved),bytes);
 elems.check.disabled=false; // Deliberately invoke handler despite browser disabling it.
 const prior=player.src;
 await elems.check.onclick();
 assert.equal(player.src,prior,'Arduino check cannot silently send incompatible signal');
 assert.match(elems.status.textContent,/needs an Arduino/);
 elems.receiver.value='arduino';
 elems.receiver.onchange();
 assert.equal(elems.check.disabled,false);
 await elems.send.onclick();
 assert.equal(markRun(await actual()),307,'switching back restores guard');
 console.log('PASS: real browser + WAV preserve WebJack 49-bit carrier after bounded 429-bit alternating wake-up');
 console.log('PASS: independent audio decode, compatibility limits, receiver switching and diagnostic isolation');
})().catch(e=>{console.error(e);process.exitCode=1});
