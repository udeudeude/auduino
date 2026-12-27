'use strict';
// A void-returning play() on older Safari cannot signal a subsequent
// HTMLMediaElement decode/source error through Promise rejection.
// Exercise the actual inline controller rather than a parallel mock.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const F=require('../web/fsk.js');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
const script=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])
  .find(source=>source.includes("getElementById('send')"));
assert(script,'browser playback controller exists');
function setup(play){
  const objects=new Map(),revoked=[];
  let serial=0;
  const els={message:{value:'HELLO'},receiver:{value:'arduino'},
    volume:{value:'0.45'},level:{textContent:'45%'},send:{},check:{},
    download:{},stop:{},status:{textContent:'Ready'}};
  const player={_src:'',currentSrc:'',error:null,playing:false,currentTime:0,
    get src(){return this._src;},
    set src(value){this._src=value;this.currentSrc=value;},
    pause(){this.playing=false;},
    removeAttribute(name){assert.equal(name,'src');this.src='';},
    load(){this.playing=false;this.currentTime=0;this.error=null;},
    play(){this.playing=true;return play?play():undefined;}};
  els.player=player;
  const URL={createObjectURL(blob){
    const id='blob:media-'+(++serial);objects.set(id,blob);return id;
  },revokeObjectURL(id){revoked.push(id);}};
  const document={getElementById(id){assert(els[id],id);return els[id];},
    createElement(){return {click(){}};}};
  vm.runInNewContext(script,{document,URL,Blob,AuduinoFSK:F,
    window:{addEventListener(){}},setTimeout(){}});
  return {els,player,objects,revoked};
}
(async()=>{
  const legacy=setup();
  assert.equal(typeof legacy.player.onerror,'function',
    'void-returning media play() needs a late media-error handler');
  await legacy.els.send.onclick();
  assert.equal(legacy.els.status.textContent,'Playing encoded packet');
  const failedUrl=legacy.player.src;
  legacy.player.error={code:3};
  legacy.player.onerror();
  assert.match(legacy.els.status.textContent,/Playback failed:.*decod/i,
    'late decode failure must be reported, not mistaken for signal loss');
  assert.equal(legacy.player.src,'','failed media must not remain replayable');
  assert.equal(legacy.player.playing,false,'decode error must stop the old audio');
  assert(legacy.revoked.includes(failedUrl),'failed WAV URL must be revoked');
  const failureStatus=legacy.els.status.textContent;
  legacy.player.onerror(); // Clear/load can queue late events.
  assert.equal(legacy.els.status.textContent,failureStatus,
    'late events after error recovery must not overwrite diagnosis');
  await legacy.els.send.onclick();
  assert.equal(legacy.els.status.textContent,'Playing encoded packet',
    'new user gesture must recover from earlier media failure');
  assert.notEqual(legacy.player.src,failedUrl);

  const unsupported=setup();
  await unsupported.els.send.onclick();
  unsupported.player.error={code:4};
  unsupported.player.onerror();
  assert.match(unsupported.els.status.textContent,/Playback failed:.*unsupported/i,
    'unsupported WAV on an old browser must be diagnosed');
  assert.equal(unsupported.player.src,'');

  const stopped=setup();
  await stopped.els.send.onclick();
  stopped.els.stop.onclick();
  stopped.player.error={code:3};
  stopped.player.onerror();
  assert.equal(stopped.els.status.textContent,'Stopped',
    'stale media errors must not overwrite explicit Stop');

  let release;
  const racing=setup(()=>new Promise(resolve=>{release=resolve;}));
  const pending=racing.els.send.onclick();
  racing.player.error={code:3};
  racing.player.onerror();
  release();
  await pending;
  assert.match(racing.els.status.textContent,/Playback failed:.*decod/i,
    'a late successful play() resolution cannot erase a media failure');

  console.log('PASS: late legacy-Safari media errors unload WAV, explain decoder failures, and ignore stale events');
})().catch(error=>{console.error(error);process.exitCode=1});
