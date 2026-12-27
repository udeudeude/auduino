'use strict';
// Decode actual Auduino browser-generated WAV with ORIGINAL Public Lab WebJack.
// CI downloads decoder.js at immutable upstream commit 90b5a2c (GPL-3.0).
// Not the Auduino independent receiver, and no upstream code is vendored.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../web/fsk.js');
const decoderPath=process.argv[2];
if(!decoderPath)throw Error('Pass pinned upstream WebJack decoder.js file path');
const sandbox={WebJack:{},Class:{extend(proto){
  function Decoder(args){proto.init.call(this,args);}
  return Decoder;
}}};
vm.runInNewContext(fs.readFileSync(decoderPath,'utf8'),sandbox,
  {filename:'upstream-webjack-decoder.js'});
assert.equal(typeof sandbox.WebJack.Decoder,'function');

function listen(pcm,chunkSize=8192){
  // The upstream decoder starts INACTIVE, normally primed by microphone audio.
  // Provide 4 symbols of unrelated LOW tone to produce an initial transition.
  // This is too short to qualify as a WebJack preamble (minimum 12 symbols).
  const lead=4*36;
  const mic=new Int16Array(lead+pcm.length);
  for(let i=0;i<lead;i++)
    mic[i]=Math.round(0.45*32767*Math.sin(2*Math.PI*4900*i/44100));
  mic.set(pcm,lead);
  const received=[];
  const decoder=new sandbox.WebJack.Decoder({
    sampleRate:44100,baud:1225,freqLow:4900,freqHigh:7350,
    softmodem:true,raw:true,debug:false,
    onReceive(bytes){received.push(...Array.from(bytes));}
  });
  for(let start=0;start<mic.length;start+=chunkSize){
    const block=new Float32Array(chunkSize);
    const n=Math.min(chunkSize,mic.length-start);
    for(let i=0;i<n;i++)block[i]=mic[start+i]/32767;
    decoder.decode(block);
  }
  return received;
}
function wavPcm(wav){
  const v=new DataView(wav);
  assert.equal(v.getUint32(24,true),44100);
  assert.equal(v.getUint16(34,true),16);
  const n=v.getUint32(40,true)/2;
  assert.equal(n*2+44,wav.byteLength);
  const pcm=new Int16Array(n);
  for(let i=0;i<n;i++)pcm[i]=v.getInt16(44+2*i,true);
  return pcm;
}
async function browserWav(message){
  const html=fs.readFileSync(require('node:path').join(__dirname,'../web/index.html'),'utf8');
  const script=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),m=>m[1])
    .find(s=>s.includes("getElementById('send')"));
  assert(script,'single browser playback controller exists');
  const els={message:{value:message},volume:{value:'0.45'},level:{textContent:'45%'},
    receiver:{value:'webjack'},send:{},check:{disabled:false},
    stop:{},download:{},status:{textContent:'Ready'}};
  const player={pause(){},async play(){},currentTime:0,src:'',
    removeAttribute(name){assert.equal(name,'src');this.src='';},
    load(){this.currentTime=0;}};
  els.player=player;
  const objects=new Map();let id=0,downloadUrl=null;
  const url={createObjectURL(blob){const key='blob:local-'+(++id);
    objects.set(key,blob);return key;},revokeObjectURL(){}};
  const document={
    getElementById(key){if(!(key in els))throw Error('Missing '+key);return els[key];},
    createElement(){return {click(){downloadUrl=this.href;}};}
  };
  vm.runInNewContext(script,{document,URL:url,Blob,AuduinoFSK:F,
    setTimeout(){},window:{addEventListener(){}}});
  await els.send.onclick();
  assert.match(els.status.textContent,/Playing encoded packet/);
  const playing=wavPcm(await objects.get(player.src).arrayBuffer());
  els.download.onclick();
  const saved=wavPcm(await objects.get(downloadUrl).arrayBuffer());
  assert.deepEqual(saved,playing,'Save WAV preserves WebJack terminal symbol');
  return playing;
}
(async()=>{
  const cases=[
    ['H',[72]],
    ['HELLO',[72,69,76,76,79]],
    ['Auduino',[65,117,100,117,105,110,111]]
  ];
  for(const [message,expected] of cases){
    const before=F.samples(expected,F.PREAMBLE_BITS,.45,F.POSTAMBLE_BITS);
    assert.notDeepEqual(listen(before),expected,
      'old 7-mark-bit trailer leaves complete message buffered in original decoder');
    const actual=await browserWav(message);
    assert.equal(actual.length,
      (F.WEBJACK_WAKE_BITS+F.PREAMBLE_BITS+expected.length*10+F.WEBJACK_POSTAMBLE_BITS+F.WEBJACK_TERMINATOR_BITS)*36);
    for(const clippedMs of [0,75,150,220,285,300,315,330,340]){
      const clipped=actual.subarray(Math.round(44100*clippedMs/1000));
      assert.deepEqual(listen(clipped),expected,
        'unmodified upstream WebJack must receive full packet with '+clippedMs+' ms missing from start');
    }
    const unguarded=F.samples(expected,F.PREAMBLE_BITS,.45,
      F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS);
    assert.notDeepEqual(listen(unguarded.subarray(Math.round(44100*.075))),expected,
      'old browser mode loses packet after 75ms of startup clipping');
    if(message==='HELLO'){
      // Regression: a full-length continuous LOW wake is still vulnerable.
      // The original continuous-LOW wake must still be reproducible explicitly.
      const oldLowWake=F.samples(expected,F.PREAMBLE_BITS,.45,
        F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS,F.WEBJACK_WAKE_BITS,'low');
      const oldFailures=[300,315,330,340].filter(ms=>
        JSON.stringify(listen(oldLowWake.subarray(Math.round(44100*ms/1000))))!==JSON.stringify(expected));
      assert(oldFailures.length>0,'old continuous LOW wake must reproduce false acquisition');
      // Original WebJack PREAMBLE state checks run length, not tone polarity.
      // A clipped 250ms LOW wake leaves ~37 bits, within its 12..69 window,
      // falsely acquiring before the real 49-bit HIGH preamble.
      const insufficientWake=F.samples(expected,F.PREAMBLE_BITS,.45,
        F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS,Math.ceil(F.BAUD*.250));
      assert.notDeepEqual(listen(insufficientWake.subarray(Math.round(44100*.220))),expected,
        '250ms LOW wake falsely acquires when clipped to a 30ms run');
    }
    console.log('PASS: original WebJack decoder received exact '+message+' even after 340ms startup clipping');
  }
  // The unmodified upstream decoder silently corrupts 60-byte streams
  // (first error near byte 43) despite accepting short HELLO packets.
  // Test the ACTUAL browser controller and decoded bytes, not only an ideal
  // symbol stream. Multiple 32-byte WebJack frames must arrive in order.
  for(const message of ['A'.repeat(60),
    Array.from({length:60},(_,i)=>String.fromCharCode(65+i%26)).join('')]){
    const expected=Array.from(message,c=>c.charCodeAt(0));
    const unframed=F.samples(expected,F.PREAMBLE_BITS,.45,
      F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS,
      F.WEBJACK_WAKE_BITS,'bursts');
    assert.notDeepEqual(listen(unframed),expected,
      'original WebJack must expose the long-stream corruption regression');
    const actual=await browserWav(message);
    const first=(F.WEBJACK_WAKE_BITS+F.PREAMBLE_BITS+
      F.WEBJACK_FRAME_BYTES*10+F.WEBJACK_POSTAMBLE_BITS+
      F.WEBJACK_TERMINATOR_BITS)*F.SAMPLES_PER_BIT;
    const second=(F.WEBJACK_INTERFRAME_WAKE_BITS+F.PREAMBLE_BITS+
      (expected.length-F.WEBJACK_FRAME_BYTES)*10+
      F.WEBJACK_POSTAMBLE_BITS+F.WEBJACK_TERMINATOR_BITS)*F.SAMPLES_PER_BIT;
    assert.equal(actual.length,first+second,
      'one output WAV contains two complete reacquisition frames');
    for(const chunkSize of [4096,8192]){
      for(const clippedMs of [0,220,340]){
        assert.deepEqual(listen(actual.subarray(Math.round(F.RATE*clippedMs/1000)),chunkSize),
          expected,'upstream WebJack 60-byte packet: '+chunkSize+
          '-sample buffers, '+clippedMs+'ms startup loss');
      }
    }
  }
  for(const data of [Array(60).fill(0),Array(60).fill(255),
    Array.from({length:60},(_,i)=>i)]){
    assert.deepEqual(listen(F.webjackSamples(data),8192),data,
      'original WebJack also decodes the segmented binary bytes');
  }
  console.log('PASS: upstream WebJack receives long browser packets and 60-byte binary data');
  const binary=[0,255,85,170,1,128];
  for(const data of [[0],[255],binary]){
    const guarded=F.samples(data,F.PREAMBLE_BITS,.45,
      F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS,F.WEBJACK_WAKE_BITS,'bursts');
    for(const clippedMs of [0,150,220,300,330,340]){
      assert.deepEqual(listen(guarded.subarray(Math.round(44100*clippedMs/1000))),data,
        'real upstream WebJack preserves raw bytes and wake guard after '+clippedMs+'ms clipping');
    }
  }
  assert.deepEqual(listen(F.samples(binary,F.PREAMBLE_BITS,.45,
    F.WEBJACK_POSTAMBLE_BITS,F.WEBJACK_TERMINATOR_BITS)),binary,
    'unmodified upstream WebJack decoder also receives arbitrary raw bytes');
  assert.equal(F.bits([72],F.PREAMBLE_BITS,1,1).at(-1),0,'final tone is LOW');
  assert.equal(F.bits([72],F.PREAMBLE_BITS,1,1).at(-2),1,'penultimate tone is HIGH');
  assert.equal(F.bits([72],F.MOBILE_PREAMBLE_BITS).at(-1),1,
    'Arduino mode must not inherit the browser-only LOW terminator');
  console.log('PASS: raw binary and original Arduino framing remain intact');
})().catch(error=>{console.error(error);process.exitCode=1});
