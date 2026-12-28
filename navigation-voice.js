// Local-only speech. Browser events cannot verify the selected speaker or audibility.
export const voiceKey=v=>JSON.stringify([v.voiceURI||'',v.name||'',v.lang]);
export const englishVoices=voices=>voices.filter(v=>v.localService&&/^en([-_]|$)/i.test(v.lang));
export const speeds=[0.75,0.9,1,1.1,1.25];
export function createNavigationVoice({
 preferences=()=>({}),
 synth=()=>globalThis.speechSynthesis,
 makeUtterance=text=>new SpeechSynthesisUtterance(text),
 stopGuide=()=>{},onError=()=>{},onStatus=()=>{},
 schedule=setTimeout,unschedule=clearTimeout
}={}){
 let muted=false,current=null;
 const voicesOf=engine=>engine.getVoices?.()||[];
 function prepare(){
  try{voicesOf(synth());}catch{} // Encourage asynchronous voice discovery before departure.
 }
 function release(job){
  if(current!==job)return;
  current=null;
  unschedule(job.timer);
  job.engine?.removeEventListener?.('voiceschanged',job.ready);
 }
 function cancel(){
  const job=current;if(!job)return;
  release(job);
  if(job.utterance)try{job.engine.cancel();}catch{}
  onStatus('cancelled',job.kind);
 }
 function speak(text,{priority=true,kind='direction'}={}){
  if(!text||(muted&&kind!=='test')||(!priority&&current))return false;
  if(current)cancel();
  const job=current={kind};
  function fail(message){
   if(current!==job)return false;
   release(job);
   if(job.utterance)try{job.engine.cancel();}catch{}
   onError(message,kind);return false;
  }
  function begin(){
   if(current!==job||job.utterance)return false;
   try{
    const engine=job.engine,voices=voicesOf(engine);
    const local=englishVoices(voices);
    const {key,rate}=preferences();
    const voice=local.find(v=>voiceKey(v)===key)||local.find(v=>/^en[-_]US$/i.test(v.lang))||local[0];
    if(!voice){
     if(!engine.addEventListener)return fail('No local English voice available.');
     if(!job.ready){
      job.ready=begin;
      engine.addEventListener('voiceschanged',job.ready);
      job.timer=schedule(()=>fail('No local English voice available.'),2500);
     }
     return true;
    }
    unschedule(job.timer);
    if(job.ready)engine.removeEventListener?.('voiceschanged',job.ready);
    const u=job.utterance=makeUtterance(text);
    u.voice=voice;u.lang=voice.lang;u.rate=speeds.includes(rate)?rate:1;u.volume=1;
    u.onstart=()=>{
     if(current!==job)return;
     unschedule(job.timer);
     job.timer=schedule(()=>fail('Voice playback stalled.'),Math.max(15000,text.length*160));
     onStatus('started',kind);
    };
    u.onend=()=>{if(current===job){release(job);onStatus('ended',kind);}};
    u.onerror=()=>fail('Voice playback failed.');
    job.timer=schedule(()=>fail('Voice did not start.'),4500);
    if(engine.paused)engine.resume?.();
    engine.speak(u);
    return true;
   }catch{return fail('Voice playback failed.');}
  }
  try{
   job.engine=synth();
   if(!job.engine)return fail('Speech is unavailable on this device.');
   stopGuide();onStatus('pending',kind);
   return begin();
  }catch{return fail('Voice playback failed.');}
 }
 return {prepare,speak,cancel,get kind(){return current?.kind},get muted(){return muted},get busy(){return !!current},setMuted(v){muted=!!v;if(muted)cancel();}};
}
