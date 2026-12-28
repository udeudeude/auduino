'use strict';
// Adversarial: one lost start-bit tone can erase a byte in SoftModem's raw
// stream. The diagnostic retries must still offer a fully decodable HELLO
// at the SAME voltage, without changing what ordinary Play packet transmits.
const assert=require('node:assert/strict');
const F=require('../web/fsk.js');
const {receive}=require('./receiver-sync.cjs');
const hello=[72,69,76,76,79];
const view=new DataView(F.calibrationWav(hello));
const period=F.bits(hello,F.MOBILE_PREAMBLE_BITS).length*F.SAMPLES_PER_BIT;
const stride=Math.round(F.calibrationStepSeconds(hello)*F.RATE);
const retry=F.CALIBRATION_RETRY_GAP_SAMPLES;
function decodeOrEmpty(pcm){
 try{return receive(pcm);}catch(error){return [];}
}
for(let level=0;level<F.CALIBRATION_LEVELS.length;level++){
 let survived=0;
 for(let attempt=0;attempt<F.CALIBRATION_ATTEMPTS;attempt++){
  const start=level*stride+attempt*(period+retry);
  const pcm=new Int16Array(period);
  for(let i=0;i<period;i++)pcm[i]=view.getInt16(44+(start+i)*2,true);
  if(attempt<2){
   // Simulate absence of all falling comparator edges for one start symbol,
   // for two otherwise clean packets. Do not confuse this with cable testing.
   const lost=(F.MOBILE_PREAMBLE_BITS+2*10)*F.SAMPLES_PER_BIT;
   pcm.fill(0,lost,lost+F.SAMPLES_PER_BIT);
   assert.notDeepEqual(decodeOrEmpty(pcm),hello,'damaged packet is not a valid receipt');
  }else{
   assert.deepEqual(decodeOrEmpty(pcm),hello,'third, independently framed try survives');
   survived++;
  }
 }
 assert.equal(survived,1,'level has a usable receipt after two lost-edge episodes');
}
assert.equal(F.calibrationWav(hello).byteLength,44+view.getUint32(40,true));
assert.equal(F.CALIBRATION_ATTEMPTS,3);
assert.deepEqual(Array.from(F.CALIBRATION_LEVELS),[.22,.45,.68]);
console.log('PASS: repeated original SoftModem diagnostic survives two isolated start-bit edge losses per level');
