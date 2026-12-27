'use strict';
// Exercise the ORIGINAL Public Lab WebJack decoder, not the Auduino receiver.
// CI downloads src/decoder.js pinned to publiclab/webjack commit 90b5a2c.
// The upstream decoder is GPL-3.0; it is loaded at test time, not vendored.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../web/fsk.js');
const decoderPath=process.argv[2];
if(!decoderPath)throw Error('Pass path to pinned upstream WebJack src/decoder.js');
const source=fs.readFileSync(decoderPath,'utf8')
  .replace('var bitlengths = demod(samples);',
    'var bitlengths = demod(samples); if(bitlengths.length) console.log("upstream transitions",bitlengths);');
const sandbox={console,WebJack:{},Class:{extend(proto){
  function Decoder(args){proto.init.call(this,args);}
  return Decoder;
}}};
vm.runInNewContext(source,sandbox,{filename:'upstream-webjack-decoder.js'});
assert.equal(typeof sandbox.WebJack.Decoder,'function');

function frame(bytes,preamble,postamble){
  return F.samples(bytes,preamble,.45,postamble);
}
function listen(pcm,chunkSize=8192){
  // Prime WebJack's initial INACTIVE state with a short unrelated low tone.
  // Without a prior transition its first carrier end is discarded. The warmup
  // is shorter than the 12-bit minimum preamble, so it cannot impersonate one.
  const lead=4*36;
  const mic=new Int16Array(lead+pcm.length);
  for(let i=0;i<lead;i++)mic[i]=Math.round(0.45*32767*Math.sin(2*Math.PI*4900*i/44100));
  mic.set(pcm,lead);
  pcm=mic;
  const received=[];
  const decoder=new sandbox.WebJack.Decoder({
    sampleRate:44100,baud:1225,freqLow:4900,freqHigh:7350,
    softmodem:true,raw:true,debug:false,
    onReceive(bytes){received.push(...Array.from(bytes));}
  });
  for(let start=0;start<pcm.length;start+=chunkSize){
    const block=new Float32Array(chunkSize);
    const slice=pcm.subarray(start,Math.min(start+chunkSize,pcm.length));
    for(let i=0;i<slice.length;i++)block[i]=slice[i]/32767;
    decoder.decode(block);
  }
  return received;
}
for(const bytes of [[72,69,76,76,79],[0,255,85,170,1,128]]){
  const cases=[
    ['Auduino WebJack tail, 7 mark bits',frame(bytes,F.PREAMBLE_BITS,F.POSTAMBLE_BITS)],
    ['Upstream SoftModem tail, 1 mark bit',frame(bytes,F.PREAMBLE_BITS,1)],
    ['Padded upstream mark and low push',null]
  ];
  const base=frame(bytes,F.PREAMBLE_BITS,1);
  // A single LOW push bit triggers a transition to flush the last HIGH run.
  const low=new Int16Array(36);
  for(let i=0;i<36;i++)low[i]=Math.round(0.45*32767*Math.sin(2*Math.PI*4900*i/44100));
  const padded=new Int16Array(base.length+low.length);
  padded.set(base);padded.set(low,base.length);cases[2][1]=padded;
  for(const [name,pcm] of cases){
    const result=listen(pcm);
    console.log(JSON.stringify({bytes:bytes.length,variant:name,received:result}));
    if(name==='Padded upstream mark and low push')
      assert.deepEqual(result,bytes,'Upstream decoder should recover a boundary-terminated reference frame');
  }
}
