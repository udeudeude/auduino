'use strict';
// Model the original arms22 SoftModem falling-edge comparator and Timer2
// receiver, not just an FSK correlation detector. Electrical values are
// explicit hypotheses, NOT measured headphone or circuit properties.
const assert=require('node:assert/strict');
const F=require('../web/fsk.js');
// Arduino Uno, Timer2 prescaler 64: 4 microseconds per tick.
// Original SoftModem.cpp integer division of 1225/4900/7350 periods.
const CLOCK_US=4, TCNT_BIT=204, TCNT_LOW=51, TCNT_HIGH=34;
function comparatorReceive(pcm,{outputPeak=.8,reference=.2,noise=0,clip=Infinity,dc=0,smooth=0}={}){
  // Voltages relative to AIN0 midpoint. AIN1 is positive offset reference.
  // 'smooth' is a simple low-pass proxy, not a model of a specific jack.
  const signal=new Float64Array(pcm.length);
  for(let i=0;i<pcm.length;i++){
    let v=pcm[i]/32767*outputPeak+dc;
    if(noise)v+=noise*Math.sin(i*.919+3);
    if(Number.isFinite(clip))v=Math.max(-clip,Math.min(clip,v));
    signal[i]=smooth>0&&i>0?(1-smooth)*v+smooth*signal[i-1]:v;
  }
  // Analog comparator interrupt is FALLING-edge only (ACSR ACIS1).
  // Linear interpolation between real 44.1kHz PCM samples approximates
  // threshold crossings before quantizing to Timer2's four-microsecond ticks.
  const edges=[];
  for(let i=0;i<signal.length-1;i++){
    const a=signal[i],b=signal[i+1];
    if(a>=reference&&b<reference)
      edges.push((i+(a-reference)/(a-b))*1e6/F.RATE/CLOCK_US);
  }
  let last=0,low=0,high=0,stat=255,recvBits=0,timer=Infinity;
  const recv=[];let rejects=0;
  function consume(){
    let bit;
    if(high>low){high=0;bit=128;}else{low=0;bit=0;}
    if(stat===0){if(!bit)stat++;else stat=255;}
    else if(stat<=8){recvBits>>=1;recvBits|=bit;stat++;}
    else if(stat===9){if(bit)recv.push(recvBits);stat=255;}
    else stat=255;
    if(stat===255)timer=Infinity;
  }
  for(const edge of edges){
    const tick=Math.floor(edge);
    while(timer<=tick){consume();if(timer!==Infinity)timer+=TCNT_BIT;}
    const diff=(tick-last)&255;
    if(diff<4)continue; // Original software's edge-glitch rejection.
    last=tick;
    if(diff>Math.floor(TCNT_LOW*1.10)){rejects++;continue;}
    if(diff>=Math.floor(TCNT_LOW*.85)){
      low=(low+diff)&255;
      if(stat===255&&low>=Math.floor(TCNT_BIT*.5)){
        stat=0;high=0;recvBits=0;
        timer=tick+TCNT_BIT-low;
      }
    }else if(diff<=Math.floor(TCNT_HIGH*1.15)){
      if(stat===255){low=0;high=0;}
      else high=(high+diff)&255;
    }
  }
  return {recv,edges:edges.length,rejects};
}
const HELLO=[72,69,76,76,79];
const pcm=amplitude=>F.samples(HELLO,F.MOBILE_PREAMBLE_BITS,amplitude);
const same=actual=>JSON.stringify(actual)===JSON.stringify(HELLO);
// 22% is acoustically valid FSK, but can create NO comparator edges.
const weak=comparatorReceive(pcm(.22),{outputPeak:.8,reference:.2});
assert.equal(weak.edges,0);
assert.deepEqual(weak.recv,[]);
for(const [level,options] of [
 [.45,{outputPeak:.8,reference:.2,noise:.005,smooth:.08}],
 [.45,{outputPeak:.8,reference:.3,noise:.005,smooth:.08}],
 [.68,{outputPeak:.6,reference:.3,noise:.005,smooth:.08}],
 [.45,{outputPeak:1.2,reference:.2,clip:.3,smooth:.20}]
]){
 const result=comparatorReceive(pcm(level),options);
 assert.deepEqual(result.recv,HELLO,'comparator serial bytes: '+JSON.stringify({level,...options}));
 assert(result.edges>1000,'carrier edges survive conditioning');
}
// At weaker hypothetical phone volume, the lower rung fails and the higher
// rung succeeds. Some combinations fail even at the highest calibration rung.
const low=comparatorReceive(pcm(.45),{outputPeak:.5,reference:.2,smooth:.08});
const raised=comparatorReceive(pcm(.68),{outputPeak:.5,reference:.2,smooth:.08});
assert(!same(low.recv),'45% is not universally sufficient');
assert.deepEqual(raised.recv,HELLO,'upper calibration rung recovers at lower gain');
const tooWeak=comparatorReceive(pcm(.68),{outputPeak:.5,reference:.3,smooth:.08});
assert(!same(tooWeak.recv),'68% does not fix every threshold/cable combination');
// Test byte values with actual generated PCM and the modeled comparator.
const binary=[0,255,85,170,1,128];
assert.deepEqual(comparatorReceive(F.samples(binary,F.MOBILE_PREAMBLE_BITS,.68),
  {outputPeak:.8,reference:.2,smooth:.08}).recv,binary);
console.log('PASS: original SoftModem falling-edge/Timer2 model decodes HELLO and binary');
console.log('PASS: threshold failures and recovery, noise, low-pass, clipping, 5V/3.3V offsets');
