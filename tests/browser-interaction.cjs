'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const F=require('../web/fsk.js');
const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
// Check every inline script: a duplicate previously overrode event handlers
// while the old test silently executed only the first copy.
const inlineScripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1]);
const controllers=inlineScripts.filter(source=>source.includes("getElementById('send')"));
assert.equal(controllers.length,1,'exactly one controller owns playback handlers');
const js=controllers[0];
const elements={message:{value:'HELLO'},volume:{value:'0.22'},level:{textContent:'45%'},receiver:{value:'arduino'},send:{},check:{},download:{},stop:{},status:{textContent:'Ready'}};
let changes=0;
const player={playing:false,currentTime:0,src:'',pause(){this.playing=false;},async play(){this.playing=true;},onended:null,
 removeAttribute(name){assert.equal(name,'src');this.src='';},
 load(){this.currentTime=0;this.playing=false;}};
Object.defineProperty(player,'src',{get(){return this._src;},set(v){this._src=v;this.playing=false;changes++;}});
elements.player=player;
let next=0,downloads=[],created=new Map(),revoked=[],pagehide;
const url={createObjectURL(blob){const id='blob:test-'+(++next);created.set(id,blob);return id;},revokeObjectURL(id){revoked.push(id)}};
const document={getElementById(id){if(!elements[id])throw Error('unknown '+id);return elements[id];},createElement(tag){assert.equal(tag,'a');return {click(){downloads.push({href:this.href,name:this.download})}};}};
vm.runInNewContext(js,{document,URL:url,Blob,window:{addEventListener(type,handler){if(type==='pagehide')pagehide=handler;}},AuduinoFSK:F,setTimeout(){}});
(async()=>{
  assert.equal(elements.level.textContent,'22%','restored slider value is displayed on load');
  await elements.send.onclick();
  assert.equal(player.playing,true);
  const playingUrl=player.src,sourceChanges=changes;
  elements.message.value='OTHER';
  elements.download.onclick();
  assert.equal(created.get(playingUrl).size,F.wav([72,69,76,76,79],F.MOBILE_PREAMBLE_BITS).byteLength);
  assert.equal(downloads.length,1);
  assert.equal(downloads[0].name,'auduino-packet.wav');
  assert.deepEqual(
    new Uint8Array(await created.get(downloads[0].href).arrayBuffer()),
    new Uint8Array(F.wav([79,84,72,69,82],F.MOBILE_PREAMBLE_BITS)),
    'saved WAV contains newly requested bytes, not the playing packet'
  );
  assert.notEqual(downloads[0].href,playingUrl,'download has independent URL');
  assert.equal(player.src,playingUrl,'download cannot replace active player source');
  assert.equal(changes,sourceChanges,'download cannot interrupt playback');
  assert.equal(player.playing,true,'playback remains active');
  assert(!revoked.includes(playingUrl),'active playback URL not revoked');
  elements.message.value='not ASCII: \u00f1';
  await elements.send.onclick();
  assert.equal(player.playing,true,'invalid Play cannot interrupt previous packet');
  elements.download.onclick();
  assert.equal(downloads.length,1,'invalid Save cannot create a download');
  assert.equal(player.src,playingUrl,'invalid input preserves active source');
  elements.stop.onclick();
  assert.equal(player.playing,false);
  assert.equal(elements.status.textContent,'Stopped');
  // One user gesture plays all three fixed HELLO levels, independent of text.
  elements.message.value='OTHER';
  await elements.check.onclick();
  assert.equal(player.playing,true,'calibration starts by a user press');
  const checkUrl=player.src;
  assert.deepEqual(
    new Uint8Array(await created.get(checkUrl).arrayBuffer()),
    new Uint8Array(F.calibrationWav([72,69,76,76,79])),
    'check uses HELLO regardless of free-text contents'
  );
  const interval=F.calibrationStepSeconds([72,69,76,76,79]);
  player.currentTime=interval*1.1;
  player.ontimeupdate();
  assert.match(elements.status.textContent,/2\/3: 45%/);
  player.currentTime=interval*2.1;
  player.ontimeupdate();
  assert.match(elements.status.textContent,/3\/3: 68%/);
  player.onended();
  assert.equal(elements.status.textContent,'Signal check complete','calibration must not be relabeled a packet');
  elements.stop.onclick();
  assert.equal(elements.status.textContent,'Stopped');
  assert.equal(player.playing,false);
  player.currentTime=interval*1.1;
  player.ontimeupdate();
  assert.equal(elements.status.textContent,'Stopped','stopped calibration must not keep updating status');
  // Interrupt an active calibration with normal Play. The old shadowing
  // controller left mode='calibration', showing false level prompts.
  await elements.check.onclick();
  elements.message.value='HELLO';
  await elements.send.onclick();
  player.currentTime=interval*1.1;
  player.ontimeupdate();
  assert.equal(elements.status.textContent,'Playing encoded packet','normal Play must exit calibration mode');
  player.onended();
  assert.equal(elements.status.textContent,'Packet complete','subsequent normal packet must use packet status');
  // Changing receivers must stop any actively transmitted packet. Otherwise
  // the UI can claim WebJack while sending Arduino's incompatible 307-bit guard.
  await elements.send.onclick();
  assert(player.playing,'packet active before receiver switch');
  elements.receiver.value='webjack';
  elements.receiver.onchange();
  assert.equal(player.playing,false,'receiver change must abort old waveform');
  assert.equal(player.currentTime,0);
  assert.match(elements.status.textContent,/WebJack mode/);
  player.onended(); // Stale completion from the aborted packet.
  assert.match(elements.status.textContent,/WebJack mode/,
    'stale ended event must not conceal receiver change');
  await elements.send.onclick();
  assert(player.playing,'new receiver can transmit after switching');
  elements.receiver.value='arduino';
  elements.receiver.onchange();
  assert.equal(player.playing,false,'reverse switch also stops playback');
  assert.match(elements.status.textContent,/Arduino mode/);
  // A digital amplitude slider cannot change an already-generated WAV.
  // Before the repair it misleadingly displayed a lower setting while the
  // existing signal continued playing at full previous amplitude.
  await elements.send.onclick();
  assert(player.playing,'packet active before amplitude adjustment');
  elements.volume.value='0.68';
  elements.volume.oninput(); // Older mobile Safari emits input for a dragged range.
  assert.equal(elements.level.textContent,'68%');
  assert.equal(player.playing,false,'amplitude adjustment must stop unsafe stale waveform');
  assert.equal(player.currentTime,0,'amplitude change rewinds old playback');
  assert.match(elements.status.textContent,/Amplitude changed.*Playback stopped/);
  player.onended(); // An old media event must not claim that playback completed.
  assert.match(elements.status.textContent,/Playback stopped/);
  await elements.send.onclick();
  assert.equal(player.playing,true,'new packet requires fresh user play gesture');
  assert.deepEqual(
    new Uint8Array(await created.get(player.src).arrayBuffer()),
    new Uint8Array(F.wav([72,69,76,76,79],F.MOBILE_PREAMBLE_BITS,.68)),
    'new transmission actually uses the indicated 68% digital amplitude'
  );
  await elements.check.onclick();
  assert(player.playing,'calibration active before amplitude change');
  elements.volume.value='0.22';
  elements.volume.onchange(); // Also handle Safari's committed range change.
  assert.equal(player.playing,false,'amplitude change aborts three-stage calibration too');
  player.currentTime=interval*2.1;
  player.ontimeupdate();
  assert.match(elements.status.textContent,/Playback stopped/,
    'stale calibration progress cannot override stopped warning');
  pagehide();
  assert(revoked.includes(playingUrl),'clean up playback URL on pagehide');
  assert(revoked.includes(downloads[0].href),'clean up temporary download URL on pagehide');
  console.log('PASS: Save WAV does not interrupt modem transmission; stop and cleanup work');
})().catch(e=>{console.error(e);process.exitCode=1});
