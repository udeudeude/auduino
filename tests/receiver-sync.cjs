'use strict';
// Black-box receive test: recover packet boundaries and length from the AUDIO
// without consulting FSK.bits(), payload length, or a caller-provided offset.
const assert = require('node:assert/strict');
const F = require('../web/fsk.js');
const RATE=44100, BAUD=1225, PERIOD=RATE/BAUD, WINDOW=26;
const refs=[4900,7350].map(hz=>Array.from({length:WINDOW},(_,i)=>[
  Math.cos(2*Math.PI*hz*i/RATE),Math.sin(2*Math.PI*hz*i/RATE)
]));
function discriminator(pcm, center) {
  const start=Math.round(center-WINDOW/2);
  if(start<0||start+WINDOW>pcm.length)return 0;
  const energies=refs.map(ref=>{
    let real=0,imag=0;
    for(let i=0;i<WINDOW;i++){
      const x=pcm[start+i];
      real+=x*ref[i][0];imag+=x*ref[i][1];
    }
    return real*real+imag*imag;
  });
  if(energies[0]+energies[1]<1e5)return 0; // silence (or nearly so)
  return (energies[1]-energies[0])/(energies[1]+energies[0]);
}
function fallingEdge(pcm, expected, radius) {
  let found=null;
  for(let t=Math.max(WINDOW,Math.round(expected-radius));t<=Math.round(expected+radius);t++){
    const b=discriminator(pcm,t-5),a=discriminator(pcm,t+5);
    if(b>0.16&&a< -0.16){
      const confidence=(b-a)-Math.abs(discriminator(pcm,t))*0.4;
      const rating=confidence-0.04*Math.abs(t-expected);
      if(!found||rating>found.rating)found={time:t,rating};
    }
  }
  return found?.time??null;
}
function receive(pcm){
  // Detect high-frequency carrier, then the first falling tone transition.
  let initial=null,consecutiveHigh=0,armed=false;
  for(let t=WINDOW;t<pcm.length-WINDOW;t+=4){
    const score=discriminator(pcm,t);
    if(score>0.35){consecutiveHigh+=4;if(consecutiveHigh>=PERIOD*12)armed=true;}
    else if(score< -0.35&&armed){
      initial=fallingEdge(pcm,t-8,PERIOD);
      if(initial!==null)break;
      consecutiveHigh=0;armed=false;
    }else if(score<=0.35&&!armed)consecutiveHigh=0;
  }
  assert.notEqual(initial,null,'autonomous start-bit acquisition');
  let start=initial;
  const received=[];
  for(let count=0;count<1000;count++){
    const frame=[];
    for(let bit=0;bit<10;bit++){
      const score=discriminator(pcm,start+(bit+.5)*PERIOD);
      frame.push(score>0?1:0);
      assert(Math.abs(score)>0.25,'unreliable symbol '+count+':'+bit+' (score '+score+')');
    }
    assert.equal(frame[0],0,'start bit '+count);
    assert.equal(frame[9],1,'stop bit '+count);
    let byte=0;
    for(let bit=0;bit<8;bit++)byte|=frame[bit+1]<<bit;
    received.push(byte);
    const next=fallingEdge(pcm,start+PERIOD*10,PERIOD*.42);
    if(next===null)break;
    start=next;
  }
  return received;
}
function channel(pcm,{lead=0,clip=0,scale=1,gain=1,noise=0}={}){
  // Deterministic interpolation models a playback/capture clock mismatch.
  const n=Math.floor((pcm.length-clip)*scale);
  const out=new Float64Array(lead+n+200);
  for(let i=0;i<n;i++){
    const pos=clip+i/scale,idx=Math.floor(pos),f=pos-idx;
    const value=(pcm[idx]||0)*(1-f)+(pcm[idx+1]||0)*f;
    out[lead+i]=gain*value +noise*Math.sin((i*13+3)*.891);
  }
  return out;
}
// Independent signal source: SoftModem's Arduino TX is a square-wave output,
// unlike the sine-wave WAV transmitter. It emits 4 or 6 cycles per symbol and
// only one trailing high symbol. This fixture contains no Auduino encoder calls.
function squareWaveReference(bytes,phase=0){
  const sequence=Array(49).fill(1);
  for(const value of bytes){
    sequence.push(0);
    for(let bit=0;bit<8;bit++)sequence.push((value>>>bit)&1);
    sequence.push(1);
  }
  sequence.push(1);
  const output=new Float64Array(sequence.length*36);
  for(let symbol=0;symbol<sequence.length;symbol++){
    const cycles=sequence[symbol]?6:4;
    for(let i=0;i<36;i++)
      output[symbol*36+i]=Math.sin(phase+2*Math.PI*cycles*i/36)>=0?12000:-12000;
  }
  return output;
}
const cases=[
  {name:'unmodified'},
  {name:'non-symbol-aligned leading silence',lead:73},
  {name:'partial preamble clipped',clip:420,lead:17},
  {name:'quiet noise',gain:.2,noise:80,lead:41},
  {name:'slower recording clock',scale:1.006,lead:19},
  {name:'faster recording clock',scale:.994,lead:113},
];
if(require.main===module){
for(const bytes of [[72,69,76,76,79],[0,255,85,170,1,128],Array.from({length:256},(_,i)=>i)]){
  for(const {name,...settings} of cases){
    const actual=receive(channel(F.samples(bytes),settings));
    assert.deepEqual(actual,bytes,bytes.length+' bytes: '+name);
    console.log('PASS: '+bytes.length+' bytes, blind acquisition, '+name);
  }
  for(const phase of [0,Math.PI/3]){
    const actual=receive(channel(squareWaveReference(bytes,phase),{lead:39,gain:.33,noise:70,scale:1.002}));
    assert.deepEqual(actual,bytes,bytes.length+' bytes: independent square-wave sender');
    console.log('PASS: '+bytes.length+' bytes, independent square-wave sender, phase '+phase.toFixed(2));
  }
}
console.log('PASS: 24 autonomous acquisition and independent square-wave interoperability tests');

}
module.exports={receive,channel};
