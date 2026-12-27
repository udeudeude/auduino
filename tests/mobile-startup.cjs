'use strict';
// Attack the browser's actual generated packet, NOT a synthetic preamble array.
// Once a mobile audio route wakes up, the beginning of playback may be missing.
// A long HIGH carrier must keep the complete original 8N1 payload intact.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const F=require('../web/fsk.js');
const {receive,channel}=require('./receiver-sync.cjs');
const bytes=[72,69,76,76,79];

function fromWave(wav){
  const v=new DataView(wav);
  assert.equal(v.getUint32(24,true),44100,'standard WAV sample rate');
  assert.equal(v.getUint16(34,true),16,'16-bit WAV');
  const n=v.getUint32(40,true)/2;
  assert.equal(n*2+44,wav.byteLength,'WAV sample count');
  const pcm=new Int16Array(n);
  for(let i=0;i<n;i++)pcm[i]=v.getInt16(44+i*2,true);
  return pcm;
}

async function browserWave(){
  const html=fs.readFileSync(path.join(__dirname,'../web/index.html'),'utf8');
  const js=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert(js,'mobile control script exists');
  const els={message:{value:'HELLO'},volume:{value:'0.22'},level:{textContent:'45%'},receiver:{value:'arduino'},send:{},check:{},download:{},stop:{},status:{textContent:''}};
  const player={pause(){},async play(){},currentTime:0,
 removeAttribute(name){assert.equal(name,'src');this.src='';},
 load(){this.currentTime=0;}};
  els.player=player;
  const blobs=new Map();let id=0;
  const url={createObjectURL(blob){const key='blob:'+ ++id;blobs.set(key,blob);return key;},revokeObjectURL(){}};
  const document={getElementById(k){return els[k];},createElement(){throw Error('Unexpected download')}};
  vm.runInNewContext(js,{document,URL:url,Blob,AuduinoFSK:F,window:{addEventListener(){}},setTimeout(){}});
  await els.send.onclick();
  assert.equal(els.status.textContent,'Playing encoded packet','actual browser controller played');
  return (await blobs.get(player.src).arrayBuffer());
}

(async()=>{
  assert.equal(F.PREAMBLE_BITS,49,'reference NeoCat carrier unchanged');
  assert.equal(F.MOBILE_PREAMBLE_BITS,307,'250 ms at 1225 baud, rounded up');
  const pcm=fromWave(await browserWave());
  assert.equal(pcm.length,(307+bytes.length*10+7)*36,'UI encodes startup guard without payload changes');
  const variants=[
    {name:'no loss',clip:0},
    {name:'75 ms clipped',clip:Math.round(44100*.075)},
    {name:'150 ms clipped',clip:Math.round(44100*.150)},
    {name:'200 ms clipped',clip:Math.round(44100*.200)},
    {name:'220 ms clipped, attenuated and clock-skewed',clip:Math.round(44100*.220),gain:.35,noise:60,scale:1.002,lead:53}
  ];
  for(const {name,...settings} of variants){
    const actual=receive(channel(pcm,settings));
    assert.deepEqual(actual,bytes,name);
    console.log('PASS: browser WAV '+name+' recovers exact HELLO');
  }
  // The old 40 ms carrier is insufficient if playback loses its first 75 ms.
  // A failed acquisition or incomplete payload is expected in that case.
  const legacy=channel(F.samples(bytes),{clip:Math.round(44100*.075)});
  let lost=false;
  try {
    const actual=receive(legacy);
    lost=actual.length!==bytes.length||bytes.some((b,i)=>actual[i]!==b);
  }catch{lost=true;}
  assert(lost,'regression fixture demonstrates original mobile startup vulnerability');
  console.log('PASS: reference 40 ms preamble cannot recover a 75 ms startup loss');
})().catch(e=>{console.error(e);process.exitCode=1});
