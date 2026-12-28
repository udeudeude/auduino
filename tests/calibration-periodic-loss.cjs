'use strict';
// Periodic analogue/driver dropouts can corrupt every identical retry when the
// retries are evenly spaced. Test actual WAV samples with a separate blind
// receiver, not the encoder's own framing helper or payload decoder.
const assert=require('node:assert/strict');
const F=require('../web/fsk.js');
const {receive}=require('./receiver-sync.cjs');
const hello=[72,69,76,76,79];
const period=F.bits(hello,F.MOBILE_PREAMBLE_BITS).length*F.SAMPLES_PER_BIT;
const regularGap=F.CALIBRATION_RETRY_GAP_SAMPLES;
const oldCycle=period+regularGap;
const wave=F.samples(hello,F.MOBILE_PREAMBLE_BITS,F.CALIBRATION_LEVELS[0]);
const legacy=new Int16Array(period*3+regularGap*2);
for(let attempt=0;attempt<3;attempt++)legacy.set(wave,attempt*oldCycle);
const stride=Math.round(F.calibrationStepSeconds(hello)*F.RATE);
const wav=new DataView(F.calibrationWav(hello));
const revised=new Int16Array(stride);
for(let i=0;i<stride;i++)revised[i]=wav.getInt16(44+i*2,true);
const starts=Array.from({length:3},(_,i)=>F.calibrationAttemptOffsetSamples(hello,i));
assert.deepEqual(starts,[0,oldCycle,2*period+regularGap+F.CALIBRATION_SECOND_RETRY_GAP_SAMPLES]);
assert.equal(starts[2]-2*oldCycle,Math.round(F.RATE*.16),
 'the final retry must move away from the fixed dropout phase');
assert.throws(()=>F.calibrationAttemptOffsetSamples(hello,3),/Invalid calibration attempt/);
function intact(pcm,start){
 try{
  const decoded=receive(pcm.subarray(start,start+period));
  return decoded.length===hello.length&&decoded.every((b,i)=>b===hello[i]);
 }catch(error){return false;}
}
// A 1-bit missing start tone at the same periodic phase. This is a controlled
// synthetic impairment, not a claim about real cable/phone dropout patterns.
const badByteStart=(F.MOBILE_PREAMBLE_BITS+10)*F.SAMPLES_PER_BIT;
for(let attempt=0;attempt<3;attempt++){
 const hit=attempt*oldCycle+badByteStart;
 legacy.fill(0,hit,hit+F.SAMPLES_PER_BIT);
 revised.fill(0,hit,hit+F.SAMPLES_PER_BIT);
}
for(let attempt=0;attempt<3;attempt++)
 assert(!intact(legacy,attempt*oldCycle),
  'equal-spacing baseline unexpectedly survives periodic start-bit loss '+attempt);
assert(!intact(revised,starts[0]),'first revised retry is deliberately impaired');
assert(!intact(revised,starts[1]),'second revised retry is deliberately impaired');
assert(intact(revised,starts[2]),
 'staggered third retry must decode intact HELLO despite periodic dropout');
assert.equal(F.CALIBRATION_ATTEMPTS,3);
console.log('PASS: periodic missing start bits defeat equal gaps but staggered calibration recovers');
