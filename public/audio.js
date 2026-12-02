import {CHANNELS,PROFILES,defaultMix,normalizeMix,pickEvent} from './noise.js';

let context, output, roomSource, roomVolume, buffer;
let mix=defaultMix(),active=false,nextEvent=0;
let onEvent=()=>{};
export function listenForNoise(fn){onEvent=fn;}
export function prepareAudio(){
 try{
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio)return false;
  if(!context){
   context=new Audio();
   output=context.createGain();output.connect(context.destination);
   output.gain.value=mix.volume/100;
   const length=Math.ceil(context.sampleRate*2.7);
   buffer=context.createBuffer(1,length,context.sampleRate);
   const wave=buffer.getChannelData(0);
   for(let i=0;i<length;i++)wave[i]=Math.random()*2-1;
  }
  if(context.state!=='running')context.resume().catch(()=>{});
  return true;
 }catch{return false;}
}
export function setMix(value){
 mix=normalizeMix(value);
 if(!context)return;
 output.gain.setTargetAtTime(mix.volume/100,context.currentTime,.04);
 if(roomVolume)roomVolume.gain.setTargetAtTime(mix.levels[0]/100*.105,context.currentTime,.05);
}
export function bell(){
 if(!context)return;
 const now=context.currentTime;
 [660,990,1320].forEach((frequency,index)=>{
  const tone=context.createOscillator(),env=context.createGain();
  tone.frequency.value=frequency;env.gain.setValueAtTime(.0001,now);
  env.gain.exponentialRampToValueAtTime(.15/(index+1),now+.012);
  env.gain.exponentialRampToValueAtTime(.0001,now+1.65);
  tone.connect(env).connect(context.destination);tone.start(now);tone.stop(now+1.7);
  tone.onended=()=>{tone.disconnect();env.disconnect();};
 });
}
function noiseBurst(when,duration,frequency,endFrequency,q,volume){
 const source=context.createBufferSource(),filter=context.createBiquadFilter(),envelope=context.createGain();
 source.buffer=buffer;source.loop=true;
 filter.type='bandpass';filter.Q.value=q;
 filter.frequency.setValueAtTime(frequency,when);filter.frequency.exponentialRampToValueAtTime(endFrequency,when+duration);
 envelope.gain.setValueAtTime(.0001,when);
 envelope.gain.exponentialRampToValueAtTime(Math.max(.0002,volume),when+Math.min(.04,duration*.22));
 envelope.gain.exponentialRampToValueAtTime(.0001,when+duration);
 source.connect(filter).connect(envelope).connect(output);
 source.start(when,Math.random());source.stop(when+duration+.02);
 source.onended=()=>{source.disconnect();filter.disconnect();envelope.disconnect();};
}
export function playChannel(channel){
 if(!context)return;
 const i=CHANNELS.findIndex(c=>c.id===channel),level=mix.levels[i]/100,t=context.currentTime+.02;
 if(!level)return;
 if(channel==='room'){noiseBurst(t,1.2,380,280,.45,level*.5);return;}
 if(channel==='pencil'){
  for(let j=0;j<9;j++)noiseBurst(t+j*.13,.08+Math.random()*.05,1800+Math.random()*1600,1250,.8,level*.8);
 }else if(channel==='paper'){
  noiseBurst(t,.35,2500,5200,.7,level*.8);noiseBurst(t+.18,.51,5500,1000,.7,level*.73);
 }else if(channel==='cough'){
  [0,.27].forEach((d,j)=>{noiseBurst(t+d,.19+j*.06,770,380,1.3,level*1.5);noiseBurst(t+d+.02,.15,1550,880,3,level*.75);});
 }else if(channel==='chair'){
  noiseBurst(t,.51,290,125,3.1,level*1.6);noiseBurst(t+.13,.4,1200,510,5,level*1.05);
 }
}
function eventDelay(){return PROFILES[mix.profile].interval*(.6+Math.random()*.9);}
export function ambience(on){
 if(!context)return;
 if(!on){
  if(roomSource){roomSource.stop();roomSource.disconnect();roomVolume.disconnect();roomSource=null;roomVolume=null;}
  active=false;return;
 }
 if(context.state!=='running')return;
 if(!active){
  active=true;nextEvent=context.currentTime+Math.min(2,eventDelay());
  const source=context.createBufferSource(),filter=context.createBiquadFilter();
  source.buffer=buffer;source.loop=true;filter.type='lowpass';filter.frequency.value=420;
  roomVolume=context.createGain();roomVolume.gain.value=mix.levels[0]/100*.105;
  source.connect(filter).connect(roomVolume).connect(output);source.start();roomSource=source;
  source.onended=()=>filter.disconnect();
 }
 if(context.currentTime>=nextEvent){
  const id=pickEvent(mix.levels);
  if(id&&mix.volume>0){playChannel(id);onEvent(id);}
  nextEvent=context.currentTime+eventDelay();
 }
}
