'use strict';
// Verify the real diagnostic WAV, including multiple independent attempts per
// level, using an independently implemented frequency receiver. These are
// software examples, NOT measured voltages or physical success probabilities.
const assert=require('node:assert/strict');
const F=require('../web/fsk.js');
const {receive,channel}=require('./receiver-sync.cjs');
const message=[72,69,76,76,79];
const stages=F.CALIBRATION_LEVELS,attempts=F.CALIBRATION_ATTEMPTS;
assert.deepEqual(Array.from(stages),[0.22,0.45,0.68]);
assert.equal(attempts,3,'three attempts per level prevent one dropout masking a healthy level');
assert.equal(F.CALIBRATION_RETRY_GAP_SAMPLES,F.RATE*0.75);
assert.equal(F.CALIBRATION_SECOND_RETRY_GAP_SAMPLES,Math.round(F.RATE*0.91));
assert(F.CALIBRATION_RETRY_GAP_SAMPLES>=F.RATE*.6,
 'space transmissions so complete three-flash confirmations remain visible');
const data=new DataView(F.calibrationWav(message));
assert.equal(data.getUint32(24,true),44100);
assert.equal(data.getUint16(34,true),16);
const period=F.bits(message,F.MOBILE_PREAMBLE_BITS).length*F.SAMPLES_PER_BIT;
const stride=period*attempts+F.CALIBRATION_RETRY_GAP_SAMPLES+F.CALIBRATION_SECOND_RETRY_GAP_SAMPLES+F.CALIBRATION_GAP_SAMPLES;
assert.equal(F.calibrationStepSeconds(message),stride/F.RATE);
assert.equal(data.getUint32(40,true),stride*stages.length*2);
function assertSilent(from,to,description){
 for(let i=from;i<to;i++)assert.equal(data.getInt16(44+i*2,true),0,description);
}
for(let stage=0;stage<stages.length;stage++){
 const stageStart=stage*stride;
 for(let attempt=0;attempt<attempts;attempt++){
  const start=stageStart+F.calibrationAttemptOffsetSamples(message,attempt);
  const pcm=new Int16Array(period);
  let peak=0,energy=0;
  for(let i=0;i<period;i++){
   const n=data.getInt16(44+(start+i)*2,true);
   pcm[i]=n;
   peak=Math.max(peak,Math.abs(n)/32767);
   energy+=(n/32767)**2;
  }
  assert(peak<=stages[stage]+.0001&&peak>stages[stage]*.90,
   'PCM peak bound '+stage+'/'+attempt);
  const rms=Math.sqrt(energy/period);
  assert(Math.abs(rms-stages[stage]/Math.sqrt(2))<.0002,
   'PCM RMS '+stage+'/'+attempt);
  assert.deepEqual(receive(channel(pcm,{lead:29,scale:1.002,gain:.3,noise:55})),message,
   'independently decoded SoftModem HELLO '+stage+'/'+attempt);
  if(attempt<attempts-1)
   assertSilent(start+period,start+period+
    (attempt===0?F.CALIBRATION_RETRY_GAP_SAMPLES:F.CALIBRATION_SECOND_RETRY_GAP_SAMPLES),
    'silent interattempt observation gap');
 }
 const afterLast=stageStart+F.calibrationAttemptOffsetSamples(message,attempts-1)+period;
 assertSilent(afterLast,stageStart+stride,'silent interlevel observation gap');
 console.log('PASS: '+Math.round(100*stages[stage])+'% independently decoded '+attempts+' receipts');
}
// Hypothetical 5V comparison: AIN0 midpoint 2.50V, AIN1 2.70V.
// The vendor's 3.3V example uses a distinct +300mV threshold.
const crosses=(amplitude,fullScalePeak,bias=2.5,reference=2.7)=>
 bias+amplitude*fullScalePeak>reference;
assert.deepEqual(Array.from(stages,level=>crosses(level,1)),[true,true,true]);
assert.deepEqual(Array.from(stages,level=>crosses(level,.6)),[false,true,true]);
assert.deepEqual(Array.from(stages,level=>crosses(level,.4)),[false,false,true]);
assert.deepEqual(Array.from(stages,level=>crosses(level,.25)),[false,false,false]);
assert(!crosses(.22,.8));
assert(crosses(.45,.8));
assert.deepEqual(Array.from(stages,level=>crosses(level,.8,1.65,1.95)),[false,true,true]);
console.log('PASS: explicit hypothetical 5V/3.3V comparator thresholds');
