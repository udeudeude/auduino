'use strict';
// Independent correlation-based FSK receiver used ONLY for test verification.
// Does not call Auduino's bit/framing decoder (there is none).
const assert = require('assert');
const F = require('../web/fsk.js');
function energy(signal, start, n, freq) {
  let re=0, im=0;
  for (let i=0;i<n;i++) {
    const a=2*Math.PI*freq*i/44100;
    re+=signal[start+i]*Math.cos(a);
    im+=signal[start+i]*Math.sin(a);
  }
  return re*re+im*im;
}
function decode(signal,preamble,bytes) {
  const bits=[];
  for(let k=0;k<preamble+bytes*10+1;k++) {
    const start=k*36;
    bits.push(energy(signal,start,36,7350)>energy(signal,start,36,4900)?1:0);
  }
  const result=[];
  for(let j=0;j<bytes;j++){
    const o=preamble+j*10;
    assert.equal(bits[o],0,'start bit');
    assert.equal(bits[o+9],1,'stop bit');
    let b=0;
    for(let i=0;i<8;i++)b|=bits[o+1+i]<<i;
    result.push(b);
  }
  return result;
}
for(const data of [
  [72,69,76,76,79],
  [0,255,85,170,1,128],
  Array.from({length:256},(_,i)=>i)
]){
  const pcm=F.samples(data,40,0.22);
  assert.deepStrictEqual(decode(pcm,40,data.length),data);
  console.log('PASS independent frequency detector:',data.length,'bytes');
}
const wav=F.wav([72,69,76,76,79]);
assert.equal(new DataView(wav).getUint32(24,true),44100);
console.log('PASS WAV header');
