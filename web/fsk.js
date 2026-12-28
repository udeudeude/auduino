/* Auduino offline FSK encoder. Original implementation based on the documented
 * SoftModem framing: 1225 baud, 4900/7350 Hz, 8N1, least-significant bit first.
 * No upstream code copied. */
(function(root){
'use strict';
var RATE=44100, BAUD=1225, SAMPLES_PER_BIT=36;
// The 40 ms preamble is NeoCat/WebJack's reference waveform. A longer preamble
// is valid SoftModem carrier: the original Arduino receiver waits for the first
// LOW start bit, so prolonged HIGH carrier does not alter byte framing.
var PREAMBLE_BITS=Math.ceil(BAUD*0.040);
// Mobile audio paths can lose samples while the output wakes up. Keep the first
// byte behind a 250 ms HIGH carrier, not silence, to tolerate initial clipping.
// This is a conservative engineering guard, NOT a measured iOS cutoff.
var MOBILE_PREAMBLE_BITS=Math.ceil(BAUD*0.250);
var POSTAMBLE_BITS=Math.ceil(BAUD*0.005);
// Original WebJack streaming decoder flushes its last byte only after a tone
// transition. A single HIGH push symbol followed by one LOW termination symbol
// is used for the browser receiver. This must not alter Arduino SoftModem mode.
var WEBJACK_POSTAMBLE_BITS=1, WEBJACK_TERMINATOR_BITS=1;
// WebJack acquires ANY 12..69-bit tone run, regardless of its frequency.
// A continuous LOW wake can become a false preamble if its beginning is
// clipped to 12..69 bits. Alternate four LOW and four HIGH bits instead;
// no wake run can qualify as a carrier, while the audio route stays active.
// Keep a final LOW run so the true 49-bit HIGH acquisition carrier is intact.
var WEBJACK_WAKE_BITS=Math.ceil(BAUD*0.350);
var WEBJACK_WAKE_BURST_BITS=4;
var WEBJACK_FRAME_BYTES=32;
var WEBJACK_INTERFRAME_WAKE_BITS=64; // 52 ms of bounded-tone reacquisition.
// Test three bounded signal levels against the receiver's analogue threshold.
// Percentages describe PCM full scale, not an assured headphone voltage.
var CALIBRATION_LEVELS=Object.freeze([0.22,0.45,0.68]);
var CALIBRATION_GAP_SAMPLES=RATE*2; // Leave time to identify each voltage level.
// A single damaged comparator edge can ruin a raw 8N1 receipt. Repeat only
// the fixed diagnostic HELLO, NEVER arbitrary user commands (side effects).
// A 750ms silent spacing lets the Uno finish its 600ms three-flash proof.
var CALIBRATION_ATTEMPTS=3;
var CALIBRATION_RETRY_GAP_SAMPLES=Math.round(RATE*0.75);
var CALIBRATION_SECOND_RETRY_GAP_SAMPLES=Math.round(RATE*0.91);
// Unequal retry gaps avoid locking three identical diagnostic attempts to a
// periodic dropout or comparator disturbance. Both leave >600 ms for the LED
// receipt proof; ordinary command transmissions remain single-shot.
function bits(bytes,preamble,postamble,terminator,wake,wakePattern){
  if(preamble===undefined)preamble=PREAMBLE_BITS;
  if(postamble===undefined)postamble=POSTAMBLE_BITS;
  if(terminator===undefined)terminator=0;
  if(wake===undefined)wake=0;
  if(wakePattern===undefined)wakePattern='low';
  if(!Number.isInteger(preamble)||preamble<1||preamble>4096)throw Error('Invalid preamble');
  if(!Number.isInteger(postamble)||postamble<1||postamble>4096)throw Error('Invalid postamble');
  if(!Number.isInteger(terminator)||terminator<0||terminator>1)throw Error('Invalid terminator');
  if(!Number.isInteger(wake)||wake<0||wake>4096)throw Error('Invalid wake-up');
  if(wakePattern!=='low'&&wakePattern!=='bursts')throw Error('Invalid wake pattern');
  var wakeBits=Array(wake).fill(0);
  if(wakePattern==='bursts'&&wake>0){
    var pair=2*WEBJACK_WAKE_BURST_BITS;
    // Keep at least one trailing LOW bit, even for a whole-number-of-pairs
    // wake length. This prevents the final HIGH burst merging with carrier.
    var paired=Math.floor((wake-1)/pair)*pair;
    for(var i=0;i<paired;i++)wakeBits[i]=Math.floor(i/WEBJACK_WAKE_BURST_BITS)%2;
  }
  var out=wakeBits.concat(Array(preamble).fill(1));
  for(var byteIndex=0;byteIndex<bytes.length;byteIndex++){
    var b=bytes[byteIndex];
    if(!Number.isInteger(b)||b<0||b>255)throw Error('Invalid byte');
    out.push(0);
    for(var i=0;i<8;i++)out.push((b>>i)&1);
    out.push(1);
  }
  for(var i=0;i<postamble;i++)out.push(1);
  for(var i=0;i<terminator;i++)out.push(0);
  return out;
}
function samples(bytes,preamble,amplitude,postamble,terminator,wake,wakePattern){
  if(preamble===undefined)preamble=PREAMBLE_BITS;
  if(amplitude===undefined)amplitude=0.22;
  if(postamble===undefined)postamble=POSTAMBLE_BITS;
  if(terminator===undefined)terminator=0;
  if(wake===undefined)wake=0;
  if(wakePattern===undefined)wakePattern='low';
  if(!(amplitude>0&&amplitude<=0.8))throw Error('Invalid amplitude');
  var sequence=bits(bytes,preamble,postamble,terminator,wake,wakePattern);
  var pcm=new Int16Array(sequence.length*SAMPLES_PER_BIT);
  var phase=0, index=0;
  for(var bitIndex=0;bitIndex<sequence.length;bitIndex++){
    var bit=sequence[bitIndex];
    var step=2*Math.PI*(bit?7350:4900)/RATE;
    for(var j=0;j<SAMPLES_PER_BIT;j++){
      pcm[index++]=Math.round(Math.sin(phase)*amplitude*32767);
      phase+=step;
      if(phase>=2*Math.PI)phase-=2*Math.PI;
    }
  }
  return pcm;
}
function wavFromSamples(pcm){
  var buffer=new ArrayBuffer(44+pcm.length*2);
  var view=new DataView(buffer);
  function str(offset,s){for(var i=0;i<s.length;i++)view.setUint8(offset+i,s.charCodeAt(i));}
  str(0,'RIFF');view.setUint32(4,36+pcm.length*2,true);str(8,'WAVE');
  str(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);
  view.setUint16(22,1,true);view.setUint32(24,RATE,true);
  view.setUint32(28,RATE*2,true);view.setUint16(32,2,true);
  view.setUint16(34,16,true);str(36,'data');view.setUint32(40,pcm.length*2,true);
  for(var i=0;i<pcm.length;i++)view.setInt16(44+i*2,pcm[i],true);
  return buffer;
}
function wav(bytes,preamble,amplitude,postamble,terminator,wake,wakePattern){
  if(preamble===undefined)preamble=PREAMBLE_BITS;
  if(amplitude===undefined)amplitude=0.22;
  if(postamble===undefined)postamble=POSTAMBLE_BITS;
  if(terminator===undefined)terminator=0;
  if(wake===undefined)wake=0;
  if(wakePattern===undefined)wakePattern='low';
  return wavFromSamples(samples(bytes,preamble,amplitude,postamble,terminator,wake,wakePattern));
}
// The original WebJack decoder can silently lose symbol alignment on longer
// byte streams. Reacquire at most every 32 bytes. Frames contain only original
// 8N1 data; the bounded alternating wake cannot impersonate a 12-bit carrier.
// All frames play as one WAV, so older iOS needs only one playback gesture.
// The generic encoder and Arduino-mode waveform remain unchanged.
function webjackSamples(bytes,amplitude){
  if(amplitude===undefined)amplitude=0.45;
  var payload=Array.prototype.slice.call(bytes);
  var frames=[];
  var total=0;
  for(var offset=0;offset<payload.length;offset+=WEBJACK_FRAME_BYTES){
    var wake=offset===0?WEBJACK_WAKE_BITS:WEBJACK_INTERFRAME_WAKE_BITS;
    var frame=samples(payload.slice(offset,offset+WEBJACK_FRAME_BYTES),
      PREAMBLE_BITS,amplitude,WEBJACK_POSTAMBLE_BITS,
      WEBJACK_TERMINATOR_BITS,wake,'bursts');
    frames.push(frame);
    total+=frame.length;
  }
  var joined=new Int16Array(total);
  var position=0;
  for(var frameIndex=0;frameIndex<frames.length;frameIndex++){
    var frame=frames[frameIndex];joined.set(frame,position);position+=frame.length;
  }
  return joined;
}
function webjackWav(bytes,amplitude){
  if(amplitude===undefined)amplitude=0.45;
  return wavFromSamples(webjackSamples(bytes,amplitude));
}
// All three levels and all spaced attempts fit in ONE user-initiated WAV.
// Each attempt has an independent startup carrier so a transient lost edge or
// playback dropout need not invalidate the entire level. Silence between
// attempts is long enough for the Arduino's visible receipt proof to finish.
function calibrationAttemptOffsetSamples(bytes,attempt){
  if(!Number.isInteger(attempt)||attempt<0||attempt>=CALIBRATION_ATTEMPTS)
    throw Error('Invalid calibration attempt');
  var period=bits(bytes,MOBILE_PREAMBLE_BITS).length*SAMPLES_PER_BIT;
  return attempt*period+
    (attempt>=1?CALIBRATION_RETRY_GAP_SAMPLES:0)+
    (attempt>=2?CALIBRATION_SECOND_RETRY_GAP_SAMPLES:0);
}
function calibrationStepSeconds(bytes){
  var period=bits(bytes,MOBILE_PREAMBLE_BITS).length*SAMPLES_PER_BIT;
  return (CALIBRATION_ATTEMPTS*period+
    CALIBRATION_RETRY_GAP_SAMPLES+CALIBRATION_SECOND_RETRY_GAP_SAMPLES+
    CALIBRATION_GAP_SAMPLES)/RATE;
}
function calibrationWav(bytes){
  var waves=CALIBRATION_LEVELS.map(function(level){return samples(bytes,MOBILE_PREAMBLE_BITS,level);});
  var period=waves[0].length;
  var stride=CALIBRATION_ATTEMPTS*period+
    CALIBRATION_RETRY_GAP_SAMPLES+CALIBRATION_SECOND_RETRY_GAP_SAMPLES+
    CALIBRATION_GAP_SAMPLES;
  var joined=new Int16Array(stride*waves.length);
  waves.forEach(function(wave,level){
    for(var attempt=0;attempt<CALIBRATION_ATTEMPTS;attempt++){
      joined.set(wave,level*stride+calibrationAttemptOffsetSamples(bytes,attempt));
    }
  });
  return wavFromSamples(joined);
}
var api={RATE:RATE,BAUD:BAUD,SAMPLES_PER_BIT:SAMPLES_PER_BIT,PREAMBLE_BITS:PREAMBLE_BITS,MOBILE_PREAMBLE_BITS:MOBILE_PREAMBLE_BITS,POSTAMBLE_BITS:POSTAMBLE_BITS,WEBJACK_POSTAMBLE_BITS:WEBJACK_POSTAMBLE_BITS,WEBJACK_TERMINATOR_BITS:WEBJACK_TERMINATOR_BITS,WEBJACK_WAKE_BITS:WEBJACK_WAKE_BITS,WEBJACK_WAKE_BURST_BITS:WEBJACK_WAKE_BURST_BITS,WEBJACK_FRAME_BYTES:WEBJACK_FRAME_BYTES,WEBJACK_INTERFRAME_WAKE_BITS:WEBJACK_INTERFRAME_WAKE_BITS,CALIBRATION_LEVELS:CALIBRATION_LEVELS,CALIBRATION_GAP_SAMPLES:CALIBRATION_GAP_SAMPLES,CALIBRATION_ATTEMPTS:CALIBRATION_ATTEMPTS,CALIBRATION_RETRY_GAP_SAMPLES:CALIBRATION_RETRY_GAP_SAMPLES,CALIBRATION_SECOND_RETRY_GAP_SAMPLES:CALIBRATION_SECOND_RETRY_GAP_SAMPLES,calibrationAttemptOffsetSamples:calibrationAttemptOffsetSamples,bits:bits,samples:samples,wav:wav,webjackSamples:webjackSamples,webjackWav:webjackWav,calibrationWav:calibrationWav,calibrationStepSeconds:calibrationStepSeconds};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.AuduinoFSK=api;
})(typeof window!=='undefined'?window:this);
