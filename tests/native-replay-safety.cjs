'use strict';
// Regression: the native <audio controls> button must never retransmit a WAV
// after its message, receiver, amplitude, or stop state has changed.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../web/fsk.js');
const html=fs.readFileSync(require('node:path').join(__dirname,'../web/index.html'),'utf8');
const source=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])
  .find(s=>s.includes("getElementById('send')"));
assert(source,'playback controller');
const els={
  message:{value:'HELLO'},receiver:{value:'arduino'},volume:{value:'0.45'},
  level:{textContent:'45%'},send:{},check:{disabled:false},stop:{},
  download:{},status:{textContent:'Ready'}
};
const media={
  _src:'',playing:false,ended:false,currentTime:0,loadCount:0,
  get src(){return this._src;},
  set src(value){this._src=value;this.ended=false;},
  get currentSrc(){return this._src;},
  pause(){this.playing=false;},
  removeAttribute(name){assert.equal(name,'src');this._src='';},
  load(){this.loadCount++;this.playing=false;this.currentTime=0;this.ended=false;},
  async play(){if(!this._src)throw Error('No media source');this.playing=true;}
};
els.player=media;
const objects=new Map(),revoked=[];let serial=0;
const urls={
  createObjectURL(blob){const url='blob:test-'+(++serial);objects.set(url,blob);return url;},
  revokeObjectURL(url){revoked.push(url);}
};
vm.runInNewContext(source,{
  document:{getElementById(id){assert(els[id],'missing element '+id);return els[id];},
    createElement(){return {click(){}};}},
  URL:urls,Blob,AuduinoFSK:F,setTimeout(){},window:{addEventListener(){}}
});
async function assertUnplayable(oldUrl,label){
  assert.equal(media.currentSrc,'',label+': previous WAV still exposed to native controls');
  assert.equal(media.playing,false,label+': media is still playing');
  assert(revoked.includes(oldUrl),label+': old object URL remains live');
  assert(media.loadCount>0,label+': media pipeline was not reset');
  await assert.rejects(()=>media.play(),/No media source/,label+': native Play retransmits stale waveform');
}
(async()=>{
  await els.send.onclick();
  assert(media.playing,'initial Arduino packet plays');
  const original=media.src;
  els.receiver.value='webjack';els.receiver.onchange();
  await assertUnplayable(original,'receiver change');
  await els.send.onclick();
  assert.deepEqual(new Uint8Array(await objects.get(media.src).arrayBuffer()),
    new Uint8Array(F.webjackWav([72,69,76,76,79],.45)),
    'fresh playback selects WebJack framing');
  const webjack=media.src;
  els.volume.value='0.68';els.volume.oninput();
  await assertUnplayable(webjack,'amplitude change');
  await els.send.onclick();
  assert.deepEqual(new Uint8Array(await objects.get(media.src).arrayBuffer()),
    new Uint8Array(F.webjackWav([72,69,76,76,79],.68)),
    'fresh playback uses new amplitude');
  const priorMessage=media.src;
  els.message.value='OTHER';els.message.oninput();
  await assertUnplayable(priorMessage,'message change');
  await els.send.onclick();
  const stopped=media.src;els.stop.onclick();
  await assertUnplayable(stopped,'Stop button');
  await els.send.onclick();
  const finished=media.src;media.ended=true;media.onended();
  await assertUnplayable(finished,'finished packet');
  assert.equal(els.status.textContent,'Packet complete');
  els.receiver.value='arduino';els.receiver.onchange();
  await els.check.onclick();
  const calibration=media.src;
  els.volume.value='0.22';els.volume.onchange();
  await assertUnplayable(calibration,'interrupted signal check');
  console.log('PASS: stale native audio replay prevented after changes, Stop, completion, calibration');
})().catch(error=>{console.error(error);process.exitCode=1});
