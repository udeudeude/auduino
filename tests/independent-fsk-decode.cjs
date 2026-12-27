'use strict';
// Independent correlation receiver: it reads actual PCM/saved WAV samples,
// never AuduinoFSK.bits(), and checks every expected symbol.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const F = require('../web/fsk.js');
const BAUD=1225, RATE=44100, SPB=RATE/BAUD, LOW=4900, HIGH=7350;
function energy(signal, start, n, freq) {
  let re=0, im=0;
  for (let i=0;i<n;i++) {
    const a=2*Math.PI*freq*i/RATE;
    re+=signal[start+i]*Math.cos(a);
    im+=signal[start+i]*Math.sin(a);
  }
  return re*re+im*im;
}
function demodulate(signal, start=0) {
  const symbols=Math.floor((signal.length-start)/SPB), bits=[];
  for(let k=0;k<symbols;k++) {
    const offset=start+k*SPB;
    bits.push(energy(signal,offset,SPB,HIGH)>energy(signal,offset,SPB,LOW)?1:0);
  }
  return bits;
}
function decode(signal, expected, start=0) {
  const bits=demodulate(signal,start);
  const pre=Math.ceil(0.040*BAUD),post=Math.ceil(0.005*BAUD);
  const total=pre+expected.length*10+post;
  assert.equal(bits.length,total,'complete preamble, 8N1 payload, and postamble');
  assert(bits.slice(0,pre).every(b=>b===1),'40 ms mark preamble');
  assert(bits.slice(total-post).every(b=>b===1),'5 ms mark trailer');
  const received=[];
  for(let j=0;j<expected.length;j++) {
    const o=pre+j*10;
    assert.equal(bits[o],0,`byte ${j} start`);
    assert.equal(bits[o+9],1,`byte ${j} stop`);
    let b=0;
    for(let i=0;i<8;i++)b|=bits[o+1+i]<<i;
    received.push(b);
  }
  assert.deepEqual(received,expected,'all bytes recovered');
}
const vectors=[
  [72,69,76,76,79],
  [0,255,85,170,1,128],
  Array.from({length:256},(_,i)=>i)
];
let n=0;
for(const bytes of vectors) {
  const sample=F.samples(bytes);
  decode(sample,bytes);
  const wav=F.wav(bytes);
  const view=new DataView(wav);
  assert.equal(view.getUint32(24,true),44100);
  assert.equal(view.getUint16(34,true),16);
  assert.equal(view.getUint32(40,true),sample.length*2);
  const fromWav=new Int16Array(sample.length);
  for(let i=0;i<sample.length;i++)fromWav[i]=view.getInt16(44+i*2,true);
  decode(fromWav,bytes);
  // Synthetic time offset, attenuation, and noise with known bit boundaries.
  // This is not a test of autonomous receiver clock recovery.
  const lead=19, damaged=new Float64Array(sample.length+lead);
  for(let i=0;i<sample.length;i++)damaged[i+lead]=sample[i]*0.25+Math.sin(i*0.919)*55;
  decode(damaged,bytes,lead);
  n+=3;
  console.log(`PASS: ${bytes.length}-byte stream (PCM, saved WAV, attenuated/noisy recording)`);
}
assert.equal(F.PREAMBLE_BITS,49);
assert.equal(F.POSTAMBLE_BITS,7);
assert.equal(F.bits([0]).length,49+10+7);
for(const [args,expected] of [ [[0],false],[[256],true], [[-1],true] ]) {
  let failed=false;
  try { F.bits(args); } catch { failed=true; }
  assert.equal(failed,expected);
}
console.log(`PASS: ${n} independent frequency-correlation decodes; 49-bit preamble, 7-bit trailer`);
// Browser global export and CommonJS export must both exist.
const sandbox={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../web/fsk.js'),'utf8'),sandbox);
assert.equal(typeof sandbox.window.AuduinoFSK.wav,'function');
assert.equal(sandbox.window.AuduinoFSK.PREAMBLE_BITS,49);
console.log('PASS: CommonJS export and browser-global export both available');
