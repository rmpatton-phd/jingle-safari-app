// Playback is initiated directly by a tap. Avoid device voice discovery,
// speechSynthesis engine differences, or any remote TTS requests.
import {jokes,clips} from './guide-audio.js?v=0.1.9';
export {jokes};
// Stable character identity; current local prototype audio remains unchanged.
export const guideProfiles=Object.freeze({captainJingles:Object.freeze({id:"captain-jingles",name:"Captain Jingles",audio:"local-prototype"})});
export const activeGuide=guideProfiles.captainJingles;
export function createGuidePlayer({makeAudio=src=>new Audio(src),onChange=()=>{}}={}){
 let audio=null, status='idle',error='',timer=null;
 const emit=(next,message='')=>{status=next;error=message;onChange({status,error})};
 function stop(){
  if(timer!==null){clearTimeout(timer);timer=null;}
  const a=audio;audio=null;
  if(a){a.onplaying=a.onended=a.onerror=null;try{a.pause();a.currentTime=0;}catch{}}
  emit('idle');
 }
 function play(index,volume=1){
  stop();
  try{
   const a=makeAudio(clips[index%clips.length]);audio=a; a.preload='auto';try{a.volume=Math.min(1,Math.max(0,volume));}catch{}
   const fail=()=>{if(audio!==a)return;stop();emit('error','Audio could not play. Check your media volume or Bluetooth output, then try again.');};
   a.onplaying=()=>{if(audio!==a)return;clearTimeout(timer);timer=null;emit('playing');};
   a.onended=()=>{if(audio!==a)return;stop();emit('finished');};
   a.onerror=fail;
   emit('loading');timer=setTimeout(fail,8000);
   // Call play synchronously, before any await, to retain iOS user activation.
   const result=a.play();if(result?.catch)result.catch(fail);
  }catch{stop();emit('error','Audio playback is unavailable. Please try again.');}
 }
 return {play,stop,get status(){return status},get error(){return error}};
}
