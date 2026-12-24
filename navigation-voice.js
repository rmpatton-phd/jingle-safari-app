// Separate local speech queue. No third-party TTS or persisted route data.
export function createNavigationVoice({synth=()=>globalThis.speechSynthesis,makeUtterance=text=>new SpeechSynthesisUtterance(text),stopGuide=()=>{},onError=()=>{}}={}){
 let muted=false,serial=0,busy=false;
 function cancel(){serial++;busy=false;try{synth()?.cancel();}catch{}}
 function speak(text,{priority=true}={}){
  if(muted||!text||(!priority&&busy))return false;
  try{
   const engine=synth();if(!engine){onError();return false;}
   if(priority)cancel();
   stopGuide();const id=++serial,u=makeUtterance(text);
   u.lang='en-US';u.rate=1;
   // Prefer local voices and never explicitly request a network voice.
   const voices=engine.getVoices?.()||[],voice=voices.find(v=>v.localService&&v.lang==='en-US')||voices.find(v=>v.localService&&v.lang?.startsWith('en'));
   if(voice)u.voice=voice;else if(voices.length){onError();return false;}
   busy=true;u.onend=()=>{if(id===serial)busy=false;};u.onerror=()=>{if(id===serial){busy=false;onError();}};
   engine.speak(u);return true;
  }catch{busy=false;onError();return false;}
 }
 return {speak,cancel,get muted(){return muted},get busy(){return busy},setMuted(v){muted=!!v;if(muted)cancel();}};
}
