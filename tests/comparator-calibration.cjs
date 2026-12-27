'use strict';
// Validate the complete fixed signal-check WAV with an independent receiver.
// Threshold examples below are hypothetical electrical models, NOT hardware
// measurement or a claim that any particular phone produces these voltages.
const assert=require('node:assert/strict');
const F=require('../web/fsk.js');
const {receive,channel}=require('./receiver-sync.cjs');
const message=[72,69,76,76,79];
const stages=F.CALIBRATION_LEVELS;
assert.deepEqual(Array.from(stages),[0.22,0.45,0.68]);
const wave=F.calibrationWav(message);
const data=new DataView(wave);
assert.equal(data.getUint32(24,true),44100);
assert.equal(data.getUint16(34,true),16);
const period=F.bits(message,F.MOBILE_PREAMBLE_BITS).length*F.SAMPLES_PER_BIT;
const stride=period+F.CALIBRATION_GAP_SAMPLES;
assert.equal(F.calibrationStepSeconds(message),stride/F.RATE);
assert.equal(data.getUint32(40,true),stride*stages.length*2);
for(let stage=0;stage<stages.length;stage++){
 const pcm=new Int16Array(period);
 let peak=0, energy=0;
 for(let i=0;i<period;i++){
  const n=data.getInt16(44+(stage*stride+i)*2,true);
  pcm[i]=n;
  peak=Math.max(peak,Math.abs(n)/32767);
  energy+=(n/32767)**2;
 }
 // These tones have 6 or 9 samples per cycle; sampled peaks need not reach
 // the analytic sine amplitude. RMS is exactly predictable over full symbols.
 assert(peak<=stages[stage]+.0001&&peak>stages[stage]*.90,'PCM peak bound '+stage);
 const rms=Math.sqrt(energy/period);
 assert(Math.abs(rms-stages[stage]/Math.sqrt(2))<.0002,'PCM RMS calibrated at '+stage);
 for(let i=period;i<stride;i++)
  assert.equal(data.getInt16(44+(stage*stride+i)*2,true),0,'silent observation gap');
 const actual=receive(channel(pcm,{lead:29,scale:1.002,gain:.3,noise:55}));
 assert.deepEqual(actual,message,'fresh SoftModem HELLO packet '+stage);
 console.log('PASS: '+Math.round(100*stages[stage])+'% packet independently decoded; silence preserved');
}
// The original 5 V receiver uses an AC midpoint near 2.50 V and a
// comparator reference at 2.70 V: +0.30 V peak is required. This models
// only the threshold, with no claims about a particular phone's output.
const crosses=(amplitude,fullScalePeak)=>2.5+amplitude*fullScalePeak>2.7;
assert.deepEqual(Array.from(stages,level=>crosses(level,1)),[false,true,true]);
assert.deepEqual(Array.from(stages,level=>crosses(level,.6)),[false,false,true]);
assert.deepEqual(Array.from(stages,level=>crosses(level,.4)),[false,false,false]);
assert(crosses(.45,1),'new Play default crosses in the illustrative 1V-peak model');
assert(!crosses(.22,1),'old Play default misses in the illustrative 1V-peak model');
console.log('PASS: explicit comparator-margin cases reveal previous low-level default');
