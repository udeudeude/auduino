'use strict';
// iOS 10.x Safari cannot PARSE async/await; the entire inline controller then
// disappears even if the offline shell and FSK encoder are otherwise valid.
// Exercise both legacy void-returning HTMLMediaElement.play() and failures.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../web/fsk.js');
const html=fs.readFileSync(require('node:path').join(__dirname,'../web/index.html'),'utf8');
const controller=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])
  .find(s=>s.includes("getElementById('send')"));
assert(controller,'real inline playback controller exists');
// An old browser fails at parse time, before feature detection can run.
assert(!/\basync\b|\bawait\b/.test(controller),
  'production controller must not use async/await syntax unsupported on iOS 10');
function setup(playAction){
  let serial=0;
  const revoked=[];
  const elems={message:{value:'HELLO'},receiver:{value:'arduino'},
    volume:{value:'0.45'},level:{textContent:'45%'},send:{},check:{},
    download:{},stop:{},status:{textContent:'Ready'}};
  const player={src:'',playing:false,currentTime:0,
    pause(){this.playing=false;},
    removeAttribute(name){assert.equal(name,'src');this.src='';},
    load(){this.currentTime=0;this.playing=false;},
    play(){return playAction(this);}};
  elems.player=player;
  const urls={createObjectURL(){return 'blob:legacy-'+(++serial);},
    revokeObjectURL(url){revoked.push(url);}};
  const document={getElementById(name){assert(elems[name],name);return elems[name];},
    createElement(){return {click(){}};}};
  vm.runInNewContext(controller,{document,URL:urls,Blob,AuduinoFSK:F,
    window:{addEventListener(){}},setTimeout(){}});
  return {elems,player,revoked};
}
(async()=>{
  const voidPlay=setup(player=>{player.playing=true;return undefined;});
  await voidPlay.elems.send.onclick();
  assert(voidPlay.player.playing,'legacy void-returning play actually starts');
  assert.equal(voidPlay.elems.status.textContent,'Playing encoded packet');
  voidPlay.elems.stop.onclick();
  assert.equal(voidPlay.player.src,'','legacy Stop unloads source');
  await voidPlay.elems.check.onclick();
  assert(voidPlay.player.playing,'legacy calibration starts with one tap');

  const denied=setup(()=>Promise.reject(new Error('Audio route denied')));
  await denied.elems.send.onclick();
  assert.match(denied.elems.status.textContent,/Playback failed: Audio route denied/);
  assert.equal(denied.player.src,'','rejected playback must discard unusable media');
  assert.deepEqual(denied.revoked,['blob:legacy-1'],
    'failed playback must release stale object URL');

  const throwing=setup(()=>{throw new Error('Media unsupported');});
  await throwing.elems.send.onclick();
  assert.match(throwing.elems.status.textContent,/Playback failed: Media unsupported/);
  assert.equal(throwing.player.src,'','synchronous older-browser media error is cleaned up');

  let rejectOld;
  const racing=setup(player=>{
    player.playing=true;
    return new Promise((_,reject)=>{rejectOld=reject;});
  });
  const pending=racing.elems.send.onclick();
  racing.elems.receiver.value='webjack';
  racing.elems.receiver.onchange();
  rejectOld(new Error('outdated rejection'));
  await pending;
  assert.match(racing.elems.status.textContent,/WebJack mode/,
    'old media promise must not overwrite a new receiver selection');
  assert.equal(racing.player.src,'','receiver change unloaded the pending media');

  console.log('PASS: iOS 10-compatible controller syntax, void play(), media rejection cleanup, stale promise guard');
})().catch(error=>{console.error(error);process.exitCode=1});
