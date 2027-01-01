import {sortPlanningRows,filterPlanningRows,prunePlanningSelection} from './planning.js?v=0.1.30';
import {readBaseCamp,sameAddress,makeSafariRecord,readSafariHistory,upsertSafari,historyCounts,safariName,safariCities,duplicateSafari,deviceZone,historyTiming,sortTripHistory,savedSafariTiming,sortSavedSafaris,sortFavoriteSafaris,formatTripStamp,tripLocalDate,validTimestamp} from './history.js?v=0.2.2';
import {getRegions,nearbyRegions,getRegionalDisplays} from './catalog.js?v=0.1.30';
import {columns,coordinatesOf,parseCSV,serializeCSV,addressOf,labelOf,keyOf,hash,availability,optimize,routeTotal,navURL,coordinateText,orderedRoutePoints,navigationSegments,filterDisplays,displayFilters,markerStatus,distanceMiles,formatAccuracy,headerChaseColors,fmFrequency} from './core.js?v=0.1.30';
import {roadMatrix,loadMapConfig,roadDirections,suggestAddress,retrieveAddress,permanentAddress,navigationDirections} from './provider.js?v=0.1.30';
import {mountInteractiveMap,unmountInteractiveMap,lodgePoint,routeTerminals,mountNavigationMap,unmountNavigationMap,updateNavigationMap} from './map.js?v=0.2.10';
import {vehicle,lodge} from './brand.js?v=0.1.30';
import {jokes,createGuidePlayer,activeGuide} from './guide-player.js?v=0.1.30';
import {createNavigationSession,formatNavDistance,maneuverSymbol,remainingPoints} from './navigation.js?v=0.2.10';
import {createNavigationVoice,voiceKey,englishVoices,speeds} from './navigation-voice.js?v=0.2.5';
const $=id=>document.getElementById(id),main=$('main'),dialog=$('dialog'),body=$('dialogbody');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const mins=s=>Number.isFinite(s)?Math.ceil(s/60)+' min':'Unavailable';
const clock=m=>m>=60?Math.floor(m/60)+' hr'+(m%60?' '+m%60+' min':''):m+' min';
function read(k,d){try{return JSON.parse(localStorage.getItem('jingle-v01-'+k))??d}catch{try{return JSON.parse(sessionStorage.getItem('jingle-v01-'+k))??d}catch{return d}}}
function write(k,v){try{localStorage.setItem('jingle-v01-'+k,JSON.stringify(v));return true}catch{state.storageError=true;try{sessionStorage.setItem('jingle-v01-'+k,JSON.stringify(v))}catch{}return false}}
const storedBase=readBaseCamp(read('baseCamp',null));
const state={legendExpanded:read('legendExpanded',true)!==false,scope:null,scopeKind:'all',radius:'25',catalogMode:'auto',catalogStatus:'idle',regions:[],catalogNotice:'',catalogKey:'',catalogRev:0,regionChoice:'',customOrigin:null,customLabel:'',gpsStatus:'idle',gpsRequest:null,gpsAttempt:0,gpsErrorCode:0,gpsEpoch:0,plannerGPSPending:false,autoCandidates:true,recenter:null,cameraEpoch:0,tab:'explore',data:[],headers:columns.slice(),file:'',favorites:new Set(read('favorites',[])),visited:new Set(read('visited-'+today().slice(0,4),[])),must:new Set(),chosen:new Set(),stopMode:'additional',planFilter:'all',planSort:'nearest',modeExplicit:false,query:'',filter:'all',favQuery:'',favFilter:'all',favLocation:'all',favCatalog:new Map(),favStatus:'idle',favEpoch:0,favPlanChoice:null,favPlanRows:null,budget:90,dwell:3,date:today(),unknown:false,excludeVisited:true,freeOnly:false,startMode:'gps',start:'',endMode:'return',end:'',startResult:null,endResult:null,baseAddress:storedBase?.address||read('baseAddress',''),baseResult:storedBase?{label:storedBase.address,coords:storedBase.coords}:null,history:readSafariHistory(read('safariHistory',[])),historyId:null,safariName:'',historyFilter:'saved',launchPending:false,outcomes:[],endedEarly:false,guideVolume:Number(read('guideVolume',100)),gps:null,token:'',consent:read('mapsConsent',false),guide:read('guide',true),reduce:read('reduce',false),nav:read('nav','integrated'),plan:null,index:0,done:0,skipped:0,notice:'',busy:false,revision:0,mapPoints:[],storageError:false};
clearPlannerCatalog();
const guidePlayer=createGuidePlayer({onChange:updateGuideControls});
// Integrated navigation is session-only; no GPS trace, route or voice text is persisted.
let integrated=null,navSnapshot={status:'locating'},navWatch=null,navTimer=null,navEpoch=0,navRequest=null,navWake=null,navKeepAwake=true,navSpeechError=false,navAutoPaused=false;
function speechNotice(message){
 const el=$('voice-test-status');if(dialog.open&&el)el.textContent=message;
}
const storedSpeech=read('navigationSpeech',{});
const speechPrefs={key:typeof storedSpeech.key==='string'?storedSpeech.key:'',rate:speeds.includes(storedSpeech.rate)?storedSpeech.rate:1};
const navVoice=createNavigationVoice({
 preferences:()=>speechPrefs,
 stopGuide:()=>guidePlayer.stop(),
 onError:message=>{
  navSpeechError=message;
  speechNotice(message+' Check media volume and output, then try again.');
  paintNavigation();
 },
 onStatus:(phase,kind)=>{
  if(phase==='started'||phase==='ended'){navSpeechError=false;paintNavigation();}
  if(kind==='test')speechNotice({
   pending:'Waiting for the device voice…',started:'Device started the voice test.',
   ended:'Test finished. If you heard nothing, check the output and media volume below.',
   cancelled:'Test interrupted.'
  }[phase]);
 }
});
navVoice.prepare();
function speakerIcon(muted){
 return '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path d="'+(muted?'M16 9l6 6m0-6-6 6':'M16 8q4 4 0 8M19 5q6 7 0 14')+'"/></svg>';
}
function refreshSpeechChoices(){
 const select=$('nav-device-voice');
 if(!select)return;
 let voices=[];
 try{voices=englishVoices(globalThis.speechSynthesis.getVoices());}catch{}
 const unique=new Map(voices.map(v=>[voiceKey(v),v]));
 select.replaceChildren(new Option('Automatic',''));
 for(const [key,v] of unique)select.add(new Option((v.name||'Device voice')+' ('+v.lang+')',key));
 const missing=speechPrefs.key&&!unique.has(speechPrefs.key);
 if(missing)select.add(new Option('Unavailable · use automatic',speechPrefs.key));
 select.value=speechPrefs.key;
 $('nav-availability').textContent=!unique.size?'Waiting for a local English voice. Visual directions remain available.':missing?'Using Automatic until your saved voice returns.':'';
}
globalThis.speechSynthesis?.addEventListener?.('voiceschanged',refreshSpeechChoices);
function voicePanel(){
 queueMicrotask(refreshSpeechChoices);
 return '<section class="panel voice-panel"><h3>Navigation audio</h3><label for="nav-device-voice">Navigation voice</label><select id="nav-device-voice"></select><small id="nav-availability" role="status"></small>'+
 '<label for="nav-rate">Speaking speed</label><select id="nav-rate">'+speeds.map(r=>'<option value="'+r+'" '+(r===speechPrefs.rate?'selected':'')+'>'+(r===1?'Normal (1×)':r+'×')+'</option>').join('')+'</select>'+btn('Test Navigation Voice','nav-test','secondary full')+
 '<p id="voice-test-status" role="status">'+(navVoice.muted?'Directions are muted. This test plays once without changing mute.':'Test while parked. Listen for “Jingle Safari voice test.”')+'</p>'+
 '<small><b>Tesla speakers</b> · Select Bluetooth as the Tesla media source and choose the car as the iPhone audio output.</small>'+
 '<small><b>FM or built-in streaming</b> · In iPhone Control Center, open the playback output menu and choose iPhone. Check media volume during the test. Keep Jingle Safari visible.</small></section>';
}
function repeatDirection(){
 if(!integrated||navVoice.muted||document.hidden||navSnapshot.status!=='driving')return;
 const {nextDistance,maneuver}=navSnapshot;
 const distance=formatNavDistance(nextDistance).replace(' ft',' feet').replace(' mi',' miles');
 navVoice.speak((nextDistance>=5?'In '+distance+', ':'')+maneuver.instruction);
}
navVoice.setMuted(read('navigationMuted',false));
const navTargets=()=>{const p=state.plan;if(!p?.points)return [];return [...p.order.slice(state.index).map(i=>p.points[i]),...(p.end===null?[]:[p.points[p.end]])];};
async function acquireWake(){
 if(!integrated||!navKeepAwake||document.hidden||navWake||!navigator.wakeLock?.request)return;
 const id=navEpoch;
 try{const lock=await navigator.wakeLock.request('screen');if(!integrated||id!==navEpoch||document.hidden||!navKeepAwake){await lock.release();return;}navWake=lock;lock.addEventListener('release',()=>{if(navWake===lock)navWake=null;});}catch{}
}
function releaseWake(){const lock=navWake;navWake=null;try{void lock?.release().catch(()=>{});}catch{}}
function stopWatch(){navEpoch++;if(navWatch!==null){try{navigator.geolocation.clearWatch(navWatch);}catch{}navWatch=null;}if(navTimer!==null){clearInterval(navTimer);navTimer=null;}navRequest?.abort();navRequest=null;releaseWake();navVoice.cancel();}
function stopIntegratedNavigation(){if(!integrated)return;stopWatch();integrated.stop();integrated=null;navSnapshot={status:'locating'};navAutoPaused=false;unmountNavigationMap();}
function pauseIntegrated(auto=false){if(!integrated)return;navAutoPaused=auto;stopWatch();integrated.pause();guidePlayer.stop();}
function watchIntegrated(){
 if(!integrated||navWatch!==null||document.hidden)return;
 const id=++navEpoch;
 if(!navigator.geolocation?.watchPosition){integrated.gpsError();return;}
 try{navWatch=navigator.geolocation.watchPosition(p=>{if(integrated&&id===navEpoch&&!document.hidden)integrated.receive(p);},()=>{if(integrated&&id===navEpoch)integrated.gpsError();},{enableHighAccuracy:true,maximumAge:0,timeout:12000});}
 catch{integrated.gpsError();}
 navTimer=setInterval(()=>integrated?.tick(),1000);void acquireWake();
}
function resumeIntegrated(){if(!integrated)return;navAutoPaused=false;integrated.resume();watchIntegrated();paintNavigation();}
function retryIntegrated(){if(!integrated)return;if(navSnapshot.status==='paused'){resumeIntegrated();return;}if(navWatch===null||navSnapshot.status==='gps-lost'){stopWatch();integrated.pause();integrated.resume();watchIntegrated();}else integrated.retry();paintNavigation();}
function advanceIntegrated(skip){guidePlayer.stop();navVoice.cancel();navRequest?.abort();integrated?.advance(navTargets(),{skip});if(navSnapshot.status==='complete')stopWatch();}
function startIntegratedNavigation(){
 stopIntegratedNavigation();
 const requestRoute=async points=>{if(state.index===0&&state.plan?.points?.[0]&&distanceMiles(points[0],state.plan.points[0])>50)throw Error("You are far from the reviewed starting point. Start when you reach the Safari area or replan.");navRequest?.abort();const c=new AbortController();navRequest=c;try{return await navigationDirections(points,state.token,fetch,c.signal);}finally{if(navRequest===c)navRequest=null;}};
 integrated=createNavigationSession({follow:following(),requestRoute,onChange:s=>{
  const was=navSnapshot.status;navSnapshot=s;
  if(!['driving','arrived'].includes(s.status)&&
     !(navVoice.kind==='startup'&&['locating','routing'].includes(s.status))&&
     !(navVoice.kind==='test'&&s.status===was))navVoice.cancel();
  if(s.status==='arrived'&&was!=='arrived')guidePlayer.stop();
  if(state.tab==='active'&&$('navigation-map')){if(!s.fix&&!s.route)updateNavigationMap(s);else{void mountNavigationMap($('navigation-map'),state.token,$('navigation-map'),vehicle,s);updateNavigationMap(s);}paintNavigation();}
 },onSpeak:e=>{
  if(document.hidden||!integrated)return;
  const p=state.plan,r=p?.rows[p.order[state.index]],fm=r&&fmFrequency(r);
  if(e.kind==='maneuver')navVoice.speak(e.text);
  else if(e.kind==='fm'&&fm)navVoice.speak('Tune your radio to '+fm+' FM.',{priority:false});
  else if(e.kind==='arrival')navVoice.speak((r?'You are near '+labelOf(r)+'.':'You are near your final destination.')+(fm?' Tune your radio to '+fm+' FM.':''));
 }});
 integrated.setTargets(navTargets());
 watchIntegrated();
}
window.addEventListener('pagehide',()=>{if(integrated&&navSnapshot.status!=='paused')pauseIntegrated(true);});
window.addEventListener('pageshow',()=>{if(integrated&&navAutoPaused&&!document.hidden)resumeIntegrated();});
document.addEventListener('visibilitychange',()=>{if(!integrated)return;if(document.hidden){if(navSnapshot.status!=='paused')pauseIntegrated(true);}else if(navAutoPaused)resumeIntegrated();});
function pendingHandoff(provider){
 const p=state.plan,targets=[...p.order.slice(state.index).map(i=>navTarget(p,i)),...(p.end===null?[]:[p.endNav])].filter(Boolean);
 // No stale start address. Let external maps use actual device position.
 return navigationSegments(provider,'',targets).map((seg,i,all)=>'<a class="btn outline full" data-nav-fallback href="'+esc(seg.url)+'" target="_blank" rel="noopener">Open '+(provider==='apple'?'Apple Maps':'Google Maps')+(all.length>1?' · segment '+(i+1):'')+'</a>').join('');
}
function navigationOptions(){
 modal('<h2 class="dialogtitle">Navigation options</h2>'+fieldButton()+btn(following()?'Use Jingle Safari Navigation':'Switch to Follow Along','switch-guidance','outline full')+(following()?'<p>'+followHelp+'</p>':voicePanel())+'<p class="muted">Use controls only when parked or as a passenger. Road signs and traffic laws take priority. Directions may be inaccurate or unavailable. Jingle Safari cannot control your vehicle.</p><div class="stack">'+pendingHandoff('apple')+pendingHandoff('google')+btn(navKeepAwake?'Turn off keep screen awake':'Keep screen awake','nav-awake','outline full')+(following()?btn('End Safari','follow-end','outline danger full'):btn('Pause navigation','nav-pause','outline full'))+'</div><p class="muted">Voice and screen wake are device-dependent.</p>');
}
function navigationScreen(){
 if(following()){
  const p=state.plan,i=state.index,r=p.rows[p.order[i]];
  return '<section class="navigation-screen"><div class="nav-header"><h2>Follow Along</h2><div class="nav-header-actions">'+
   btn('Options','nav-options','outline')+btn('Pause Safari','nav-pause','outline','id="follow-pause"')+'</div></div>'+
   '<div class="nav-destination"><small>'+ (r?'Stop '+(i+1)+' of '+p.order.length:'Displays complete')+'</small><h3>'+
   esc(r?labelOf(r):p.end===null?'All stops complete':p.endLabel)+'</h3>'+
   (r?'<p>'+esc(addressOf(r))+'</p>'+fmCard(r)+(r.display_type==='neighborhood'?'<p>'+esc(r.notes||'')+'</p>':''):'')+
   '<p id="nav-instruction" role="status"></p><small>'+state.done+' visited · '+state.skipped+' skipped</small></div>'+
   '<div id="follow-recovery"></div><div class="nav-map-wrap"><div id="navigation-map" aria-label="Live Safari map"></div><p id="navigation-map-error" hidden>Map unavailable</p>'+
   btn('Recenter','nav-recenter','nav-recenter')+'<p id="nav-map-status" class="nav-map-status"></p></div>'+
   '<details style="color:#123b2c;background:#fff" class="panel"><summary>Safari stops</summary>'+routeRows(p,false)+'</details></section>'+
   dock('<div class="row">'+btn(r?'Mark visited':'Finish Safari',r?'visit':'finish','primary full')+(r?btn('Skip','skip','outline'):'')+'</div>');
 }

 const p=state.plan,returning=state.index===p.order.length,r=returning?null:p.rows[p.order[state.index]];
 return '<section class="navigation-screen" aria-label="Safari navigation"><div class="nav-header"><h2>Safari Navigation</h2><div class="nav-header-actions">'+btn('Options','nav-options','outline','aria-label="Navigation options"')+btn('End Safari','end','outline danger end-safari')+'</div></div><div class="nav-map-column"><div class="nav-instruction"><div class="nav-turn" id="nav-turn" aria-hidden="true">↑</div><div class="nav-copy"><strong id="nav-distance">—</strong><span id="nav-instruction" role="status">Finding your location…</span></div>'+'<div class="nav-sound">'+btn(speakerIcon(navVoice.muted),'nav-mute','nav-mute','id="nav-mute" aria-label="Mute navigation voice"')+btn('Repeat','nav-repeat','nav-mute','id="nav-repeat" aria-label="Repeat direction" disabled')+'</div>'+'</div><div id="nav-audio-warning" role="status"></div><div class="nav-recovery" id="nav-recovery" hidden>'+btn('Retry directions','nav-retry','outline full','id="nav-retry" hidden')+btn('Resume navigation','nav-resume','primary full','id="nav-resume" hidden')+'</div><div class="nav-map-wrap"><div id="navigation-map" aria-label="Live Safari map"></div><p id="navigation-map-error" hidden>Map unavailable. Use visual directions or external navigation.</p>'+btn('Recenter','nav-recenter','nav-recenter','aria-label="Recenter navigation map"')+'<p id="nav-map-status" class="nav-map-status">Waiting for GPS</p></div></div><div class="nav-destination"><small id="nav-destination-label">'+(returning?'Displays complete · Final destination':'Display '+(state.index+1)+' of '+p.order.length)+'</small><h3>'+esc(returning?(p.end===null?'All displays complete':p.endLabel):labelOf(r))+'</h3><p>'+esc(returning?'':addressOf(r))+'</p>'+(!returning?fmCard(r):'')+(!returning&&r.display_type==='neighborhood'&&r.notes?'<p class="nav-approach">'+esc(r.notes)+'</p>':'')+'<div class="nav-metrics"><div><b id="nav-to-stop">—</b><small>To destination</small></div><div><b id="nav-eta">—</b><small>Est. arrival</small></div><div><b id="nav-remaining">—</b><small>Safari left</small></div></div><p class="nav-visit-count">'+state.done+' visited · '+state.skipped+' skipped</p><p id="nav-message" class="nav-message" role="status"></p></div><div id="nav-guide" hidden>'+guideCard()+'</div></section>'+dock('<div class="row">'+btn(returning?'Finish Safari':'Mark visited & continue',returning?'finish':'visit','primary full','id="nav-advance"')+(!returning?btn('Skip','skip','outline'):'')+'</div>');
}
function paintNavigation(){
 if(!integrated||!$('nav-instruction')||following()!==!!$('follow-recovery'))return;
 const s=navSnapshot,status=s.status,driving=status==='driving',arrived=status==='arrived',done=status==='complete',returning=state.index===state.plan.order.length;
 const text={locating:'Finding your location…',routing:'Calculating directions…','gps-lost':'GPS unavailable — guidance paused','off-route':'Off route — checking position…',error:'Directions unavailable',paused:'Navigation paused',arrived:returning?'Near your final destination':'Near the display',complete:'Safari route complete'}[status]||s.maneuver?.instruction||'Continue on route';
 const put=(id,value)=>{const el=$(id);if(el&&el.textContent!==value)el.textContent=value;};
 if(following()){
  put('nav-instruction',status==='paused'?'Tracking paused':done?'Finish when ready':!s.fix?'Waiting for GPS · Manual check-in available':arrived?'Nearby · Confirm when parked':formatNavDistance(s.distance)+' straight line');
  put('nav-map-status',s.fix?'GPS ±'+Math.round(s.fix.accuracy*3.28084)+' ft':'No GPS');
  $('follow-pause').hidden=status==='paused'||done;
  const recovery=$('follow-recovery');
  if(recovery&&recovery.dataset.status!==status){
   recovery.dataset.status=status;
   recovery.innerHTML=status==='paused'?btn('Resume tracking','nav-resume','primary full'):status==='gps-lost'?btn('Retry GPS','nav-retry','outline full'):'';
  }
  return;
 }
 put('nav-instruction',text);put('nav-turn',driving?maneuverSymbol(s.maneuver.type,s.maneuver.modifier):arrived||done?'✓':'—');put('nav-distance',driving?formatNavDistance(s.nextDistance):arrived?'Arrived nearby':'—');
 put('nav-map-status',s.fix?(status==='routing'?'Calculating route':'GPS ±'+Math.round(s.fix.accuracy*3.28084)+' ft'):'Waiting for reliable GPS');
 put('nav-to-stop',driving?formatNavDistance(s.remaining):arrived||done?'0 ft':'—');
 put('nav-eta',driving?new Date(Date.now()+s.seconds*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}):arrived?'Now':'—');
 put('nav-remaining',driving?formatNavDistance(s.remainingSafari):arrived?'At stop':done?'0 ft':'—');
 put('nav-message',(s.message?s.message+' ':'')+(driving&&s.remainingSeconds+Math.max(0,state.plan.order.length-state.index)*state.plan.dwell*60>state.plan.budget*60?'Remaining time may exceed your original time budget. ':'')+(arrived?'Confirm your visit when parked or as a passenger. ':status==='gps-lost'?'Check location permission or use external navigation. ':status==='paused'?'Resume when ready. ':done?'Finish your Safari when ready. ':''));
 put('nav-audio-warning',navSpeechError&&!navVoice.muted?navSpeechError+' Use visual directions. Test in Options when parked.':'');
 const mute=$('nav-mute');
 if(mute.getAttribute('aria-pressed')!==String(navVoice.muted)){
  mute.innerHTML=speakerIcon(navVoice.muted);mute.setAttribute('aria-pressed',String(navVoice.muted));
  mute.title=navVoice.muted?'Unmute navigation voice':'Mute navigation voice';
 }
 $('nav-repeat').disabled=!driving||navVoice.muted;
 $('nav-retry').hidden=!['gps-lost','off-route','error'].includes(status);$('nav-resume').hidden=status!=='paused';$('nav-recovery').hidden=$('nav-retry').hidden&&$('nav-resume').hidden;
 $('nav-guide').hidden=!arrived;
 const advance=$('nav-advance');advance.textContent=returning?'Finish Safari':arrived?'Mark visited & continue':'Mark visited';advance.disabled=returning&&state.plan.end!==null&&!arrived&&!done&&status!=='paused';
 updateGuideControls();
}

function guideMessage(){
 if(!state.guide)return 'Guide muted';
 return ({loading:'Loading audio…',playing:'Playing joke…',finished:'Joke finished',error:guidePlayer.error})[guidePlayer.status]||'';
}
function updateGuideControls(){
 const speak=$('guide-speak'),status=$('guide-status'),test=$('guide-test-status');if(test)test.textContent=guideMessage();
 if(!speak||!status)return;
 const playing=['loading','playing'].includes(guidePlayer.status);
 speak.textContent=playing?'Stop joke':guidePlayer.status==='finished'?'Replay joke':'Speak joke';
 speak.disabled=!state.guide;speak.dataset.act=playing?'stop-joke':'speak';
 status.textContent=guideMessage();status.hidden=!status.textContent;
}
function setGuideEnabled(enabled){
 state.guide=enabled;write('guide',enabled);if(!enabled)guidePlayer.stop();render();
}
function guideCard(){
 const playing=['loading','playing'].includes(guidePlayer.status), message=guideMessage();
 return '<div class="panel guide"><h3>'+esc(activeGuide.name)+' · Safari Guide</h3><p>'+esc(jokes[state.index%jokes.length])+'</p><div class="guide-buttons">'+btn(playing?'Stop joke':guidePlayer.status==='finished'?'Replay joke':'Speak joke',playing?'stop-joke':'speak','outline','id="guide-speak" '+(state.guide?'':'disabled'))+btn(state.guide?'Mute guide':'Unmute guide','mute','secondary','aria-pressed="'+(!state.guide)+'"')+'</div><small id="guide-status" role="status" '+(message?'':'hidden')+'>'+esc(message)+'</small></div>';
}
window.addEventListener('pagehide',()=>guidePlayer.stop());
window.addEventListener('resize',()=>{const nav=document.querySelector('nav'),bar=main.querySelector?.('.primary-dock');if(nav?.offsetHeight)document.documentElement.style.setProperty('--nav-height',nav.offsetHeight+'px');if(bar?.offsetHeight)document.documentElement.style.setProperty('--dock-height',bar.offsetHeight+'px');});

$('brand-vehicle').src=vehicle;
const lights=document.querySelector('.lights');
lights.innerHTML=Array.from({length:17},()=>'<b></b>').join('');
const bulbs=Array.from(lights.children),motionPreference=window.matchMedia('(prefers-reduced-motion: reduce)');
const chaseStart=performance.now();
let chaseTimer;
function paintHeader(){
 const colors=headerChaseColors(performance.now()-chaseStart,state.reduce||motionPreference.matches);
 bulbs.forEach((bulb,i)=>bulb.style.setProperty('--bulb',colors[i]));
}
function updateHeaderMotion(){
 clearInterval(chaseTimer);
 document.body.classList.toggle('reduce-motion',state.reduce);
 paintHeader();
 if(!state.reduce&&!motionPreference.matches&&!document.hidden)chaseTimer=setInterval(paintHeader,1000);
}
motionPreference.addEventListener('change',updateHeaderMotion);
document.addEventListener('visibilitychange',updateHeaderMotion);
document.addEventListener('visibilitychange',()=>{if(document.hidden)navVoice.cancel();});
updateHeaderMotion();
const byKey=k=>(state.tab==='plan'&&state.plannerRows?.find(r=>keyOf(r)===k))||state.data.find(r=>keyOf(r)===k)||state.plannerStars?.get(k)||favoritePool().find(r=>keyOf(r)===k);
const isVisited=r=>state.visited.has(keyOf(r)), isFavorite=r=>state.favorites.has(keyOf(r));
function visitKey(){return 'visited-'+(state.date.slice(5,7)==='01'?Number(state.date.slice(0,4))-1:state.date.slice(0,4))}
function selectDate(d){state.date=d;state.visited=new Set(read(visitKey(),[]));}
selectDate(state.date);
const labelStatus=r=>({closed:'Outside listed dates',unknown:'Schedule unconfirmed',scheduled:'Within listed dates'}[availability(r,state.date)]);
const info=(msg,kind='status')=>'<div role="status" class="status '+kind+'">'+esc(msg)+'</div>';
const btn=(title,action,cls='secondary',extra='')=>'<button class="'+cls+'" data-act="'+action+'" '+extra+'>'+title+'</button>';
const checked=b=>b?'checked':'';
const linked=()=>Boolean(state.token)&&state.consent;
const dock=html=>'<div class="primary-dock">'+html+'</div>';
const fmCard=r=>fmFrequency(r)?'<div class="fm-card"><span aria-hidden="true">♫</span><div><small>Tune your radio to</small><strong>'+esc(fmFrequency(r))+' FM</strong></div></div>':'';
const endpointResult=which=>state[which+'Mode']==='base'?state.baseResult:state[which+'Result'];
let searchState=null,searchTimer=null,searchRev=0;
function addressDialog(which,fromSettings=false){
 if(!linked()){requestMapPermission('allow-address',which);return;}
 clearTimeout(searchTimer);searchRev++;
 const nearCamp=which==='near-camp';if(nearCamp)which='base';
 const isBase=which==='base',isExplore=which==='exploration',initial=isBase?state.baseAddress:isExplore?state.customLabel:state[which]||'';
 searchState={which,nearCamp,fromSettings,session:crypto.randomUUID(),started:Date.now(),calls:0,results:[],query:initial};
 modal('<h2 class="dialogtitle">'+(isBase?'Base Camp':isExplore?'Choose Exploration Location':which.startsWith('place-')?'Save a place':which==='start'?'Starting address':'Ending address')+'</h2><div class="field"><label for="address-query">Street address or destination</label><input id="address-query" autocomplete="off" placeholder="'+(isExplore?'City, ZIP code or street address':'Street address, city, state')+'" value="'+esc(initial)+'"></div><p id="address-status" role="status" class="muted">Enter your address and select the matching result.</p><div id="address-results" class="stack"></div>'+(isBase&&state.baseAddress?btn('Clear Base Camp','clear-base','outline full')+'<small>Your Base Camp is saved on this device.</small>':''));
 if(initial.length>=3&&(!isBase||!state.baseResult))queueAddress(initial);
 if(isBase&&state.baseResult)$('address-status').textContent='Base Camp is saved. Type a different address to change it.';
}
function queueAddress(query){
 clearTimeout(searchTimer);const ctx=searchState,rev=++searchRev;if(!ctx)return;
 ctx.query=query;ctx.results=[];ctx.retryAddress=null;const list=$('address-results'),status=$('address-status');if(!list||!status)return;
 list.innerHTML='';const q=query.trim();if(q.length<3){status.textContent='Enter at least 3 characters.';return;}
 status.textContent='Searching…';
 searchTimer=setTimeout(async()=>{
  if(rev!==searchRev||!dialog.open||$('address-query')?.value!==query||!linked())return;
  if(Date.now()-ctx.started>120000||ctx.calls>=45){ctx.session=crypto.randomUUID();ctx.started=Date.now();ctx.calls=0;}ctx.calls++;
  try{const results=await suggestAddress(q,ctx.session,state.token,fetch,{addressesOnly:ctx.which==='base'||ctx.which.startsWith('place-'),places:ctx.which==='exploration'});
   if(rev!==searchRev||!dialog.open||$('address-query')?.value!==query)return;
   ctx.results=results;status.textContent=results.length?'Choose the correct address.':'No matching locations. Try including the city and state.';
   list.innerHTML=results.map((x,i)=>btn(esc(x.label),'pick-address','outline full','data-i="'+i+'"')).join('');
  }catch(e){if(rev===searchRev&&dialog.open&&$('address-query'))status.textContent='Address search unavailable. Check your connection and try again.';}
 },400);
}
async function pickAddress(i){
 const ctx=searchState,item=ctx?.results[i],status=$('address-status'),list=$('address-results');
 if(!item||!status||!linked())return;
 if(ctx.which.startsWith('place-'))return addPlace(ctx,item);if(ctx.which==='base'){await saveBaseCamp(item.label);return;}
 clearTimeout(searchTimer);const rev=++searchRev;status.textContent='Confirming address…';list.innerHTML='';
 try{const result=await retrieveAddress(item.id,ctx.session,state.token);
  if(rev!==searchRev||!dialog.open||!$('address-query'))return;
  if(ctx.which==='exploration'){close();await switchExploration('custom',result.coords,result.label||item.label);return;}
  state[ctx.which]=ctx.query.trim();state[ctx.which+'Result']=result;
  searchState=null;close();if(ctx.which==='start')reselectAutomatic();resetPlan();render();if(ctx.which==='start')void refreshPlanningCatalog({explicit:true});
 }catch{if(rev===searchRev&&dialog.open&&$('address-query')){status.textContent='Could not confirm that address. Try another search.';ctx.session=crypto.randomUUID();ctx.calls=0;ctx.started=Date.now();}}
}
async function saveBaseCamp(selectedAddress){
 const input=$('address-query'),status=$('address-status'),list=$('address-results');if(!input||!status||!list||!linked()||state.busy)return;
 const address=String(selectedAddress||'').trim();if(!address)return;
 const fromSettings=searchState?.fromSettings,nearCamp=searchState?.nearCamp||state.regionChoice==='base';
 if(state.baseResult&&sameAddress(address,state.baseAddress)){close();notify('Base Camp is saved.');if(fromSettings)settings();return;}
 try{localStorage.setItem('jingle-v01-storage-check','1');localStorage.removeItem('jingle-v01-storage-check');}catch{status.textContent='Device storage unavailable. Base Camp was not changed.';return;}
 clearTimeout(searchTimer);const rev=++searchRev;state.busy=true;input.disabled=true;list.innerHTML='';status.textContent='Saving Base Camp…';
 try{
  const result=await permanentAddress(address,state.token);
  if(rev!==searchRev||!dialog.open||!$('address-query'))return;
  // Only the permanent response is stored, never temporary Search Box coordinates or IDs.
  const record={campId:crypto.randomUUID(),version:1,source:'mapbox-permanent',address:result.label,coords:result.coords};
  if(!readBaseCamp(record))throw Error('Invalid address');
  try{localStorage.setItem('jingle-v01-baseCamp',JSON.stringify(record));}catch{state.storageError=true;status.textContent='Device storage unavailable. Base Camp was not changed.';return;}
  if(!trip.rows.length&&!read('finish-v1',''))trip.to='base';if(trip.to==='base'||trip.from==='base'){trip.route=null;trip.view='mini'}state.baseAddress=record.address;state.baseResult={label:record.address,coords:record.coords};write('baseAddress','');close();resetPlan();state.notice='Base Camp saved.';if(nearCamp&&state.catalogMode==='auto')await switchExploration('base');else if(state.startMode==='base')reselectAutomatic();if(fromSettings)settings();
 }catch(e){if(rev===searchRev&&dialog.open&&$('address-status')){status.textContent='Could not save Base Camp. Try another address or try again. Your previous Base Camp is unchanged.';list.innerHTML=btn('Try again','retry-base','outline full');if(searchState)searchState.retryAddress=address;}}
 finally{state.busy=false;if($('address-query'))$('address-query').disabled=false;render();if(state.startMode==='base'&&state.tab==='plan'&&!dialog.open)void refreshPlanningCatalog({explicit:true});}
}
function clearBaseCamp(){if(trip.to==='base'||trip.from==='base'){trip.route=null;trip.view='mini'}state.baseAddress='';state.baseResult=null;write('baseAddress','');write('baseCamp',null);}
function endpointField(which){
 const mode=state[which+'Mode'];if(mode!=='custom'&&mode!=='base')return '';
 const result=endpointResult(which),base=mode==='base';return '<div class="field">'+(result?'<small>'+esc(result.label)+'</small>':base&&state.baseAddress?'<small>'+esc(state.baseAddress)+' · Select address</small>':'')+btn(result?'Change address':base?'Set Base Camp':'Choose address','address','outline full','data-key="'+(base?'base':which)+'"')+'</div>';
}
const GPS_MAX_AGE=60000,GPS_REFRESH_AGE=45000,GPS_RETRY_DELAY=60000;
const freshGPS=()=>state.gps&&Date.now()-state.gps.timestamp<GPS_MAX_AGE;
const currentGPS=()=>freshGPS()?state.gps.coords:null;
const cityPreviews=[
 {id:'oak-ridge-tn',name:'Oak Ridge, TN',center:[-84.2696,36.0104],catalogId:'knoxville-tn'},
 {id:'maryville-tn',name:'Maryville, TN',center:[-83.9705,35.7565],catalogId:'knoxville-tn'}
];
const explorationChoices=()=>[...state.regions,...cityPreviews.filter(c=>state.regions.some(r=>r.id===c.catalogId))].sort((a,b)=>a.name.localeCompare(b.name));
const remoteChoice=()=>explorationChoices().find(r=>r.id===state.regionChoice);
const remoteRegion=()=>state.regions.find(r=>r.id===(remoteChoice()?.catalogId||state.regionChoice));
const remoteOrigin=()=>state.regionChoice==='base'?state.baseResult?.coords||null:state.regionChoice==='custom'?state.customOrigin:remoteChoice()?.center||null;
const exploreOrigin=()=>state.regionChoice?remoteOrigin():state.gps?.coords||null;
const explorationName=()=>state.regionChoice==='base'?'Base Camp':state.regionChoice==='custom'?(state.customLabel||'Custom location'):remoteChoice()?.name||'Current location';
function defaultStart(){state.startMode=state.regionChoice==='base'?'base':state.regionChoice&&remoteOrigin()?'exploration':'gps';state.start='';state.startResult=null;state.endMode='return';state.end='';state.endResult=null;}
async function switchExploration(id,coords=null,label=''){
 if(state.busy||state.catalogMode!=='auto')return;
 if(id==='base'&&!state.baseResult){addressDialog('near-camp');return;}
 if(id&&id!=='base'&&id!=='custom'&&!explorationChoices().some(r=>r.id===id))return;
 if(id==='custom'&&!coords)return;
 if(!trip.rows.length&&(id==='base'||state.regionChoice==='base')){
  trip.from=id==='base'?'base':'gps';trip.to=id==='base'?'return':(read('finish-v1','')||(state.baseResult?'base':'last'));
 }
 trip.view='mini';trip.quick=false;trip.focus=null;state.regionChoice=id;state.customOrigin=id==='custom'?coords:null;state.customLabel=id==='custom'?label:'';
 state.radius=id==='base'?state.radius:id?(id==='custom'||remoteChoice()?.catalogId?'25':'all'):'25';
 state.query='';state.filter='all';state.notice='';state.scope=null;state.scopeKind='all';state.cameraEpoch++;
 defaultStart();resetPlan();state.data=[];state.file='';state.catalogKey='';state.must.clear();state.chosen.clear();
 await loadNearby({locate:!id,force:true,camera:id==='base'?'base':id?'fit':'gps'});
}
function customLocationDialog(){addressDialog('exploration');}
const FAVORITE_RADIUS=25;
function favoritePool(){
 const rows=[...state.favCatalog.values()].flat();
 return [...new Map([...rows,...state.data].filter(r=>state.favorites.has(keyOf(r))).map(r=>[keyOf(r),r])).values()];
}
function favoriteChoice(){return explorationChoices().find(r=>r.id===state.favLocation);}
function favoriteOrigin(){return state.favLocation==='gps'?currentGPS():state.favLocation==='base'?state.baseResult?.coords:favoriteChoice()?.center;}
function favoriteLocationRows(){
 const pool=favoritePool(),choice=favoriteChoice(),origin=favoriteOrigin();
 if(state.favLocation==='all')return pool;
 if(choice&&!choice.catalogId){const keys=new Set((state.favCatalog.get(choice.id)||[]).map(keyOf));return pool.filter(r=>keys.has(keyOf(r)));}
 if(!origin)return [];
 return pool.filter(r=>coordinatesOf(r)&&distanceMiles(origin,coordinatesOf(r))<=FAVORITE_RADIUS);
}
async function refreshFavorites(){
 if(state.favStatus==='ready'||state.favStatus==='loading')return;
 const epoch=++state.favEpoch;state.favStatus='loading';if(state.tab==='favorites')render();
 try{
  const index=await getRegions();if(epoch!==state.favEpoch)return;
  state.regions=index.value;
  const results=await Promise.allSettled(index.value.map(async r=>[r.id,(await getRegionalDisplays([r])).data]));
  if(epoch!==state.favEpoch)return;
  for(const result of results)if(result.status==='fulfilled')state.favCatalog.set(...result.value);
  for(const id of state.favCatalog.keys())if(!index.value.some(r=>r.id===id))state.favCatalog.delete(id);
  state.favStatus=results.some(r=>r.status==='rejected')?'error':'ready';
 }catch{if(epoch===state.favEpoch)state.favStatus='error';}
 finally{if(epoch===state.favEpoch&&state.tab==='favorites')render();}
}
function favoriteLocationPanel(){
 const opts=[['all','All Locations'],['gps','My Current Location'],['base','Base Camp'],...explorationChoices().map(r=>[r.id,r.name])];
 const missing=state.favorites.size-favoritePool().length;
 return '<div class="field"><label for="favorite-location">Location</label><select id="favorite-location">'+opts.map(([v,l])=>'<option value="'+esc(v)+'" '+(state.favLocation===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></div>'+
 (['gps','base'].includes(state.favLocation)||favoriteChoice()?.catalogId?'<small>Within '+FAVORITE_RADIUS+' mi of selected location.</small>':'')+
 (state.favLocation==='gps'&&!currentGPS()?'<p class="muted" role="status">'+(state.gpsStatus==='locating'?'Finding your location…':'Current location unavailable.')+'</p>'+btn('Retry location','favorite-gps','outline'):'')+
 (state.favLocation==='base'&&!state.baseResult?'<p class="muted">Set Base Camp in Settings to use this filter.</p>':'')+
 (state.favStatus==='loading'?'<p class="muted" role="status">Loading favorite displays…</p>':state.favStatus==='error'?info('Some display catalogs could not be loaded. Your favorites are still saved.','warning')+btn('Retry favorites','retry-favorites','outline'):missing>0?'<p class="muted">'+missing+' saved favorite'+(missing===1?' is':'s are')+' not available in the currently published catalogs.</p>':'');
}
const planChoice=()=>state.scopeKind==='favorites'?state.favPlanChoice?.id||'':state.regionChoice;
const planRemoteOrigin=()=>state.scopeKind==='favorites'?state.favPlanChoice?.center||null:remoteOrigin();
const planRemoteName=()=>state.scopeKind==='favorites'?state.favPlanChoice?.name||'Current location':explorationName();
function visibleRows(fav=false,filter=fav?state.favFilter:state.filter){
 return filterDisplays(fav?favoriteLocationRows():state.data,{favorites:state.favorites,visited:state.visited,must:state.must,fav,query:fav?state.favQuery:state.query,filter,origin:fav?favoriteOrigin():exploreOrigin(),radius:state.radius,includeUnknownDistance:state.catalogMode==='auto'});
}
function clearPlannerCatalog(){state.plannerEpoch=(state.plannerEpoch||0)+1;state.plannerRows=null;state.plannerKey=null;state.plannerArea=null;state.plannerStars=new Map();state.plannerStatus='';state.plannerNotice='';state.plannerOrigin=null;state.favPlanChoice=null;state.favPlanRows=null;}
function candidates(){
 const pool=state.plannerRows??state.data;
 const scoped=state.scope===null?pool:pool.filter(r=>state.scope.has(keyOf(r)));
 const stars=[...(state.plannerStars?.values()||[])].filter(r=>state.must.has(keyOf(r)));
 const rows=[...new Map([...stars,...scoped].map(r=>[keyOf(r),r])).values()];
 return filterPlanningRows(rows,{filter:state.planFilter,favorites:state.favorites,visited:state.visited,must:state.must});
}
function plannerCatalogBlocked(){return ['loading','error','empty','awaiting'].includes(state.plannerStatus);}
function plannerAreaRegions(origin){
 if(state.scopeKind==='favorites'&&state.startMode==='exploration'&&state.favPlanChoice)return state.regions.filter(r=>r.id===(state.favPlanChoice.catalogId||state.favPlanChoice.id));
 if(state.startMode==='exploration'&&state.regionChoice&&state.regionChoice!=='custom'&&state.radius==='all')return [remoteRegion()].filter(Boolean);
 return nearbyRegions(state.regions,origin,state.radius);
}
// Planner discovery is separate from Explore. Only the selected starting point
// drives public catalog discovery; private imports and saved exact itineraries stay intact.
async function refreshPlanningCatalog({explicit=false, retry=false}={}){
 if(state.tab!=='plan'||state.catalogMode!=='auto'&&state.scopeKind!=='favorites'||state.scopeKind==='history'&&!explicit&&!retry&&state.plannerRows===null)return;
 const origin=planningOrigin(),regions=origin?plannerAreaRegions(origin):[],key=regions.map(r=>r.id).join('|');
 if(state.scopeKind==='favorites'&&state.favPlanRows){
  const rows=state.favPlanRows.filter(r=>isFavorite(r));
  state.plannerRows=rows;state.plannerArea=new Set(rows.map(keyOf));state.plannerKey=key;state.plannerOrigin=origin;
  state.plannerStatus=origin?(rows.length?'ready':'empty'):'awaiting';state.plannerNotice='Planning from your selected favorite displays.';
  if(state.autoCandidates)reselectAutomatic();else state.chosen=prunePlanningSelection(candidates(),state.chosen,state.must);
  render();return;
 }
 if(!explicit&&!retry){
  if(state.plannerRows===null&&key===state.catalogKey&&origin)return;
  if(state.plannerStatus==='loading'&&state.plannerOrigin&&origin&&key===state.plannerKey&&distanceMiles(state.plannerOrigin,origin)<0.5)return;
  if(state.plannerOrigin&&origin&&key===state.plannerKey&&distanceMiles(state.plannerOrigin,origin)<0.5)return;
  if(!origin&&state.plannerStatus==='awaiting')return;
 }
 const epoch=++state.plannerEpoch;
 // Retain every explicit star by identity and label, even if the new region has no record.
 for(const r of candidates())if(state.must.has(keyOf(r)))state.plannerStars.set(keyOf(r),r);
 state.plannerRows=[];state.plannerArea=new Set();state.plannerKey=key;state.plannerOrigin=origin;state.scope=null;
 state.plannerStatus=origin?'loading':'awaiting';state.plannerNotice=origin?'Finding displays near your starting location…':'Choose a starting location to find nearby displays.';
 resetPlan();render();
 if(!origin)return;
 const current=()=>epoch===state.plannerEpoch&&state.tab==='plan'&&state.catalogMode==='auto';
 try{
  let selected=regions;
  if(!state.regions.length){const index=await getRegions();if(!current())return;state.regions=index.value;selected=plannerAreaRegions(origin);}
  if(!selected.length){state.plannerStatus='empty';state.plannerNotice='No display catalog covers this starting location yet.';return;}
  const nextKey=selected.map(r=>r.id).join('|');
  const result=nextKey===state.catalogKey?{data:state.data,failed:0,cached:false}:await getRegionalDisplays(selected);
  if(!current())return;
  if(result.failed)throw Error('Some regional catalogs could not be loaded.');
  const radius=state.radius==='all'?'all':state.radius;
  const rows=filterDisplays(result.data.filter(r=>coordinatesOf(r)),{favorites:state.favorites,fav:state.scopeKind==='favorites',origin,radius,filter:'all'});
  state.plannerRows=rows;state.plannerArea=new Set(rows.map(keyOf));state.plannerKey=nextKey;
  state.plannerStatus=rows.length?'ready':'empty';
  state.plannerNotice=rows.length?(result.cached?'Using saved regional data. ':'')+'Planning near '+selected.map(r=>r.name).join(' · ')+'.':'No matching displays near this starting location.';
  if(state.autoCandidates)reselectAutomatic();else state.chosen=prunePlanningSelection(candidates(),state.chosen,state.must);
 }catch{if(current()){state.plannerStatus='error';state.plannerNotice='Could not load displays near your starting location. Retry when connected.';}}
 finally{if(current())render();}
}
function planningOrigin(){return state.startMode==='exploration'?planRemoteOrigin():state.startMode==='gps'?state.gps?.coords||null:endpointResult('start')?.coords||null;}
function planningDistance(r){const origin=planningOrigin(),coords=coordinatesOf(r);return origin&&coords?distanceMiles(origin,coords):null;}
function sortedCandidates(sort=state.planSort){return sortPlanningRows(candidates(),planningOrigin(),sort,state.must);}
function selectNearby(){state.autoCandidates=true;if(!planningOrigin()){state.chosen=new Set(state.must);return;}const rows=sortedCandidates('nearest').filter(r=>!state.must.has(keyOf(r))&&availability(r,state.date)!=='closed');state.chosen=new Set([...state.must,...rows.filter(r=>eligible(r,true)).map(keyOf),...rows.filter(r=>!eligible(r,true)).map(keyOf)].slice(0,Math.max(23,state.must.size)));}
function reselectAutomatic(){if(state.autoCandidates&&state.stopMode==='additional')selectNearby();}
function openPlanner(from){
 if(from!=='favorites'&&state.catalogStatus==='loading')return;
 clearPlannerCatalog();state.historyId=null;state.safariName='';state.launchPending=false;
 state.scopeKind=from==='favorites'?'favorites':from==='explore'?'explore':'all';
 state.planFilter=from==='favorites'?state.favFilter:from==='explore'?state.filter:'all';
 let rows=from==='favorites'?visibleRows(true,'all'):state.scopeKind==='all'&&!state.regionChoice?state.data:visibleRows(false,'all');
 // Preserve starred displays in the loaded area when the Explore search or display filter hides them.
 if(state.scopeKind!=='favorites')rows=[...new Map([...rows,...state.data.filter(r=>state.must.has(keyOf(r)))].map(r=>[keyOf(r),r])).values()];
 state.scope=state.scopeKind==='all'&&!state.regionChoice?null:new Set(rows.map(keyOf));
 state.must=new Set([...state.must].filter(k=>rows.some(r=>keyOf(r)===k)));
 state.excludeVisited=state.scopeKind!=='favorites'&&!state.regionChoice;state.freeOnly=false;defaultStart();
 if(from==='favorites'){state.favPlanChoice=favoriteChoice()||null;state.favPlanRows=rows;state.plannerRows=rows;state.startMode=state.favPlanChoice?'exploration':state.favLocation==='base'?'base':'gps';state.plannerArea=new Set(rows.map(keyOf));}
 state.stopMode=state.must.size?'must':'additional';state.modeExplicit=false;state.planSort='nearest';selectNearby();resetPlan();go('plan');if(planningOrigin())void refreshPlanningCatalog();
}
function explorationPoints(){
 const pts=visibleRows().filter(r=>coordinatesOf(r)).map(r=>{
 const k=keyOf(r),status=markerStatus({closed:availability(r,state.date)==='closed',selected:selectedIndex(k)>=0,favorite:isFavorite(r),visited:isVisited(r)});
 return {number:selectedIndex(k)>=0?String(selectedIndex(k)+1):undefined,coords:coordinatesOf(r),label:labelOf(r)+' · '+markerLabel(status)+(availability(r,state.date)==='unknown'?' · Schedule unconfirmed':'')+(fmFrequency(r)?' · '+fmFrequency(r)+' FM':''),key:k,status,fm:fmFrequency(r)};
 });
 if(state.regionChoice==='base')return pts.concat(state.baseResult?[lodgePoint(state.baseResult.coords)]:[]);
 if(state.regionChoice&&remoteOrigin())pts.push({coords:remoteOrigin(),label:'Exploring '+explorationName(),number:'⌖'});
  else if(currentGPS())pts.push({coords:currentGPS(),label:'Your location (estimated accuracy '+formatAccuracy(state.gps.accuracy)+')',status:'gps'});
 if(state.baseResult)pts.push(lodgePoint(state.baseResult.coords));
 return pts;
}
const markerLabel=s=>({closed:'Outside listed dates',selected:'Selected display',favorite:'Favorite',visited:'Visited',available:'Display location'})[s];
function maybeLocate(){if(!state.regionChoice&&state.data.length&&state.gpsStatus==='idle')void refreshLocation(false);}
async function refreshLocation(recenter=true){
 if(state.gpsRequest)return;
 state.gpsStatus='locating';render();
 try{await gps(true);if(recenter)state.recenter='gps';state.gpsStatus='ready';}
 catch{state.gpsStatus='unavailable';}
 render();
}
const locationText=r=>{
 if(!coordinatesOf(r))return 'Location unavailable';
 const source=r.coordinate_source||'';
 if(source.startsWith('Desktop-assessed target'))return 'Location checked · field confirmation pending';
 if(source.startsWith('Desktop-assessed acceptable'))return 'Location checked · field confirmation pending';
 if(source.startsWith('Field-test road reference'))return 'Road reference · not parking';
 if(source.startsWith('Field-test historic site reference')||source.startsWith('Field-test venue reference'))return 'Approximate venue pin · verify arrival';
 if(source.startsWith('Field-test owner-shared pin'))return 'Owner-shared pin · field check';
 if(source.startsWith('Field-test'))return 'Location candidate · field check';
 if(source.includes('owner-reviewed'))return 'Owner-reviewed location';
 return 'Location available';
};
const navTarget=(p,idx)=>p.points?.[idx]?p.points[idx].slice().reverse().join(','):coordinatesOf(p.rows[idx])?coordinateText(coordinatesOf(p.rows[idx])):addressOf(p.rows[idx]);
function requestMapPermission(action,key=''){if(!state.token){notify('Automatic maps and routing are temporarily unavailable. You can use manual navigation.');return;}modal('<h2 class="dialogtitle">Enable maps &amp; routing?</h2><p>Mapbox receives address searches, supplied coordinates and route locations to calculate your Safari. GPS permission is separate. Map tiles may reveal the area you view. <a href="https://www.mapbox.com/legal/privacy" target="_blank" rel="noopener">Privacy</a></p>'+btn('Enable maps',action,'primary full',key?'data-key="'+key+'"':'')+'<p class="muted">Your choice is remembered on this device when storage is available. Change it any time in Settings.</p>');}
function resetPlan(){stopIntegratedNavigation();guidePlayer.stop();state.revision++;state.plan=null;state.tripStartedAt=null;state.tripStartZone=null;state.index=0;state.mapPoints=[];}
function go(tab){if(state.busy)return;if(state.tab==='plan'&&tab!=='plan'&&tab!=='review'){state.plannerEpoch++;}if(tab!=='active'){stopIntegratedNavigation();guidePlayer.stop();}state.tab=tab;state.notice='';if(tab==='favorites'&&state.favStatus!=='ready'&&state.favStatus!=='loading')void refreshFavorites();else render();window.scrollTo(0,0);if(tab==='plan')void refreshPlannerLocation();if(tab==='explore'){if(state.catalogMode==='auto'&&state.catalogStatus==='idle')void loadNearby({locate:!state.regionChoice,force:true});else maybeLocate();}}
function notify(s){state.notice=s;render()}
function modal(html){body.innerHTML=html;if(!dialog.open)dialog.showModal();}
dialog.addEventListener?.('close',()=>{if(dialog.open)return;if(navVoice.kind==='test')navVoice.cancel();clearTimeout(searchTimer);searchRev++;searchState=null;});
function close(){clearTimeout(searchTimer);searchRev++;searchState=null;dialog.close();body.innerHTML='';}
function setBusy(b){state.busy=b;render()}
function saveLocal(){write('favorites',[...state.favorites]);write(visitKey(),[...state.visited]);}
function displayRow(r){
 const k=keyOf(r),origin=state.tab==='favorites'?(favoriteOrigin()||(state.favLocation==='all'?currentGPS():null)):exploreOrigin();return '<article class="display"><div class="row"><div style="min-width:0;flex:1"><b>'+esc(labelOf(r))+'</b><div class="address">'+esc(addressOf(r))+'</div><small>'+esc(labelStatus(r))+(r.music_fm_mhz?' · '+esc(r.music_fm_mhz)+' FM':'')+(isVisited(r)?' · Visited':'')+'</small><small class="location-status">'+esc(locationText(r))+(origin&&coordinatesOf(r)?' · '+distanceMiles(origin,coordinatesOf(r)).toFixed(1)+' mi away':'')+'</small>'+'</div><div class="actions">'+btn(isFavorite(r)?'♥':'♡','favorite','iconbtn '+(isFavorite(r)?'active-fav':''),'data-key="'+k+'" aria-label="'+(isFavorite(r)?'Remove from Favorite Displays':'Add to Favorite Displays')+'"')+tripPin(r)+btn('›','detail','iconbtn','data-key="'+k+'" aria-label="Display details"')+'</div></div></article>';
}
function lodgeLegend(){return '<span><img class="legend-art" src="'+lodge+'" alt="">Jingle Lodge</span>';}
function lodgeDetails(){if(!state.baseResult)return;modal('<h2 class="dialogtitle">Jingle Lodge · Base Camp</h2><div class="lodge-details"><img src="'+lodge+'" alt="" width="128"><p>'+esc(state.baseAddress)+'</p></div><small>Saved on this device.</small>');}
function mapLegend(){
 const expanded=state.legendExpanded;
 const items=[['available','Display'],['favorite','Favorite'],['visited','Visited'],['closed','Unavailable']].map(([v,l])=>'<span><i aria-hidden="true" class="legend-bulb '+v+'"></i>'+l+'</span>').join('');
 return '<section class="atlas-legend" aria-label="Map marker legend">'+btn('Map Legend <span aria-hidden="true" class="legend-chevron">'+(expanded?'▴':'▾')+'</span>','legend-toggle','legend-toggle','aria-expanded="'+expanded+'" aria-controls="map-legend-items"')+
 '<div id="map-legend-items" class="map-legend" '+(expanded?'':'hidden')+'>'+items+'<span><i class="legend-stop" aria-hidden="true">1</i>Selected Stop</span><span><i class="legend-fm" aria-hidden="true">FM</i>FM Radio</span><span><i class="legend-cluster" aria-hidden="true">3</i>Cluster</span><span><img class="legend-art" src="'+vehicle+'" alt="">Jingle Cruiser</span>'+lodgeLegend()+'</div></section>';
}
function mapPanel(){
 const points=explorationPoints();
 if(!linked())return '<div class="map"><div class="map-placeholder"><b>Christmas lights map</b><p class="muted">'+(state.token?'Enable maps once to automatically see displays.':'Maps are temporarily unavailable. Browse the list instead.')+'</p>'+btn('Enable maps','map','secondary',state.token?'':'disabled')+'</div></div>';
 return (state.regionChoice?'':state.gpsStatus==='unavailable'?'<p class="muted">Location unavailable. Enable location in device settings or explore the map without GPS.</p>':currentGPS()?'<small>Location accuracy approximately '+formatAccuracy(state.gps.accuracy)+'</small>':state.gpsStatus==='expired'?'<small>Location expired. Tap My location to refresh.</small>':'')+
 mapLegend()+
 '<div class="map"><div id="interactive-map" class="interactive-map" aria-label="Interactive display map"></div><p id="mapempty" '+(points.length?'hidden':'')+'>No mapped locations match your filters.</p><p id="maperror" class="muted" hidden>Map unavailable. Use the display list below.</p></div>'+
 '<small>Tap a cluster to zoom in or a lightbulb to view a display. FM badge = known radio frequency. Red does not mean open now.</small>';
}
function chooseRegionPanel(){
 if(!state.regions.length)return '';
 return '<div class="field"><label for="fallback-region">Exploration location</label><select aria-label="Explore area" id="fallback-region" '+(state.catalogStatus==='loading'?'disabled':'')+'><option value="">Near me</option><option value="base" '+(state.regionChoice==='base'?'selected':'')+'>Near Base Camp</option>'+explorationChoices().map(r=>'<option value="'+esc(r.id)+'" '+(state.regionChoice===r.id?'selected':'')+'>'+esc(r.name)+'</option>').join('')+'<option value="custom" '+(state.regionChoice==='custom'?'selected':'')+'>'+esc(state.regionChoice==='custom'?state.customLabel:'Search another location')+'</option></select>'+(state.regionChoice?'<small>Previewing '+esc(explorationName())+' · Your departure point is independent.</small>':'')+(state.regionChoice==='custom'?btn('Change custom location','custom-location','outline full'):'')+'</div>';
}
function explore(fav=false){
 const query=fav?state.favQuery:state.query,filter=fav?state.favFilter:state.filter;
 const list=fav&&state.favStatus==='loading'?[]:visibleRows(fav),loading=fav?state.favStatus==='loading':state.catalogStatus==='loading'||!state.regionChoice&&state.gpsStatus==='locating';
 const stars=(fav?list:state.data).filter(r=>state.must.has(keyOf(r))).length;
 return '<div class="titlebar"><h2>'+(fav?'Favorite Displays':'Explore Displays')+'</h2>'+(!fav?btn(loading?'Locating…':'⌖ My Location','locate','outline',loading?'disabled':''):'')+'</div>'+
 (!fav&&state.catalogNotice?info(state.catalogNotice,'warning'):'')+
 (!fav&&!state.data.length?(loading?'<p role="status" class="muted">Finding Christmas displays near you…</p>':'<div class="panel empty"><h3>No nearby displays loaded</h3><p>Allow location access or choose an available area below.</p></div>'):'')+
 (!fav&&state.catalogMode==='auto'?chooseRegionPanel():'')+
 (!fav&&state.data.length?mapPanel():'')+(fav?favoriteLocationPanel():'')+

 (fav||state.data.length?'<div class="field"><label for="search">Find a display</label><input id="search" placeholder="Name or address" value="'+esc(query)+'"></div><div class="row"><label for="listfilter">Filter</label><select id="listfilter">'+displayFilters.filter(([key])=>!fav||key!=='favorite').map(([key,label])=>'<option value="'+key+'" '+(filter===key?'selected':'')+'>'+label+'</option>').join('')+'</select></div>'+(!fav?'<div class="row"><label for="radius">Within</label><select id="radius" '+(exploreOrigin()&&!loading?'':'disabled')+'><option value="all" '+(state.radius==='all'?'selected':'')+'>All regional displays</option>'+[5,10,25,50,100,1000].map(n=>'<option value="'+n+'" '+(String(n)===state.radius?'selected':'')+'>'+n.toLocaleString('en-US')+' mi</option>').join('')+'</select></div>':'')+'<div id="displaylist">'+(list.length?list.map(displayRow).join(''):'<p class="empty muted">'+(fav?(state.favStatus==='loading'?'Loading favorites…':state.favorites.size?'No favorite displays match these filters.':'Heart a display in Explore to save it.'):'No matching displays.')+'</p>')+'</div>':'')+
 (fav||state.data.length?dock(btn('Plan My Safari'+(stars?' · '+stars+' Must-See'+(stars===1?'':'s'):''),'plan','primary full',(list.length||!fav&&stars)&&!loading?'':'disabled')):'');
}
function stopBlock(r,automatic=false){
 const star=state.must.has(keyOf(r)),status=availability(r,state.date);
 if(state.plannerArea&&!state.plannerArea.has(keyOf(r)))return 'Outside the current starting area';
 if(status==='closed')return 'Outside listed dates';
 if(status==='unknown'&&!state.unknown&&!star)return 'Schedule unconfirmed';
 if(state.excludeVisited&&state.planFilter!=='visited'&&isVisited(r)&&!star)return 'Previously visited';
 if(state.freeOnly&&r.admission!=='free')return 'Not confirmed free';
 if(!coordinatesOf(r))return 'Location unavailable';
 return '';
}
function eligible(r,ignoreSelected=false){
 const k=keyOf(r);
 return (ignoreSelected||state.must.has(k)||state.stopMode==='additional'&&state.chosen.has(k))&&!stopBlock(r);
}
function blockedStars(automatic=true){return candidates().filter(r=>state.must.has(keyOf(r))&&stopBlock(r,automatic));}
function stopWarnings(r){return [availability(r,state.date)==='unknown'?'Schedule unconfirmed':null,(!r.admission||r.admission==='unknown')?'Admission unconfirmed':null].filter(Boolean).join(' · ');}
function historyPanel(){
 return '<div class="panel"><div class="titlebar"><h3>My Safaris</h3>'+btn('View My Safaris','history','outline')+'</div><small>'+state.history.filter(x=>x.kind==='saved').length+' saved · '+state.history.filter(x=>x.kind!=='saved').length+' past Safaris</small></div>';
}
const dateLabel=d=>{const dt=new Date(d+'T12:00:00');return Number.isNaN(dt.getTime())?d:dt.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});};
const recordExtra=h=>'data-key="'+esc(h.id)+'"';
const recordStats=h=>'<div class="stats safari-stats"><div><b>'+h.stops.length+'</b><span>Displays</span></div><div><b>'+(h.estimatedMiles==null?'—':h.estimatedMiles+' mi')+'</b><span>Distance</span></div><div><b>'+(h.estimatedMinutes==null?'—':clock(h.estimatedMinutes))+'</b><span>Est. total</span></div></div>';
const elapsedLabel=seconds=>seconds===null?'':seconds<60?'Under 1 min':clock(Math.floor(seconds/60));
function tripHistoryText(h,detail=false){
 if(h.kind==='saved'){
  if(!detail){
   const t=savedSafariTiming(h),stamp=formatTripStamp(t.stamp,t.zone,{date:true,seconds:true});
   return tripInfo(h)+'<p class="muted">Finish · '+esc(placeLabel(savedFinish(h)))+'</p>'+(stamp?'<p class="trip-time saved-time">'+esc(t.label+' '+stamp)+'</p>':'');
  }
  const created=formatTripStamp(h.createdAt,h.createdTimeZone||h.savedTimeZone,{date:true}),updated=formatTripStamp(h.updatedAt||h.recordedAt,h.savedTimeZone,{date:true});
  return tripInfo(h)+'<p class="muted">Finish · '+esc(placeLabel(savedFinish(h)))+'</p>'+(created?'<p class="muted">Created '+esc(created)+'</p>':'')+(updated?'<p class="muted">'+(h.updatedAt?'Last updated ':'Saved record · ')+esc(updated)+'</p>':'');
 }
 const t=historyTiming(h),date=tripLocalDate(t.start||t.end,t.start?t.startZone:t.endZone)||dateLabel(h.date);
 const crossDate=t.start&&tripLocalDate(t.start,t.startZone)!==tripLocalDate(t.end,t.endZone);
 const opts={date:!!crossDate,seconds:detail};
 const start=formatTripStamp(t.start,t.startZone,opts),end=formatTripStamp(t.end,t.endZone,opts);
 const timing=start&&end?start+' – '+end:end?'Ended '+end:'';
 return '<p class="muted trip-date">'+esc(date)+'</p>'+(timing?'<p class="trip-time">'+esc(timing)+'</p>':'')+(t.elapsed!==null?'<p class="muted trip-elapsed">'+esc(elapsedLabel(t.elapsed))+' elapsed</p>':'')+(detail&&t.end&&!t.endZone?'<p class="muted">Time shown in this device’s time zone.</p>':'')+(detail&&h.date&&dateLabel(h.date)!==date?'<p class="muted">Finish · '+esc(placeLabel(savedFinish(h)))+'</p>':'');
}
function removeSafari(k){if(trip.id===k){trip=freshTrip();rememberTrip();}state.history=state.history.filter(x=>x.id!==k);if(state.historyId===k)state.historyId=null;write('safariHistory',state.history);close();render();}
function historyScreen(){
 const saved=sortSavedSafaris(state.history.filter(x=>x.kind==='saved')),past=sortTripHistory(state.history.filter(x=>x.kind!=='saved')),favorites=sortFavoriteSafaris(state.history),list=state.historyFilter==='history'?past:state.historyFilter==='favorites'?favorites:saved;
 return '<h2>My Safaris</h2>'+btn('New Safari','new-plan','primary full')+'<div class="safari-tabs" aria-label="Safari lists">'+[['saved','Saved ('+saved.length+')'],['history','History ('+past.length+')'],['favorites','Favorites ('+favorites.length+')']].map(([key,label])=>btn(label,'history-filter','outline','data-key="'+key+'" aria-pressed="'+(key===state.historyFilter)+'"')).join('')+'</div>'+
 (list.length?list.map(h=>{const c=historyCounts(h);return '<article class="panel safari-card"><div class="row safari-card-heading"><div><h3>'+esc(safariName(h))+'</h3><small>'+esc(safariCities(h))+'</small></div>'+(h.kind==='saved'?'':'<span class="chip">'+(h.kind==='completed'?'Completed':'Ended early')+'</span>')+'</div>'+tripHistoryText(h)+(h.kind==='saved'?'':'<p class="muted">'+c.visited+' visited · '+c.skipped+' skipped</p>')+recordStats(h)+'<div class="'+(h.kind==='saved'?'saved-safari-actions':'history-safari-actions')+'">'+btn(h.kind==='saved'?'Start My Safari':'Repeat Safari',h.kind==='saved'?'start-saved':'repeat-history','primary',recordExtra(h))+btn('Details','history-detail','outline',recordExtra(h))+btn(h.favorite?'♥':'♡','favorite-safari','iconbtn '+(h.favorite?'active-fav':''),recordExtra(h)+' aria-label="'+(h.favorite?'Remove from Favorite Safaris':'Add to Favorite Safaris')+'" aria-pressed="'+!!h.favorite+'"')+btn('<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg>','delete-history','iconbtn danger',recordExtra(h)+' aria-label="Delete Safari '+esc(safariName(h))+'"')+'</div></article>'}).join(''):'<div class="panel empty"><p>'+({saved:'No saved Safaris yet. Plan and save one for later.',history:'No completed or ended Safaris yet.',favorites:'Tap the heart on a saved or past Safari to find it here.'}[state.historyFilter])+'</p></div>');
}
function detailHistory(h){
 const c=historyCounts(h),saved=h.kind==='saved',key=recordExtra(h);
 modal('<h2 class="dialogtitle">Safari Details</h2><h3 class="safari-detail-name">'+esc(safariName(h))+'</h3><p class="muted">'+esc(safariCities(h))+'</p>'+tripHistoryText(h,true)+(saved?'<span class="chip">Saved · Not started</span>':'<span class="chip">'+(h.kind==='completed'?'Completed':'Ended early')+'</span><p>'+c.visited+' visited · '+c.skipped+' skipped · '+c.remaining+' remaining</p>')+recordStats(h)+'<div class="stack">'+btn(saved?'Start My Safari':'Repeat Safari',saved?'start-saved':'repeat-history','primary full',key)+(saved?'<div class="safari-actions">'+btn('Edit Safari','edit-safari','outline',key)+btn(h.favorite?'♥ Remove from Favorite Safaris':'♡ Add to Favorite Safaris','favorite-safari','outline',key+' aria-pressed="'+!!h.favorite+'"')+'</div>':btn(h.favorite?'♥ Remove from Favorite Safaris':'♡ Add to Favorite Safaris','favorite-safari','outline full',key+' aria-pressed="'+!!h.favorite+'"'))+'</div><h3 class="safari-section">Planned Stops</h3>'+h.stops.map((r,i)=>'<div class="routeitem"><span class="number">'+(i+1)+'</span><div><b>'+esc(r.name)+'</b>'+(!saved?'<small>'+esc(r.status)+'</small>':'')+'</div></div>').join('')+'<div class="stack safari-section">'+(saved?btn('View Route','view-safari','outline full',key)+btn('Rename Safari','rename-safari','outline full',key):'')+btn('Duplicate Safari','duplicate-safari','outline full',key)+btn('Delete Safari','delete-history','outline danger full',key)+'</div>');
}
function recordSafari(kind){
 const p=state.plan;if(!p||p.preview&&kind!=='saved')return;
 const totals=planTotals(p),old=state.history.find(x=>x.id===state.historyId&&x.kind==='saved');
 const rec=makeSafariRecord({plan:p,id:kind==='saved'?(old?.id||crypto.randomUUID()):crypto.randomUUID(),savedId:old?.id||null,name:state.safariName||old?.name||'',favorite:kind==='saved'&&!!old?.favorite,date:state.date,regions:p.regions??(state.catalogMode==='auto'?state.catalogKey.split('|').filter(Boolean):[]),kind,outcomes:kind==='saved'?[]:state.outcomes,preferences:{...state,regionChoice:planChoice()},previous:kind==='saved'?old:null,startedAt:state.tripStartedAt,startTimeZone:state.tripStartZone,estimatedMinutes:totals?Math.ceil(totals.total/60):null,estimatedMiles:p.road?Math.round(p.road.distance/160.9344)/10:null});
 if(!rec)return;if(p.to)Object.assign(rec.preferences,{tripFrom:p.from,camp:campStamp(p),tripEnd:p.to,locked:p.locked});if(kind==='saved'){state.historyId=rec.id;state.safariName=safariName(rec);}state.history=upsertSafari(state.history,rec);write('safariHistory',state.history);
}
function beginSafari(){if(!state.plan||state.tab!=='review')return;if(!state.plan.preview)selectDate(tripDay());state.index=0;state.done=0;state.skipped=0;state.outcomes=[];state.tripStartedAt=state.plan.preview?null:new Date().toISOString();state.tripStartZone=state.plan.preview?null:deviceZone();state.endedEarly=false;state.launchPending=false;state.tab='active';checkpoint();}
function finishSafari(early){if(state.tab!=='active'||!state.plan)return;write('resume-v1',null);stopIntegratedNavigation();state.endedEarly=early;if(!state.plan.recorded)recordSafari(early?'ended':'completed');trip=freshTrip();rememberTrip();go('complete');}
async function resolveSavedRows(h,allowMissing=false){
 let loaded=null,rows=state.data;
 if(h.regions.length){
  if(!state.regions.length){const index=await getRegions();state.regions=index.value;}
  const regions=state.regions.filter(r=>h.regions.includes(r.id));
  if(regions.length!==h.regions.length)throw Error('Saved region is unavailable. Open Explore first.');
  const result=await getRegionalDisplays(regions);
  if(result.failed)throw Error('Some saved regional catalogs are unavailable. Try again when connected.');
  rows=result.data.filter(r=>coordinatesOf(r));loaded={rows,headers:result.headers,regions};
 }
 const ordered=h.stops.map(s=>rows.find(r=>keyOf(r)===s.key));
 const missing=h.stops.filter((s,i)=>!ordered[i]||!coordinatesOf(ordered[i]));
 if(missing.length&&!allowMissing)throw Error('A saved stop is no longer available: '+missing.map(s=>s.name).join(', ')+'. Edit the Safari to remove or replace it. Your saved Safari has not changed.');
 return {ordered:ordered.filter(r=>r&&coordinatesOf(r)),loaded,missing};
}
function useSavedCatalog(loaded){
 if(!loaded)return;
 state.catalogRev++;state.catalogStatus='ready';state.catalogMode='auto';state.data=loaded.rows;state.headers=loaded.headers;state.file=loaded.regions.map(r=>r.name).join(' + ');state.catalogKey=loaded.regions.map(r=>r.id).join('|');
}
function setSavedPreferences(h,ordered,editing){
 resetPlan();clearPlannerCatalog();state.historyId=editing&&h.kind==='saved'?h.id:null;state.safariName=safariName(h);
 const keys=ordered.map(keyOf);state.scope=new Set(keys);state.scopeKind='history';state.planFilter='all';state.chosen=new Set(keys);state.must=new Set(keys);state.stopMode='must';state.modeExplicit=true;state.planSort='nearest';state.autoCandidates=false;state.excludeVisited=false;
 state.budget=h.preferences.budget||90;state.dwell=h.preferences.dwell||3;state.unknown=h.preferences.unknown;state.freeOnly=h.preferences.freeOnly;
 defaultStart();state.startMode=h.preferences.startMode==='exploration'?(state.regionChoice?'exploration':'gps'):(h.preferences.startMode||'gps');state.endMode=h.preferences.endMode||'return';state.start=h.preferences.startQuery||'';state.end=h.preferences.endQuery||'';
}
async function repeatHistory(h){
 if(!h)return;close();setBusy(true);
 try{const {ordered,loaded}=await resolveSavedRows(h);useSavedCatalog(loaded);state.regionChoice='';state.customOrigin=null;state.customLabel='';setSavedPreferences(h,ordered,false);selectDate(today());state.tab='plan';state.notice='Review today’s date, starting and ending locations before repeating this Safari.';window.scrollTo(0,0);}
 catch(e){state.notice='Error: '+e.message;}finally{setBusy(false);void refreshPlannerLocation();}
}
// Saved stops always retain the reviewed order; only the road estimate is refreshed.
async function openSaved(h,action){
 if(!h||h.kind!=='saved'||state.busy)return;
 close();state.notice='';setBusy(true);
 const starting=action==='start';
 try{
  const {ordered,loaded,missing}=await resolveSavedRows(h,action==='edit');
  if(missing.length){if(!confirm('These saved stops are no longer available: '+missing.map(r=>r.name).join(', ')+'. Edit the Safari without them? Your original remains unchanged until you save.'))return;if(!ordered.length){useSavedCatalog(loaded);state.regionChoice='';setSavedPreferences(h,[],true);state.scope=null;state.stopMode='additional';state.tab='plan';state.notice='Choose replacement displays, then review and update your Safari.';return;}}
  const date=starting?today():h.date;
  if(starting&&h.date!==date&&!confirm('This Safari was planned for '+dateLabel(h.date)+'. Start it today instead?'))return;
  const unavailable=starting?ordered.filter(r=>availability(r,date)==='closed'||h.preferences.freeOnly&&r.admission!=='free'):[];
  if(unavailable.length)throw Error('These stops are not available with the current date or preferences: '+unavailable.map(labelOf).join(', ')+'. Edit the Safari before starting.');
  const remote=!!h.preferences.remote||h.preferences.startMode==='exploration';
  const storedChoice=explorationChoices().find(r=>r.id===h.preferences.regionChoice)||state.regions.find(r=>h.regions.includes(r.id));
  const preview=!starting&&remote&&!!storedChoice;
  const startMode=h.preferences.startMode==='exploration'?'gps':(h.preferences.startMode||'gps');
  const endMode=h.preferences.endMode||'return';
  if(!linked())throw Error('Enable maps in Settings before starting this Safari.');
  if(startMode==='custom'||endMode==='custom'||startMode==='base'&&!state.baseResult||endMode==='base'&&!state.baseResult){
   useSavedCatalog(loaded);state.regionChoice=preview?storedChoice.id:'';setSavedPreferences(h,ordered,true);selectDate(date);state.tab='plan';state.notice='Choose the saved starting or ending address again before continuing. Temporary address search results are not retained.';return;
  }
  const start=preview?storedChoice.center:startMode==='base'?state.baseResult.coords:await gps(starting&&remote);
  if(starting&&remote&&distanceMiles(start,coordinatesOf(ordered[0]))>50)throw Error('You are not near the first display. Your Safari is still saved. Start it when you arrive or edit the starting location.');
  if(starting&&ordered.some((r,i)=>availability(r,date)==='unknown'&&h.stops[i].schedule!=='unknown')&&!confirm('Some display schedules are unconfirmed. Check before visiting. Start this Safari?'))return;
  useSavedCatalog(loaded);state.regionChoice=preview?storedChoice.id:'';state.customOrigin=null;state.customLabel='';setSavedPreferences(h,ordered,true);selectDate(date);
  if(starting)state.startMode=startMode;
  const startLabel=preview?storedChoice.name:startMode==='base'?'Base Camp':'Current location';
  const endLabel=endMode==='last'?'Last display':endMode==='base'?'Base Camp':startLabel;
  const points=[start,...ordered.map(coordinatesOf)],end=endMode==='last'?null:endMode==='base'?points.length:0;
  if(endMode==='base')points.push(state.baseResult.coords);
  const p={preview,savedRoute:true,startBase:!preview&&startMode==='base',endBase:endMode==='base'||endMode==='return'&&!preview&&startMode==='base',rows:[null,...ordered],order:ordered.map((_,i)=>i+1),points,startLabel,endLabel,startNav:startMode==='base'&&!preview?state.baseAddress:coordinateText(start),endNav:endMode==='last'?'':endMode==='base'?state.baseAddress:endMode==='return'&&startMode==='base'&&!preview?state.baseAddress:coordinateText(start),end,budget:state.budget,dwell:state.dwell,omitted:[]};
  state.plan=p;state.tab='review';state.launchPending=false;if(missing.length)state.notice='Unavailable stops will be removed only if you update this Safari: '+missing.map(r=>r.name).join(', ')+'.';window.scrollTo(0,0);
  if(linked())await updateRoad(p);
  if(starting){
   if(!p.road||planTotals(p).total>p.budget*60){state.notice='The driving route or time estimate has changed. Review it before starting; your saved itinerary is unchanged.';return;}
   if(!handoffSegments(p).length){state.notice='Navigation is unavailable. Review your Safari before starting.';return;}
   if(useIntegrated(p)){state.notice='Review the updated itinerary, then start Jingle Safari Navigation when ready.';return;}
   beginSafari();state.launchPending=true;
  }else if(action==='edit'){state.scope=null;state.must.clear();state.stopMode='additional';state.modeExplicit=true;}
 }catch(e){state.notice='Error: '+e.message;}finally{setBusy(false);void refreshPlannerLocation();}
}
function stopsPanel(){
 const rows=sortedCandidates(),mustCount=state.must.size,shown=state.stopMode==='must'?rows.filter(r=>state.must.has(keyOf(r))):rows;
 const count=rows.filter(r=>eligible(r)&&coordinatesOf(r)).length,blocked=blockedStars();
 const uncertain=shown.filter(r=>state.must.has(keyOf(r))&&eligible(r)&&stopWarnings(r));
 const origin=planningOrigin(),originLabel=state.startMode==='exploration'?planRemoteName():state.startMode==='base'?'Base Camp':state.startMode==='custom'?'starting address':'current location';
 const sortOptions=[['nearest','Nearest first'],['farthest','Farthest first'],['must','Must-Sees first'],['name','Name (A–Z)']];
 return '<div class="panel" id="safari-stops"><h3>Safari Stops</h3>'+(state.plannerNotice?'<p class="muted" role="status">'+esc(state.plannerNotice)+'</p>':'')+(['error','empty'].includes(state.plannerStatus)?btn('Retry nearby displays','retry-planner-catalog','outline full'):'')+'<p><b>'+mustCount+' Must-See '+(mustCount===1?'Display':'Displays')+'</b></p><div class="stack stop-modes"><label class="check stop-mode"><input type="radio" name="stop-mode" value="must" '+checked(state.stopMode==='must')+'><span><b>Must-Sees Only</b><small>Visit only the displays I’ve starred.</small></span></label><label class="check stop-mode"><input type="radio" name="stop-mode" value="additional" '+checked(state.stopMode==='additional')+'><span><b>Include Additional Displays</b><small>Find more displays that fit my available time.</small></span></label></div>'+
 '<div class="field planner-filter"><label for="plan-filter">Filter</label><select id="plan-filter">'+displayFilters.map(([v,l])=>'<option value="'+v+'" '+(state.planFilter===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></div>'+
 (state.planFilter!=='all'&&mustCount?'<small>Must-Sees stay included even when they do not match this filter.</small>':'')+
 '<div class="row" style="margin-top:14px"><label for="plan-sort">Sort by</label><select id="plan-sort">'+sortOptions.map(([v,l])=>'<option value="'+v+'" '+(state.planSort===v?'selected':'')+'>'+l+'</option>').join('')+'</select></div><small>'+(origin?'Approx. straight-line distance from '+esc(originLabel)+(state.startMode==='gps'&&!freshGPS()?' (last known).':'.'):state.startMode==='gps'?'Distances appear when your location is detected.':'Distances appear when you choose a starting address.')+'</small>'+
 (state.stopMode==='additional'?'<div class="row" style="margin-top:10px">'+btn('Select nearby displays','selectall','outline',origin&&!plannerCatalogBlocked()?'':'disabled')+btn('<span aria-hidden="true">×</span> Clear Extras','clear','outline action-button')+'</div>':'')+
 (blocked.length?info('Cannot route to: '+blocked.map(r=>labelOf(r)+' — '+stopBlock(r,true)).join('; ')+'. Change preferences or remove the star.','warning'):'')+
 (uncertain.length?info('Must-Sees included with unconfirmed details: '+uncertain.map(r=>labelOf(r)+' — '+stopWarnings(r)).join('; ')+'. Check before visiting.','warning'):'')+
 (shown.length?shown.map(r=>{const k=keyOf(r),star=state.must.has(k),d=planningDistance(r),selected=star||state.stopMode==='additional'&&state.chosen.has(k);return '<div class="display"><div class="row"><label class="check" style="flex:1"><input type="checkbox" data-candidate="'+k+'" '+checked(selected)+' '+(star||state.stopMode==='must'||!eligible(r,true)?'disabled':'')+'><span>'+esc(labelOf(r))+'<br><small>'+esc(labelStatus(r))+(d===null?' · Distance unavailable':' · '+d.toFixed(1)+' mi away')+(!coordinatesOf(r)?' · Location unavailable':'')+'</small></span></label>'+btn(star?'★':'☆','must','iconbtn '+(star?'must-selected':''),'data-key="'+k+'" aria-pressed="'+star+'" aria-label="'+(star?'Remove Must-See ':'Make Must-See ')+esc(labelOf(r))+'"')+'</div></div>'}).join(''):'<p class="muted">'+(state.stopMode==='must'?'No Must-Sees selected. Star displays in Explore or choose Include Additional Displays.':'No displays match this filter.')+'</p>')+
 '<p class="muted">'+count+' '+(count===1?'display':'displays')+' ready for automatic planning</p></div>';
}
function gpsPlannerStatus(){
 const last=Boolean(state.gps),pending=state.gpsStatus==='locating'||Boolean(state.gpsRequest),failed=state.gpsStatus==='unavailable';
 const message=failed?(last?'Location refresh failed. Showing last known location.':'Location unavailable. Allow location access or choose another start.'):pending?(last?'Updating location… using last known location.':'Finding your location…'):last?(freshGPS()?'Location detected':'Using last known location. Updating automatically.'):'Finding your location…';
 return '<div id="planner-gps-status" class="planner-gps"><small role="status" class="'+(failed?'gps-failure':last&&!pending&&freshGPS()?'gps-success':'muted')+'">'+(last&&!failed&&!pending&&freshGPS()?'<span aria-hidden="true">✓ </span>':'')+esc(message)+'</small>'+(failed?btn('Retry location','gps','outline'):'')+'</div>';
}
function planScreen(){
 const cnt=candidates().filter(r=>eligible(r)&&coordinatesOf(r)).length;
 const blocked=blockedStars();
 const available=candidates().filter(r=>eligible(r,true));
 return '<div class="titlebar"><h2>Plan My Safari ✨</h2>'+btn('<span aria-hidden="true">↺</span> Reset Preferences','reset','outline action-button')+'</div>'+historyPanel()+
 (!state.file?info('No display catalog loaded. Open Explore to find displays.','warning')+btn('Explore displays','explore','primary full'):'')+
 '<div class="panel"><div class="field"><label for="startmode">Start</label><select id="startmode">'+(planChoice()?'<option value="exploration" '+(state.startMode==='exploration'?'selected':'')+'>'+esc(planRemoteName())+' (preview)</option>':'')+'<option value="gps" '+(state.startMode==='gps'?'selected':'')+'>Current location</option><option value="base" '+(state.startMode==='base'?'selected':'')+'>Base Camp</option><option value="custom" '+(state.startMode==='custom'?'selected':'')+'>Different address</option></select></div>'+
 (state.startMode==='exploration'?'<small>Starting from the selected exploration location.</small>':state.startMode==='gps'?gpsPlannerStatus():endpointField('start'))+
 '<div class="field" style="margin-top:12px"><label for="endmode">End</label><select id="endmode"><option value="return" '+(state.endMode==='return'?'selected':'')+'>Return to starting location</option><option value="base" '+(state.endMode==='base'?'selected':'')+'>Return to Base Camp</option><option value="last" '+(state.endMode==='last'?'selected':'')+'>Last display</option><option value="custom" '+(state.endMode==='custom'?'selected':'')+'>Different address</option></select></div>'+
 endpointField('end')+'</div>'+
 '<div class="panel"><div class="row"><label for="time">Time available</label><output id="timeout" class="big-value">'+clock(state.budget)+'</output></div><input id="time" type="range" min="30" max="240" step="15" value="'+state.budget+'"><div class="row muted"><span>30 min</span><span>4 hr</span></div><hr><div class="row"><label for="dwell">Viewing time per stop</label><select id="dwell" style="width:110px">'+[1,2,3,5,8,10,15].map(n=>'<option '+(n===state.dwell?'selected':'')+' value="'+n+'">'+n+' min</option>').join('')+'</select></div><div class="field" style="margin-top:12px"><label for="date">Safari date</label><input id="date" type="date" value="'+esc(state.date)+'"></div><label class="check"><input id="unknown" type="checkbox" '+checked(state.unknown)+'> Include additional displays with unconfirmed dates</label><label class="check"><input id="exclude" type="checkbox" '+checked(state.excludeVisited&&state.planFilter!=='visited')+(state.planFilter==='visited'?' disabled':'')+'> Skip visited displays (unless must-see)</label>'+(state.planFilter==='visited'?'<small>Visited Displays filter includes previously visited stops.</small>':'')+(state.freeOnly?'<label class="check"><input id="freeonly" type="checkbox" checked> Keep saved preference: confirmed free only</label>':'')+'</div>'+
 stopsPanel()+
 (!state.token?info('Automatic routing is not available yet. Manual mode gives an unoptimized sequence without ETA.','warning'):'')+
 btn('Review manually (no ETA)','manual','outline full',state.busy||plannerCatalogBlocked()||!candidates().some(r=>eligible(r))||blockedStars(false).length?'disabled':'')+dock(btn(state.busy?'Planning…':'Review My Safari'+(state.stopMode==='must'?' ('+cnt+' '+(cnt===1?'Stop':'Stops')+')':''),'generate','primary full',state.busy||plannerCatalogBlocked()||!cnt||blocked.length||!state.token?'disabled':''));
}
function planTotals(p){return p.road?{drive:p.road.duration,total:p.road.duration+p.dwell*60*p.order.length}:p.matrix?routeTotal(p.order,p.matrix,0,p.end,p.dwell):null;}
function routeStats(p){const t=planTotals(p);let distance=0;if(p.matrix){const path=[0,...p.order,...(p.end===null?[]:[p.end])];for(let i=1;i<path.length;i++){const v=path[i]===path[i-1]?0:p.distances[path[i-1]]?.[path[i]];if(typeof v!=='number'){distance=NaN;break}distance+=v;}}
 if(p.road)distance=p.road.distance;
 return '<div class="stats"><div><b>'+p.order.length+'</b><span>Displays</span></div><div><b>'+((p.matrix||p.road)&&Number.isFinite(distance)?(distance/1609.344).toFixed(1)+' mi':'—')+'</b><span>Distance</span></div><div><b>'+(t?mins(t.total):'—')+'</b><span>Est. total</span></div></div>'+(t?'<p class="muted">Driving '+mins(t.drive)+' + viewing '+p.order.length*p.dwell+' min. No live traffic or queue estimates.</p>':'<p class="status warning">Manual order only. Driving time and time-budget compliance are unknown.</p>')+(t&&t.total>p.budget*60?info('This route exceeds the selected time budget. Change the order or return to planning.','error'):'');}
// Display-specific traffic guidance remains visible before external navigation.
function approachNotice(p){const notes=p.order.map(i=>p.rows[i]).filter(r=>r?.display_type==='neighborhood'&&r.notes);return notes.length?'<div class="route-approach" aria-label="Neighborhood approach guidance">'+notes.map(r=>info(labelOf(r)+': '+r.notes,'warning')).join('')+'</div>':'';}
function routeRows(p,editable=true){return p.order.map((idx,i)=>{const r=p.rows[idx],d=p.points?.[0]&&coordinatesOf(r)?distanceMiles(p.points[0],coordinatesOf(r)):null;const mandatory=state.must.has(keyOf(r));return '<div class="routeitem"><span class="number">'+(i+1)+'</span><div><b>'+esc(labelOf(r))+(mandatory?' ★':'')+'</b><small>'+esc(addressOf(r))+'</small>'+(stopWarnings(r)?'<small class="route-warning">'+esc(stopWarnings(r))+'</small>':'')+(fmFrequency(r)?'<small class="fm-inline">'+esc(fmFrequency(r))+' FM</small>':'')+((p.matrix||p.road)?'<small>'+esc(locationText(r))+(d!==null?' · '+d.toFixed(1)+' mi from start':'')+'</small>':'')+((p.matrix||p.road)?'<small>'+mins(p.road?.legs?.[i]?.duration??p.matrix?.[i===0?0:p.order[i-1]]?.[idx])+' drive</small>':'')+'</div>'+(editable?'<div class="actions">'+btn('↑','up','', 'data-i="'+i+'" aria-label="Move stop up" '+(i===0?'disabled':''))+btn('↓','down','','data-i="'+i+'" aria-label="Move stop down" '+(i===p.order.length-1?'disabled':''))+btn('×','remove','','data-i="'+i+'" aria-label="Remove stop" '+(mandatory||p.order.length<=1?'disabled':''))+'</div>':'')+'</div>'}).join('');}
const providerName=()=>state.nav==='apple'?'Apple Maps':state.nav==='google'?'Google Maps':'Jingle Safari Navigation (Beta)';
const following=()=>state.nav==='follow';
const followHelp='Use your vehicle for directions. Keep Jingle Safari visible for GPS. Mark visits when parked or as a passenger.';
const useIntegrated=p=>(following()||state.nav==='integrated')&&linked()&&!!p?.points&&!p.preview;
function handoffSegments(p){return navigationSegments((following()||state.nav==='integrated')?'apple':state.nav,p.recovered?'':p.startNav,[...p.order.slice(p.recovered?state.index:0).map(i=>navTarget(p,i)),...(p.end===null?[]:[p.endNav])].filter(Boolean));}
function handoffLink(segment,label,start=false){return '<a class="btn primary full" href="'+esc(segment.url)+'" target="_blank" rel="noopener" '+(start?'data-start-safari="true"':'')+'>'+esc(label)+'</a>';}
async function updateRoad(p){
 p.road=null;p.roadError='';if(!p.points||!p.order.length)return;
 try{p.road=await roadDirections(orderedRoutePoints(p),state.token);}catch(e){p.roadError=e.message;}
}
function review(){
 const p=state.plan;if(!p)return planScreen();
 const t=planTotals(p),segments=handoffSegments(p),blocked=state.busy||!p.order.length||p.savedRoute&&!p.road||p.omitted?.length&&!p.omissionsAccepted||t&&(!Number.isFinite(t.total)||t.total>p.budget*60);
 return '<div class="titlebar"><h2>Review My Safari</h2>'+btn('<span aria-hidden="true">✎</span> Edit Plan','plan','secondary action-button')+'</div>'+(p.preview?info('Planning remotely · Save this Safari for later or preview without recording visits.','status'):'')+routeStats(p)+'<div class="panel"><label for="safari-name">Safari name</label><input id="safari-name" maxlength="100" placeholder="Name your Safari (optional)" value="'+esc(state.safariName)+'">'+btn(state.historyId?'Update Saved Safari':'Save Safari','save-safari','outline full',blocked?'disabled':'')+'</div>'+(p.points?(p.startBase||p.endBase?'<div class="map-legend" aria-label="Route map marker legend">'+lodgeLegend()+'<span>S = start · E = end</span></div>':'')+'<div class="map"><div id="interactive-map" class="interactive-map" aria-label="Safari destination map"></div><p id="maperror" hidden>Map unavailable. Use the list below.</p></div><p class="muted">'+(p.road?'Blue line: Mapbox driving route, including your return or final destination.':state.busy?'Calculating road route…':'Road route unavailable; only destination pins shown.')+'</p>':'')+
 (p.roadError?info(p.roadError+' You may retry the road preview or use the estimated matrix times.','warning')+btn('Retry road preview','retry-road','outline full'):'')+'<div class="panel"><h3>Ordered stops</h3><p class="muted">Start: '+esc(p.startLabel)+'<br>End: '+esc(p.endLabel)+'</p>'+routeRows(p)+'<p class="muted">Viewing '+p.dwell+' minutes at each display · '+esc(state.date)+'</p></div>'+
 (p.omitted?.length?'<div class="panel"><h3>Displays not included</h3>'+p.omitted.map(v=>info(v,'warning')).join('')+'<label class="check"><input id="omission-ack" type="checkbox" '+checked(p.omissionsAccepted)+'> Continue without these displays</label></div>':'')+
 (p.preview?dock(btn('Preview My Safari','start','primary full',blocked?'disabled':'')):'<div class="panel"><label for="nav">Navigation</label><select id="nav"><option value="integrated" '+(state.nav==='integrated'?'selected':'')+' '+(!p.points||!linked()?'disabled':'')+'>Jingle Safari Navigation (Beta)</option><option value="follow" '+(following()?'selected':'')+'>Follow Along</option><option value="apple" '+(state.nav==='apple'||state.nav==='integrated'&&!useIntegrated(p)?'selected':'')+'>Apple Maps</option><option value="google" '+(state.nav==='google'?'selected':'')+'>Google Maps</option></select><p class="muted">'+(following()?followHelp:useIntegrated(p)?'Follow the route inside Jingle Safari. Keep the app visible; obey signs and traffic laws. Use controls only when parked or as a passenger.':'Opens your ordered destinations in '+(state.nav==='google'?'Google Maps':'Apple Maps')+'. The navigation app may choose different roads. '+(segments.length>1?'This Safari needs '+segments.length+' navigation segments due to provider limits. Open the next segment when parked.':'All destinations will be sent together.'))+'</p></div>'+dock(approachNotice(p)+(useIntegrated(p)?btn('Start My Safari','start-integrated','primary full',blocked?'disabled':''):blocked||!segments.length?btn('Start My Safari','start','primary full','disabled'):handoffLink(segments[0],'Start My Safari',true))));
}
function active(){
 if(integrated&&state.plan&&!state.plan.preview)return navigationScreen();
 const p=state.plan;if(!p)return planScreen();const returning=state.index===p.order.length;const r=returning?null:p.rows[p.order[state.index]];const target=returning?p.endNav:navTarget(p,p.order[state.index]);
 return '<div class="titlebar"><h2>'+(p.preview?'Safari Preview':'Safari in Progress')+'</h2>'+btn(p.preview?'End Preview':'End Safari','end','outline danger end-safari')+'</div><div class="stats"><div><b>'+state.done+'</b><span>'+(p.preview?'Previewed':'Visited')+'</span></div><div><b>'+state.skipped+'</b><span>Skipped</span></div><div><b>'+Math.max(0,p.order.length-state.index)+'</b><span>Remaining</span></div></div><div class="panel"><small>'+(returning?'Final destination':'Stop '+(state.index+1)+' of '+p.order.length)+'</small><h3 style="font-size:23px">'+esc(returning?(p.end===null?'All stops complete':'End of Safari'):labelOf(r))+'</h3><p>'+esc(returning?(p.end===null?'Finish your Safari when ready.':p.endLabel):addressOf(r))+'</p>'+(!returning?fmCard(r)+fieldButton():'')+(!p.preview?approachNotice(p):'')+(p.preview?info('Preview only · No external maps will open.','status'):handoffSegments(p).length?'<div class="stack">'+handoffSegments(p).map((seg,i)=>handoffLink(seg,handoffSegments(p).length===1?(state.launchPending?'Open Safari in ':'Reopen full Safari in ')+providerName():'Open navigation segment '+(i+1)+' of '+handoffSegments(p).length)).join('')+'</div>':info('Navigation destinations unavailable.','warning'))+'<p class="muted">'+(p.preview?'Explore the Safari interface without changing real visit history.':'Navigation continues in your maps app. Mark visits and use the guide only when parked or as a passenger.')+'</p></div>'+dock('<div class="row">'+btn(returning?'Finish Safari':p.preview?'Preview next stop':'Mark visited',returning?'finish':'visit','primary full')+(!returning?btn('Skip','skip','outline'):'')+'</div>')+
 guideCard()+'<div class="panel"><h3>Safari stops</h3>'+routeRows(p,false)+'</div>';
}
function complete(){return '<h2>'+(state.plan?.preview?(state.endedEarly?'Preview Ended':'Preview Complete!'):state.endedEarly?'Safari Ended':'Safari Complete!')+' ✨</h2><div class="panel empty"><h3>Making spirits bright!</h3><p>'+state.done+' display'+(state.done===1?'':'s')+(state.plan?.preview?' previewed · ':' visited · ')+state.skipped+' skipped.'+(state.endedEarly?' '+Math.max(0,(state.plan?.order.length||0)-state.index)+' remaining.':'')+'</p></div>'+(!state.plan?.preview?btn('View Safari History','history','outline full'):'')+dock(btn('Plan Another Safari','plan','primary full'))}
function render(){
 state.plannerGPSDirty=false;
 const sheetY=main.querySelector?.('.atlas.list .sheet,.atlas.stops .sheet')?.scrollTop||0;const oldNavMap=$('navigation-map');if(oldNavMap)oldNavMap.remove();
 const oldMap=$('interactive-map');if(oldMap)oldMap.remove();
 document.querySelectorAll('nav button').forEach(b=>{const a=b.dataset.tab===state.tab||b.dataset.tab==='plan'&&['review','active','complete','history'].includes(state.tab);a?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
 main.innerHTML=(state.notice?info(state.notice,state.notice.startsWith('Error:')?'error':'warning'):'')+(state.storageError?info('Device storage unavailable; mapping permission and saved preferences may not persist.','warning'):'')+
 (state.tab==='explore'?atlas():state.tab==='favorites'?atlas(true):state.tab==='review'?review():state.tab==='active'?active():state.tab==='complete'?complete():state.tab==='history'?historyScreen():planScreen());
 if(state.busy){main.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);main.setAttribute('aria-busy','true')}else main.removeAttribute('aria-busy');
 if(typeof document.documentElement?.style?.setProperty==='function'){const nav=document.querySelector('nav'),bar=main.querySelector?.('.primary-dock');if(nav?.offsetHeight)document.documentElement.style.setProperty('--nav-height',nav.offsetHeight+'px');if(bar?.offsetHeight)document.documentElement.style.setProperty('--dock-height',bar.offsetHeight+'px');}
 const scroller=main.querySelector?.('.atlas.list .sheet,.atlas.stops .sheet');if(scroller&&sheetY)scroller.scrollTop=sheetY;const container=$('interactive-map');if(container&&linked()){const preview=state.tab==='explore'&&trip.view==='route'&&trip.route;const p=preview||state.plan;const points=(preview||state.tab==='review')&&p?.points?[...routeTerminals(p).map((x,i)=>preview&&!i&&trip.from==='gps'?{...x,status:'gps'}:x),...p.order.map((i,n)=>({coords:p.points[i],label:labelOf(p.rows[i]),number:String(n+1),key:keyOf(p.rows[i])}))]:explorationPoints(); const camera=!preview&&state.tab==='explore'?state.recenter:null; mountInteractiveMap(container,points,state.token,oldMap,k=>{const r=byKey(k);if(r)state.tab==='explore'&&!preview?pickPin(r):details(r)},preview||state.tab==='review'?p?.road?.geometry:null,{mode:preview?'review':state.tab,recenter:camera,cameraKey:state.cameraEpoch,remote:Boolean(state.regionChoice)&&state.regionChoice!=='base',baseFocus:state.regionChoice==='base',vehicle,lodge,onLodge:lodgeDetails}).catch(()=>{const error=$('maperror');if(error)error.hidden=false;});if(camera)state.recenter=null;}else unmountInteractiveMap();
 const navContainer=$('navigation-map');if(navContainer&&integrated){if(navSnapshot.fix||navSnapshot.route)void mountNavigationMap(navContainer,state.token,oldNavMap,vehicle,navSnapshot);paintNavigation();}else unmountNavigationMap();
}
function activeAudioSettings(){modal('<h2 class="dialogtitle">'+esc(activeGuide.name)+' · Safari Guide Audio</h2><p>Adjust audio without ending your Safari.</p><label class="check"><input id="guide-setting" type="checkbox" '+checked(state.guide)+'> Safari Guide audio enabled</label><label for="guide-volume">Guide volume</label><input id="guide-volume" type="range" min="0" max="100" step="5" value="'+state.guideVolume+'"><small>iPhone may use system media volume instead.</small><div class="stack">'+btn('Test Guide Audio','test-guide','outline full')+btn('Stop audio','stop-joke','outline full')+'</div><p id="guide-test-status" role="status" class="muted">'+esc(guideMessage())+'</p>');}
function settings(){
 modal('<h2 class="dialogtitle">Settings</h2><p class="muted">Jingle Safari v0.2.10 Alpha · Personal testing</p><div class="panel"><h3>Maps &amp; routing</h3><p>'+ (state.token?'Automatic planning is available.':'Automatic planning is temporarily unavailable.') +'</p><label class="check"><input id="maps-consent" type="checkbox" '+checked(state.consent)+'> Allow sending address searches, display coordinates, start/end coordinates and current GPS when requesting or rerouting navigation to Mapbox for maps and routing.</label><a href="https://www.mapbox.com/legal/privacy" target="_blank" rel="noopener">Mapbox privacy</a></div><div class="panel"><h3>Install Jingle Safari</h3><p>iPhone: open in Safari, tap the Page Menu (•••) or Share icon, choose Add to Home Screen and turn on Open as Web App.</p><p>Android: open in Chrome, tap the menu (⋮), then Add to Home screen or Install app.</p></div><div class="panel"><h3>Base Camp</h3><p>'+esc(state.baseAddress||'Not set')+(state.baseResult?' · Saved coordinates':state.baseAddress?' · Select address':'')+'</p>'+btn('Set / change Base Camp','address','outline full','data-key="base" data-from="settings"')+(state.baseAddress?btn('Clear Base Camp','clear-base','outline danger full'):'')+'</div>'+voicePanel()+'<div class="panel"><h3>'+esc(activeGuide.name)+' · Safari Guide Audio</h3><label class="check"><input id="guide-setting" type="checkbox" '+checked(state.guide)+'> Safari Guide audio enabled</label><label for="guide-volume">Guide volume</label><input id="guide-volume" type="range" min="0" max="100" step="5" value="'+state.guideVolume+'"><small>iPhone may use system media volume instead.</small>'+btn('Test Guide Audio','test-guide','outline full')+btn('Stop audio','stop-joke','outline full')+'<p id="guide-test-status" role="status" class="muted">'+esc(guideMessage())+'</p><small>For Tesla Bluetooth playback, select Bluetooth as the car audio source or choose iPhone speaker in Control Center while parked. FM and internal streaming may not play phone narration.</small></div><div class="panel"><label class="check"><input id="reduce-setting" type="checkbox" '+checked(state.reduce)+'> Reduce animation</label></div>'+'<div class="panel"><h3>Owner testing</h3>'+btn('Import private CSV','import','outline full')+btn('Reload nearby displays','reload-catalog','outline full')+'</div>'+(state.file?btn('Manage displays','manage','outline full'):'')+(pendingRun()?btn('Resume My Safari','recover-dialog','outline full'):'')+btn('Field Observations ('+observations().length+')','obs-open','secondary full')+btn('Export observations','field-export','outline full')+btn('Forget loaded data','forget','outline danger full')+'<p class="muted">Public regional catalogs load automatically. Private CSV imports override the catalog for this session only; export edits before reloading. Favorites and visits are stored locally. GPS and maps require HTTPS or localhost.</p>');
}
async function loadNearby({locate=false,regionId='',force=false,camera=null}={}){
 if(state.catalogMode!=='auto'||state.busy||state.tab!=='explore')return;
 const rev=++state.catalogRev;state.catalogStatus='loading';state.catalogNotice='';render();
 const isCurrent=()=>rev===state.catalogRev&&state.catalogMode==='auto';
 try{
  const index=await getRegions();if(!isCurrent())return;
  state.regions=index.value;
  if(locate&&!state.regionChoice){state.gpsStatus='locating';render();try{await gps(true);state.gpsStatus='ready';}catch{state.gpsStatus='unavailable';}}
  if(!isCurrent())return;
  const origin=exploreOrigin(),regions=state.regionChoice&&state.regionChoice!=='base'&&state.regionChoice!=='custom'&&state.radius==='all'?[remoteRegion()].filter(Boolean):nearbyRegions(state.regions,origin,state.radius);
  if(!regions.length){if(camera==='gps'&&currentGPS())state.recenter=camera;state.catalogStatus='empty';state.catalogNotice=origin?'No catalog coverage near your location yet. Choose an area to browse.':'Location unavailable. Choose an area or retry My Location.';if(!state.file||locate||state.regionChoice){resetPlan();state.data=[];state.file='';state.catalogKey='';}return;}
  const key=regions.map(r=>r.id).join('|');
  if(!force&&state.catalogKey===key){if(camera)state.recenter=camera;state.catalogStatus='ready';state.catalogNotice=(index.cached?'Using saved regional index; updates unavailable. ':'')+(state.data.some(r=>!coordinatesOf(r))?'Some displays have unverified locations and are excluded.':'');return;}
  const result=await getRegionalDisplays(regions);if(!isCurrent())return;
  if(state.tab!=='explore'){state.catalogStatus='idle';return;}
  resetPlan();state.data=result.data.filter(r=>coordinatesOf(r));state.headers=result.headers;state.file=regions.map(r=>r.name).join(' + ');state.catalogKey=key;state.catalogStatus='ready';if(camera)state.recenter=camera;
  state.chosen=new Set(state.data.slice(0,23).map(keyOf));state.must.clear();state.scope=null;state.scopeKind='all';
  const warnings=[];if(index.cached||result.cached)warnings.push('Using saved regional data; updates unavailable.');if(result.failed)warnings.push('Some regional files could not be loaded.');if(result.missing)warnings.push(result.missing+' displays with unverified locations were excluded.');if(result.issues)warnings.push(result.issues+' duplicate or invalid rows skipped.');
  state.catalogNotice=warnings.join(' ');
 }catch(e){if(isCurrent()){state.catalogStatus='error';state.catalogNotice='Display catalog unavailable. Retry My Location or use Settings to import a private CSV.';}}
 finally{if(isCurrent())render();}
}
// The alpha file picker is a temporary catalog source, used once per session.
// Cancellation or invalid input leaves the picker available.
function chooseCSV(){
 if(state.busy)return;
 const input=$('csvfile');input.value='';input.click();
}
async function loadCSV(file){
 if(!file||state.busy)return;
 setBusy(true);
 try{
  if(file.size>5*1024*1024)throw Error('CSV exceeds the 5 MB alpha limit.');
  const result=parseCSV(await file.text());
  const missing=result.data.filter(r=>!coordinatesOf(r)).length;
  const warnings=[];
  if(result.issues.length)warnings.push(result.issues.length+' invalid/duplicate '+(result.issues.length===1?'row skipped':'rows skipped')+'. '+result.issues.slice(0,5).join(' '));
  if(!result.data.some(r=>coordinatesOf(r)))throw Error('No displays with usable verified locations. Correct the source CSV outside Jingle Safari.');
  if(missing)warnings.push(missing+' '+(missing===1?'display was':'displays were')+' excluded because location data is unavailable.');
  trip=freshTrip();rememberTrip();state.cameraEpoch++;state.catalogRev++;state.catalogMode='manual';state.regionChoice='';state.customOrigin=null;state.customLabel='';defaultStart();state.catalogStatus='ready';state.catalogNotice='';close();resetPlan();state.data=result.data.filter(r=>coordinatesOf(r));state.headers=result.headers;state.file=file.name;
  state.must.clear();state.chosen=new Set(state.data.slice(0,23).map(keyOf));
  state.query='';state.filter='all';state.radius='all';state.scope=null;state.scopeKind='all';
  state.tab='explore';state.notice=warnings.join(' ');window.scrollTo(0,0);
 }catch(err){state.notice='Error: '+err.message+' Existing displays are unchanged.';}
 finally{setBusy(false);if(state.tab==='explore')maybeLocate();}
}
$('csvfile').addEventListener('change',e=>{const file=e.target.files?.[0];if(file)void loadCSV(file);});
function manage(){modal('<h2 class="dialogtitle">Manage displays</h2><p class="muted">Edit display details or export a revised CSV. Add displays and correct addresses in the managed catalog outside Jingle Safari. The original file is untouched.</p><div class="row wrap">'+btn('Export revised CSV','export','primary')+'</div>'+state.data.map(r=>'<div class="display row"><div><b>'+esc(labelOf(r))+'</b><small>'+esc(addressOf(r))+'</small></div>'+btn('Edit','edit','outline','data-key="'+keyOf(r)+'"')+'</div>').join(''));}
function edit(r){if(!r)return;const fields=[['name','Display name'],['display_type','Type'],['admission','Admission'],['music_fm_mhz','FM radio'],['hours_local','Hours'],['start_date','Opening date (YYYY-MM-DD)'],['end_date','Closing date (YYYY-MM-DD)'],['notes','Notes']];modal('<h2 class="dialogtitle">'+'Edit Display</h2><p>'+esc(addressOf(r))+'</p><small>Address and location are managed outside Jingle Safari.</small><form id="editform">'+fields.map(([f,l])=>'<label class="field">'+l+'<input name="'+f+'" value="'+esc(r?.[f])+'" '+(f==='address'?'required':'')+'></label>').join('')+'<button class="primary full" type="submit">Save changes in memory</button></form>'+(r?btn('Delete Display','delete','outline danger action-button full','data-key="'+keyOf(r)+'"'):'')+'<div id="editerror"></div>');
 $('editform').onsubmit=e=>{e.preventDefault();const values=Object.fromEntries([...new FormData(e.target)].filter(([k])=>fields.some(([f])=>f===k)));const record={...r,...values};if(state.data.some(x=>x!==r&&addressOf(x).toLowerCase().trim()===addressOf(record).toLowerCase().trim())){$('editerror').innerHTML=info('Duplicate address.','error');return;}record.display_id=r?.display_id||'JS-'+hash(addressOf(record)+Date.now());if(!r||r.start_date!==record.start_date||r.end_date!==record.end_date)record.test_window_status='';const old=keyOf(r);state.data[state.data.indexOf(r)]=record;for(const s of [state.favorites,state.visited,state.must,state.chosen,...(state.scope?[state.scope]:[])])if(s.delete(old))s.add(keyOf(record));saveLocal();resetPlan();manage();render();};
}
function details(r){modal('<h2 class="dialogtitle">'+esc(labelOf(r))+'</h2><p>'+esc(addressOf(r))+'</p>'+fmCard(r)+'<div class="panel">'+[['Display type',r.display_type],['Admission',r.admission],['Hours',r.hours_local],['Opening date',r.start_date],['Closing date',r.end_date],['Notes',r.notes]].filter(([k,v])=>v&&v!=='unknown').map(([k,v])=>'<div class="row detail-fact"><b>'+k+'</b><span>'+esc(v||'Unknown')+'</span></div><hr>').join('')+'<p>'+esc(labelStatus(r))+' · '+esc(locationText(r))+'</p></div><div class="stack">'+(state.regionChoice?'':'<a class="btn primary" href="'+esc(navURL(state.nav,coordinatesOf(r)?.slice().reverse().join(',')||addressOf(r)))+'" target="_blank" rel="noopener">Navigate to display</a>')+action(selectedIndex(keyOf(r))<0?'+ Add to Safari':'Remove from Safari','toggle',keyOf(r),'secondary')+btn(isFavorite(r)?'♥ Remove from Favorite Displays':'♡ Add to Favorite Displays','favorite','outline','data-key="'+keyOf(r)+'" aria-pressed="'+isFavorite(r)+'"')+(state.regionChoice?'':btn(isVisited(r)?'Undo visited':'Mark visited','togglevisited','outline','data-key="'+keyOf(r)+'"'))+btn('Edit display','edit','outline','data-key="'+keyOf(r)+'"')+'</div>');}
async function gps(force=false){
 if(!force&&freshGPS())return state.gps.coords;
 if(state.gpsRequest)return state.gpsRequest;
 state.gpsAttempt=Date.now();state.gpsStatus='locating';state.gpsErrorCode=0;
 const epoch=state.gpsEpoch;
 const task=new Promise((resolve,reject)=>{
  if(!navigator.geolocation){reject(Object.assign(Error('Location unavailable. Choose another starting location.'),{code:2}));return;}
  navigator.geolocation.getCurrentPosition(p=>{
   const coords=[p.coords.longitude,p.coords.latitude],stamp=p.timestamp;
   if(!coords.every(Number.isFinite)||Math.abs(coords[0])>180||Math.abs(coords[1])>90||!Number.isFinite(stamp)||Date.now()-stamp>=GPS_MAX_AGE){reject(Object.assign(Error('A recent location is unavailable. Try again.'),{code:2}));return;}
   if(epoch!==state.gpsEpoch){reject(Error('Location request cancelled.'));return;}
   state.gps={coords,timestamp:stamp,accuracy:p.coords.accuracy};state.gpsStatus='ready';resolve(coords);
  },err=>reject(Object.assign(Error('Location unavailable. Allow location access or choose another starting location.'),{code:err?.code||2})),{enableHighAccuracy:false,timeout:12000,maximumAge:force?0:30000});
 });
 state.gpsRequest=task;
 try{return await task}catch(err){if(epoch===state.gpsEpoch){state.gpsStatus='unavailable';state.gpsErrorCode=err.code||2;if(err.code===1)state.gps=null;}throw err;}
 finally{if(state.gpsRequest===task)state.gpsRequest=null}
}
function plannerNeedsGPS(){return state.tab==='plan'&&state.startMode==='gps'&&!document.hidden&&!state.busy;}
function refreshPlannerUI(){
 if(state.tab!=='plan'||state.startMode!=='gps'||state.busy)return;
 // Preserve the form, scroll position and open dialogs while a background request settles.
 const status=$('planner-gps-status'),stops=$('safari-stops');
 if(!status||!stops||typeof stops.outerHTML!=='string'){render();return;}
 status.outerHTML=gpsPlannerStatus();
 // Avoid replacing a control that is currently being operated. The next render or blur updates it.
 if(stops.contains(document.activeElement)){state.plannerGPSDirty=true;return;}
 state.plannerGPSDirty=false;stops.outerHTML=stopsPanel();
 const cnt=candidates().filter(r=>eligible(r)&&coordinatesOf(r)).length,blocked=blockedStars();
 const review=main.querySelector('[data-act="generate"]'),manual=main.querySelector('[data-act="manual"]');
 if(review){review.disabled=plannerCatalogBlocked()||!cnt||blocked.length>0||!state.token;review.textContent='Review My Safari'+(state.stopMode==='must'?' ('+cnt+' '+(cnt===1?'Stop':'Stops')+')':'');}
 if(manual)manual.disabled=plannerCatalogBlocked()||!cnt||blockedStars(false).length>0;
}
async function refreshPlannerLocation(force=false){
 if(!plannerNeedsGPS()||state.plannerGPSPending||dialog.open)return;
 if(!force&&(state.gpsStatus==='unavailable'&&(state.gpsErrorCode===1||Date.now()-state.gpsAttempt<GPS_RETRY_DELAY)||state.gps&&Date.now()-state.gps.timestamp<GPS_REFRESH_AGE))return;
 state.plannerGPSPending=true;
 const request=gps(true);refreshPlannerUI();
 try{await request;}catch{}finally{
  state.plannerGPSPending=false;
  if(plannerNeedsGPS()){reselectAutomatic();refreshPlannerUI();if(state.gpsStatus==='ready')void refreshPlanningCatalog();}
  else if(state.tab==='explore'&&!state.regionChoice&&!state.busy&&state.catalogStatus!=='loading'&&!dialog.open&&document.activeElement?.id!=='search')render();
 }
}
async function generate(manual=false){
 if(state.busy||plannerCatalogBlocked())return;
 let eligibleRows=sortedCandidates().filter(r=>eligible(r));
 const blocked=blockedStars(!manual);if(blocked.length){notify('Error: '+blocked.map(r=>labelOf(r)+' — '+stopBlock(r,!manual)).join('; ')+'. Adjust your preferences or remove the star.');return}
 if(!(state.plannerRows??state.data).length||!eligibleRows.length&&!(state.startMode==='gps'&&!planningOrigin()&&state.autoCandidates)){notify('Error: No displays selected for this Safari. Choose displays or adjust your preferences.');return}
 if(eligibleRows.length>23){notify('Error: Please select fewer displays for one Safari (maximum 23).');return}
 if((!manual||state.startMode==='base'||state.endMode==='base')&&!linked()){requestMapPermission('allow-route');return}
 for(const which of ['start','end']){if(['custom','base'].includes(state[which+'Mode'])&&!endpointResult(which)){addressDialog(state[which+'Mode']==='base'?'base':which);return;}}
 const rev=++state.revision;state.notice='';setBusy(true);let refreshArea=false;
 try{
  const startLabel=state.startMode==='exploration'?planRemoteName():state.startMode==='gps'?'Current location':(state.startMode==='base'?'Base Camp · ':'')+endpointResult('start').label;
  const endLabel=state.endMode==='return'?startLabel:state.endMode==='last'?'Last display':(state.endMode==='base'?'Base Camp · ':'')+endpointResult('end').label;
  const previousOrigin=planningOrigin();
  const start=state.startMode==='exploration'?planRemoteOrigin():state.startMode==='gps'?(await gps()):endpointResult('start').coords;
   if(!start)throw Error('Choose an exploration location first.');
  if(state.startMode==='gps'&&state.catalogMode==='auto'&&state.scopeKind!=='favorites'&&(state.scopeKind!=='history'||state.plannerRows!==null)&&plannerAreaRegions(start).map(r=>r.id).join('|')!==(state.plannerKey??state.catalogKey)){refreshArea=true;return;}
  if(!previousOrigin||previousOrigin[0]!==start[0]||previousOrigin[1]!==start[1])reselectAutomatic();eligibleRows=sortedCandidates().filter(r=>eligible(r));
  if(!eligibleRows.length)throw Error('No eligible displays selected.');
  if(eligibleRows.length>23)throw Error('Please select fewer displays for one Safari (maximum 23).');
  const endpoint=['custom','base'].includes(state.endMode)?endpointResult('end').coords:start;
  const base={regions:state.scopeKind==='favorites'?[...new Set([...state.favCatalog].filter(([,rows])=>rows.some(r=>eligibleRows.some(e=>keyOf(e)===keyOf(r)))).map(([id])=>id).concat((state.plannerKey??state.catalogKey).split('|').filter(Boolean)))]:state.catalogMode==='auto'?(state.plannerKey??state.catalogKey).split('|').filter(Boolean):[],preview:state.scopeKind==='favorites'?state.startMode==='exploration':Boolean(state.regionChoice),startBase:state.startMode==='base',endBase:state.endMode==='base'||state.endMode==='return'&&state.startMode==='base',rows:[null,...eligibleRows],startLabel,endLabel,startNav:state.startMode==='base'?state.baseAddress:coordinateText(start),endNav:state.endMode==='last'?'':state.endMode==='base'||state.endMode==='return'&&state.startMode==='base'?state.baseAddress:coordinateText(endpoint),end:state.endMode==='last'?null:0,budget:state.budget,dwell:state.dwell,omitted:[]};
  if(manual){state.plan={...base,order:eligibleRows.map((_,i)=>i+1)};}
  else{
   const token=state.token, missing=[],found=[],points=[];
   points.push(start);
   for(const r of eligibleRows){const coords=coordinatesOf(r);if(coords){points.push(coords);found.push(r);}else{missing.push(labelOf(r)+' — Location unavailable');if(state.must.has(keyOf(r)))throw Error('Must-see '+labelOf(r)+' has an unavailable location. Remove the star or update the catalog outside the app.');}}
   if(!found.length)throw Error('No selected display has an available location.');
   let end=state.endMode==='last'?null:0,endNav=base.endNav;
   if(['custom','base'].includes(state.endMode)){end=points.length;points.push(endpoint);}
   const {durations,distances}=await roadMatrix(points,token);
   const candidates=found.map((_,i)=>i+1),must=candidates.filter(i=>state.must.has(keyOf(found[i-1])));
   const result=optimize({matrix:durations,start:0,end,candidates,must,budget:state.budget,dwell:state.dwell});
   if(result.error)throw Error(result.error);
   if(rev!==state.revision)return;
   state.plan={...base,rows:[null,...found],matrix:durations,distances,end,points,token,endNav,order:result.order,omitted:[...missing,...candidates.filter(i=>!result.order.includes(i)).map(i=>labelOf(found[i-1])+' — '+routeOmission(i,result.order,durations,end,state.dwell,state.budget))]};
   await updateRoad(state.plan);
  }
  if(rev===state.revision){state.tab='review';window.scrollTo(0,0);}
 }catch(e){if(rev===state.revision)state.notice='Error: '+e.message+' You can correct the input or review manually without an ETA.';}
 finally{setBusy(false);if(refreshArea)void refreshPlanningCatalog({explicit:true});}
}
function routeOmission(i,order,matrix,end,dwell,budget){
 const costs=Array.from({length:order.length+1},(_,j)=>routeTotal([...order.slice(0,j),i,...order.slice(j)],matrix,0,end,dwell).total);
 if(!costs.some(Number.isFinite))return 'Road connection unavailable for this route';
 return Math.min(...costs)>budget*60?'Would exceed available time':'Not included in optimized route';
}
async function showMap(){
 if(state.busy)return;if(!linked())return requestMapPermission('allow-map');render();maybeLocate();
}
document.addEventListener('click',async e=>{
 if(e.target.closest('[data-nav-fallback]')){pauseIntegrated();setTimeout(()=>{close();render();},0);return;}
 if(e.target.closest('a.btn.primary')&&state.tab==='active')state.launchPending=false;
 const startLink=e.target.closest('[data-start-safari]');if(startLink){if(state.tab!=='explore'&&state.nav==='integrated'&&!useIntegrated(state.plan))state.nav='apple';if(state.busy){e.preventDefault();return;}if(state.tab==='explore'){if(!trip.route||!linked()||!allowDeparture()){e.preventDefault();return;}if(trip.from==='gps'&&(!freshGPS()||distanceMiles(currentGPS(),trip.route.points[0])>0.15)){e.preventDefault();await showTrip();return notify('Updated departure. Tap Start again.');}materialize();state.tab='review';}beginSafari();setTimeout(()=>go('active'),0);return;}
 const tab=e.target.closest('[data-tab]');if(tab){if(state.busy)return;if(state.tab==='active'){if(!confirm('End this in-progress Safari before leaving?'))return;finishSafari(true);}return tab.dataset.tab==='plan'?(state.historyFilter='saved',go('history')):go(tab.dataset.tab)}
 const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const a=b.dataset.act,k=b.dataset.key,r=byKey(k),i=Number(b.dataset.i);
 if(state.busy)return;
 if(a.startsWith('obs-'))return observationAction(a,i);
 if(a.startsWith('trip-'))return tripAction(a.slice(5),k,b,r);switch(a){
 case 'recover-dialog':close();return offerRecovery();
 case 'field-note':return fieldDialog();
 case 'field-save':return saveField();
 case 'field-export':return exportField();
 case 'resume-run':return recoverRun(false);
 case 'end-run':return recoverRun(true);
 case 'legend-toggle':state.legendExpanded=!state.legendExpanded;write('legendExpanded',state.legendExpanded);render();main.querySelector('[data-act=legend-toggle]')?.focus({preventScroll:true});break;
 case 'settings':if(state.tab==='active'){if(integrated)navigationOptions();else activeAudioSettings();break;}settings();break;
 case 'allow-address':state.consent=true;write('mapsConsent',true);close();addressDialog(k);break;
 case 'address':addressDialog(k,b.dataset.from==='settings');break;
 case 'pick-address':await pickAddress(i);break;
 case 'retry-base':if(searchState?.retryAddress)await saveBaseCamp(searchState.retryAddress);break;
 case 'clear-base':{const back=searchState?.fromSettings||!searchState;clearBaseCamp();close();resetPlan();if(trip.from==='base')trip.from='gps';if(trip.to==='base')trip.to='last';if(state.regionChoice==='base')await switchExploration('');render();if(state.tab==='plan'&&state.startMode==='base')void refreshPlanningCatalog({explicit:true});if(back)settings();break;}
 case 'allow-route':case 'allow-map':state.consent=true;write('mapsConsent',true);close();if(a==='allow-route')await generate(false);else await showMap();break;
 case 'import':chooseCSV();break;
 case 'explore':go('explore');break;
 case 'reload-catalog':if(state.catalogMode==='manual'&&!confirm('Reload public displays? Export private edits first.'))break;close();if(state.catalogMode==='manual'||state.regionChoice){state.cameraEpoch++;if(state.catalogMode==='manual'){trip=freshTrip();rememberTrip()}}state.catalogMode='auto';state.catalogStatus='ready';state.catalogKey='';state.regionChoice='';state.customOrigin=null;state.customLabel='';defaultStart();go('explore');void loadNearby({locate:true,force:true});break;
 case 'manage':manage();break;
 case 'edit':if(r)edit(r);break;
 case 'delete':if(r&&confirm('Remove this display from the loaded CSV? The source file is unchanged.')){state.data=state.data.filter(x=>x!==r);state.must.delete(k);state.chosen.delete(k);state.scope?.delete(k);resetPlan();manage();render()}break;
 case 'export':{if(!confirm('Export a revised copy? The original CSV will not be overwritten. Open only trusted CSVs in spreadsheet programs; formula-like text is preserved.'))return;const blob=new Blob([serializeCSV(state.data,state.headers)],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=(state.file.replace(/\.csv$/i,'')||'Jingle_Safari')+'-revised.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);break;}
 case 'forget':if(confirm('Forget the loaded CSV, current route and saved favorites/visits, Safari history, observations, recovery data and Base Camp on this device?')){close();write('resume-v1',null);write('observations-v1',[]);resetPlan();state.consent=false;write('mapsConsent',false);state.cameraEpoch++;state.catalogRev++;state.catalogKey='';state.catalogStatus='idle';state.catalogNotice='';state.catalogMode='auto';state.regionChoice='';state.customOrigin=null;state.customLabel='';defaultStart();state.data=[];state.file='';state.gpsEpoch++;state.gpsRequest=null;state.gps=null;state.gpsStatus='idle';state.gpsAttempt=0;state.gpsErrorCode=0;state.scope=null;state.radius='all';state.must.clear();state.chosen.clear();state.favorites.clear();state.favEpoch++;state.favCatalog.clear();state.favStatus='idle';state.favLocation='all';state.visited.clear();clearBaseCamp();state.history=[];state.historyId=null;state.safariName='';write('safariHistory',[]);places.length=0;write('places-v1',[]);write('finish-v1','');trip=freshTrip();rememberTrip();try{Object.keys(localStorage).filter(k=>k.startsWith('jingle-v01-visited-')||k==='jingle-v01-favorites').forEach(k=>localStorage.removeItem(k))}catch{}go('explore')}break;
 case 'detail':if(r)details(r);break;
 case 'favorite':if(state.favorites.has(k))state.favorites.delete(k);else state.favorites.add(k);saveLocal();render();if(dialog.open&&r)details(r);break;
 case 'must':if(state.must.has(k)){state.must.delete(k);if(state.stopMode==='must')state.chosen.delete(k);}else{const first=!state.must.size;state.must.add(k);state.chosen.add(k);if(state.tab==='plan'&&first&&!state.modeExplicit)state.stopMode='must';}resetPlan();render();if(dialog.open&&r)details(r);break;
 case 'togglevisited':if(state.visited.has(k))state.visited.delete(k);else state.visited.add(k);saveLocal();resetPlan();render();if(r)details(r);break;
 case 'plan':if(state.tab==='review'){go('plan')}else openPlanner(state.tab);break;
 case 'custom-location':customLocationDialog();break;
  case 'reset':Object.assign(state,{budget:90,dwell:3,unknown:false,excludeVisited:state.scopeKind!=='favorites',freeOnly:false,startMode:'gps',start:'',endMode:'return',end:'',notice:''});defaultStart();if(state.scopeKind==='favorites')state.startMode=state.favPlanChoice?'exploration':state.favLocation==='base'?'base':'gps';if(planChoice())state.excludeVisited=false;state.stopMode=state.must.size?'must':'additional';state.modeExplicit=false;state.planFilter='all';state.planSort='nearest';selectDate(today());selectNearby();resetPlan();render();void refreshPlanningCatalog({explicit:true});if(state.startMode==='gps')void refreshPlannerLocation(true);break;
 case 'retry-planner-catalog':void refreshPlanningCatalog({retry:true});break;
 case 'selectall':selectNearby();resetPlan();render();break;
 case 'clear':state.autoCandidates=false;state.chosen=new Set(state.must);resetPlan();render();break;
 case 'gps':await refreshPlannerLocation(true);break;
 case 'map':await showMap();break;case 'locate':if(state.catalogMode==='auto'&&state.regionChoice)await switchExploration('');else if(state.catalogMode==='auto')await loadNearby({locate:true,camera:'gps'});else await refreshLocation();break;
 case 'generate':await generate(false);break;
 case 'manual':await generate(true);break;
 case 'up':case 'down':case 'remove':{const p=state.plan;if(!p)break;if(a==='remove'){if(p.order.length<=1||state.must.has(keyOf(p.rows[p.order[i]])))return;p.order.splice(i,1)}else{const j=i+(a==='up'?-1:1);if(j>=0&&j<p.order.length)[p.order[i],p.order[j]]=[p.order[j],p.order[i]];}if(p.points){p.omissionsAccepted=false;p.road=null;p.roadError='';setBusy(true);await updateRoad(p);setBusy(false);}else render();break;}
 case 'retry-road':if(state.plan?.points){state.plan.road=null;state.plan.roadError='';setBusy(true);await updateRoad(state.plan);setBusy(false);}break;
 case 'history':state.historyFilter=state.tab==='complete'?'history':'saved';go('history');break;
 case 'history-filter':state.historyFilter=k;render();break;
 case 'new-plan':if(!trip.rows.length||confirm('Clear this draft and start a new Safari?')){trip=freshTrip();rememberTrip();go('explore');}break;
 case 'history-detail':{const h=state.history.find(x=>x.id===k);if(h)detailHistory(h);break;}
 case 'start-saved':case 'edit-safari':case 'view-safari':await reopen(state.history.find(x=>x.id===k),a==='edit-safari');break;
 case 'favorite-safari':{const h=state.history.find(x=>x.id===k);if(h){h.favorite=!h.favorite;write('safariHistory',state.history);render();if(dialog.open)detailHistory(h);}break;}
 case 'rename-safari':{const h=state.history.find(x=>x.id===k&&x.kind==='saved');if(h)modal('<h2 class="dialogtitle">Rename Safari</h2><label for="rename-safari">Safari name</label><input id="rename-safari" maxlength="100" value="'+esc(safariName(h))+'">'+btn('Save Name','save-rename','primary full',recordExtra(h)));break;}
 case 'save-rename':{const h=state.history.find(x=>x.id===k&&x.kind==='saved');if(h){h.name=$('rename-safari').value.trim().slice(0,100);h.updatedAt=new Date().toISOString();h.savedTimeZone=deviceZone();write('safariHistory',state.history);render();detailHistory(h);}break;}
 case 'duplicate-safari':{const h=state.history.find(x=>x.id===k);if(h){const copy=duplicateSafari(h,crypto.randomUUID());state.history=upsertSafari(state.history,copy);write('safariHistory',state.history);close();state.historyFilter='saved';go('history');detailHistory(copy);}break;}
 case 'repeat-history':await reopen(state.history.find(x=>x.id===k));break;
 case 'delete-history':{const h=state.history.find(x=>x.id===k);if(!h)break;const back=dialog.open,saved=h.kind==='saved';modal('<h2 class="dialogtitle">Delete Safari?</h2><p>Delete <b>'+esc(safariName(h))+'</b> from your '+(saved?'saved Safaris':'Safari history')+'? This cannot be undone.</p>'+tripHistoryText(h)+'<p>'+(saved?'Your Safari history':'Your saved Safaris')+', favorite displays and display visit records will not be deleted.'+(h.favorite?' This Safari will also be removed from Favorite Safaris.':'')+'</p><div class="safari-actions delete-safari-actions">'+btn('Cancel','cancel-delete-safari','outline',recordExtra(h)+(back?' data-back="1"':'')+' autofocus')+btn('Delete Safari','confirm-delete-safari','primary delete-confirm',recordExtra(h))+'</div>');body.querySelector('[data-act="cancel-delete-safari"]')?.focus();break;}
 case 'cancel-delete-safari':{const h=state.history.find(x=>x.id===k);if(b.dataset.back&&h)detailHistory(h);else close();break;}
 case 'confirm-delete-safari':if(dialog.open&&state.history.some(x=>x.id===k))removeSafari(k);break;
 case 'retry-favorites':void refreshFavorites();break;
 case 'favorite-gps':state.gpsStatus='locating';render();try{await gps(true);}catch{}if(state.tab==='favorites')render();break;
 case 'save-safari':if(state.tab==='review'&&state.plan){recordSafari('saved');state.historyFilter='saved';notify(state.storageError?'Safari saved for this session; device storage is unavailable.':'Safari saved on this device.');}break;
 case 'start':beginSafari();go('active');break;
 case 'start-integrated':if(state.tab==='review'&&useIntegrated(state.plan)){beginSafari();startIntegratedNavigation();go('active');}break;
 case 'nav-retry':retryIntegrated();break;
 case 'nav-resume':resumeIntegrated();break;
 case 'nav-recenter':updateNavigationMap(navSnapshot,{recenter:true});break;
 case 'nav-test':navVoice.speak('Jingle Safari voice test. You should hear navigation directions here.',{kind:'test'});break;
 case 'nav-repeat':repeatDirection();break;
 case 'nav-audio':modal('<h2 class="dialogtitle">Before departure</h2>'+voicePanel());navVoice.speak('Jingle Safari voice test. You should hear navigation directions here.',{kind:'test'});break;
 case 'nav-mute':navVoice.setMuted(!navVoice.muted);write('navigationMuted',navVoice.muted);paintNavigation();break;
 case 'switch-guidance':
  if(!integrated||state.tab!=='active')break;
  close();stopIntegratedNavigation();guidePlayer.stop();unmountNavigationMap();
  state.nav=following()?'integrated':'follow';checkpoint();
  startIntegratedNavigation();render();break;
 case 'nav-options':navigationOptions();break;
 case 'follow-end':if(following()&&confirm('End this Safari now? Remaining displays will stay unvisited.')){close();finishSafari(true);}break;
 case 'nav-pause':pauseIntegrated();if(dialog.open)close();render();break;
 case 'nav-awake':navKeepAwake=!navKeepAwake;if(navKeepAwake)void acquireWake();else releaseWake();navigationOptions();break;
 case 'visit':{if(state.tab!=='active'||!state.plan)break;if(integrated&&!following()&&navSnapshot.status!=='arrived'&&!confirm('Confirm you have visited this display before continuing.'))break;guidePlayer.stop();const row=state.plan.rows[state.plan.order[state.index]];if(row){if(!state.plan.preview){state.visited.add(keyOf(row));saveLocal();}state.outcomes[state.index]='visited';state.done++;state.index++;checkpoint();if(state.index===state.plan.order.length&&!state.plan.recorded){recordSafari('completed');state.plan.recorded=true;write('draft-v1',null);}if(integrated)advanceIntegrated(false);render()}break;}
 case 'skip':if(state.tab==='active'&&state.index<state.plan.order.length){guidePlayer.stop();state.outcomes[state.index]='skipped';state.skipped++;state.index++;checkpoint();if(state.index===state.plan.order.length&&!state.plan.recorded){recordSafari('completed');state.plan.recorded=true;write('draft-v1',null);}if(integrated)advanceIntegrated(true);render();}break;
 case 'finish':finishSafari(false);break;
 case 'end':if(confirm('End this Safari now? Remaining displays will stay unvisited.'))finishSafari(true);break;
 case 'speak':if(state.guide&&(!integrated||navSnapshot.status==='arrived'))guidePlayer.play(state.index,state.guideVolume/100);break;
 case 'test-guide':if(state.guide)guidePlayer.play(0,state.guideVolume/100);else if($('guide-test-status'))$('guide-test-status').textContent='Enable Safari Guide audio first.';break;
 case 'stop-joke':guidePlayer.stop();break;
 case 'mute':setGuideEnabled(!state.guide);break;
 }
});

document.addEventListener('input',e=>{const t=e.target;if(t.id==='safari-name'){state.safariName=t.value;return}if(t.id==='address-query'){queueAddress(t.value);return}if(t.id==='guide-volume'){state.guideVolume=Number(t.value);write('guideVolume',state.guideVolume);return}if(t.id==='time'){state.budget=Number(t.value);$('timeout').textContent=clock(state.budget);resetPlan()}if(t.id==='startaddr'){state.start=t.value;resetPlan()}if(t.id==='endaddr'){state.end=t.value;resetPlan()}if(t.id==='search'){if(state.tab==='favorites')state.favQuery=t.value;else state.query=t.value;const pos=t.selectionStart;render();const next=$('search');if(next){next.focus({preventScroll:true});next.setSelectionRange(pos,pos);}}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='obs-night')return showFields(t.value);if(t.id==='trip-date'){trip.date=t.value||tripDay();selectDate(trip.date);rememberTrip();render();return;}if(t.id==='nav-device-voice'||t.id==='nav-rate'){
 if(t.id==='nav-rate')speechPrefs.rate=Number(t.value);else speechPrefs.key=t.value;
 if(navVoice.kind==='test')navVoice.cancel();
 speechNotice(write('navigationSpeech',speechPrefs)?'Updated. Test while parked.':'Storage unavailable. Changes may only last this session.');
 return;
}if(t.id==='omission-ack'){if(state.plan)state.plan.omissionsAccepted=t.checked;render();return}if(t.id==='maps-consent'){state.consent=t.checked;if(!state.consent){trip.route=null;trip.view='mini';state.startResult=null;state.endResult=null;searchRev++;}write('mapsConsent',state.consent);resetPlan();render();if(state.consent&&state.tab==='explore')maybeLocate();return}if(t.id==='fallback-region'){if(t.value==='base'&&!state.baseResult){t.value=state.regionChoice;addressDialog('near-camp');return}if(t.value==='custom'){t.value=state.regionChoice;customLocationDialog();}else void switchExploration(t.value);return}if(t.id==='radius'){state.radius=t.value;if(state.catalogMode==='auto'&&exploreOrigin()&&state.catalogStatus!=='loading'){void loadNearby();}else render();return}if(t.id==='favorite-location'){state.favLocation=t.value;render();if(t.value==='gps'&&!currentGPS()){void (async()=>{state.gpsStatus='locating';render();try{await gps(true);}catch{}if(state.tab==='favorites')render();})();}return;}if(t.id==='listfilter'){if(state.tab==='favorites')state.favFilter=t.value;else state.filter=t.value;render();return}if(t.id==='nav'){state.nav=t.value;write('nav',state.nav);render();return}if(t.id==='guide-setting'){setGuideEnabled(t.checked);return}if(t.id==='reduce-setting'){state.reduce=t.checked;write('reduce',state.reduce);updateHeaderMotion();return}if(t.name==='stop-mode'){state.stopMode=t.value==='must'?'must':'additional';state.modeExplicit=true;if(state.stopMode==='additional')selectNearby();resetPlan();render();return}if(t.id==='plan-filter'){if(!displayFilters.some(([key])=>key===t.value))return;state.planFilter=t.value;if(state.autoCandidates&&state.stopMode==='additional')selectNearby();else state.chosen=prunePlanningSelection(candidates(),state.chosen,state.must);resetPlan();render();return}if(t.id==='plan-sort'){state.planSort=t.value;render();return}if(t.dataset.candidate){if(state.must.has(t.dataset.candidate)||state.stopMode==='must'){render();return}state.autoCandidates=false;if(t.checked)state.chosen.add(t.dataset.candidate);else state.chosen.delete(t.dataset.candidate);resetPlan();render();return}switch(t.id){case 'date':selectDate(t.value);break;case 'dwell':state.dwell=Number(t.value);break;case 'unknown':state.unknown=t.checked;break;case 'exclude':state.excludeVisited=t.checked;break;case 'freeonly':state.freeOnly=t.checked;break;case 'startmode':case 'endmode':{const which=t.id==='startmode'?'start':'end';state[which+'Mode']=t.value;if(which==='start')reselectAutomatic();resetPlan();render();if(which==='start'){void refreshPlanningCatalog({explicit:true});if(t.value==='gps')void refreshPlannerLocation(true);}if(['base','custom'].includes(t.value)&&!endpointResult(which))addressDialog(t.value==='base'?'base':which);return;}default:return}reselectAutomatic();resetPlan();render()});
document.addEventListener('focusout',()=>{if(state.plannerGPSDirty)setTimeout(refreshPlannerUI,0);});
setInterval(()=>{if(plannerNeedsGPS())void refreshPlannerLocation();if(!state.busy&&trip.view!=='route'&&state.tab==='explore'&&!state.regionChoice&&state.data.length&&!document.hidden&&state.gpsStatus==='ready'&&!freshGPS()&&!dialog.open&&document.activeElement?.id!=='search'&&state.catalogStatus!=='loading'){void refreshLocation(false);}},5000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.tab==='plan')void refreshPlannerLocation();if(trip.view!=='route'&&!document.hidden&&state.tab==='explore'&&state.catalogMode==='auto'&&!dialog.open&&!state.busy&&state.catalogStatus!=='loading'&&!freshGPS()&&!state.regionChoice)void loadNearby({locate:true});});
// v0.2 map planner. Only keys and permanent places survive reload.
const places=read('places-v1',[]).filter(x=>readBaseCamp(x)&&typeof x.id==='string');
const freshTrip=()=>({date:'',rows:[],regions:new Set(),from:state.regionChoice==='base'&&state.baseResult?'base':'gps',to:state.regionChoice==='base'&&state.baseResult?'return':read('finish-v1','')||(state.baseResult?'base':'last'),locked:false,view:'mini',focus:null,route:null,id:null,name:'',error:'',quick:false});
let trip=freshTrip();
const selectedIndex=k=>trip.rows.findIndex(r=>keyOf(r)===k);
const placeFor=id=>id==='base'?(state.baseResult&&{...state.baseResult,address:state.baseAddress,name:'Base Camp'}):places.find(p=>p.id===id);
const placeLabel=id=>({gps:'Current location',last:'Last display',return:'Return to start',missing:'Choose destination'}[id]||placeFor(id)?.name||'Choose a saved place');
const action=(title,a,k='',cls='outline',extra='')=>btn(title,'trip-'+a,cls,'data-key="'+esc(String(k))+'" '+extra);
function rememberTrip(){
 write('draft-v1',trip.rows.length&&trip.regions.size?{keys:trip.rows.map(keyOf),regions:[...trip.regions],date:trip.date,from:trip.from,camp:trip.camp||campStamp(trip),to:trip.to,locked:trip.locked,name:trip.name,id:trip.id}:null);
}
async function restoreTrip(){
 const d=read('draft-v1',null),original=trip;
 if(!d?.keys?.length||!state.regions.length||trip.rows.length||state.tab!=='explore')return;
 try{
  const {ordered}=await resolveSavedRows({regions:d.regions,stops:d.keys.map(key=>({key,name:'draft display'}))});
  if(trip!==original||trip.rows.length||state.tab!=='explore')return;
  Object.assign(trip,{rows:ordered,regions:new Set(d.regions),date:d.date||'',from:d.from||'gps',camp:d.camp,to:d.to,locked:!!d.locked,name:d.name,id:d.id});render();
 }catch{if(trip===original)notify('Draft unavailable. Check your connection and saved Safaris.');}
}
function toggleStop(r){
 if(!r||!coordinatesOf(r))return;
 const i=selectedIndex(keyOf(r));
 if(i>=0)trip.rows.splice(i,1);
 else{
  if(trip.rows.length>=23)return notify('A Safari supports up to 23 displays. Save this one and start another.');
  trip.rows.push(r);
  if(state.catalogMode==='auto'){
   const ids=state.tab==='favorites'?[...state.favCatalog].filter(([,rows])=>rows.some(x=>keyOf(x)===keyOf(r))).map(([id])=>id):state.catalogKey.split('|');
   ids.filter(Boolean).forEach(id=>trip.regions.add(id));
  }
 }
 trip.route=null;trip.error='';state.notice='';trip.focus=null;
 if(!trip.rows.length){const {view,quick}=trip;trip=freshTrip();if(view==='list'||quick)Object.assign(trip,{view,quick});}
 else if(!trip.quick&&trip.view!=='list'&&trip.view!=='stops')trip.view='mini';
 rememberTrip();render();
}
function pickPin(r){
 if(state.busy)return;
 if(trip.quick)return toggleStop(r);
 trip.focus=r;trip.view='card';render();
}
function tripPin(r){
 const i=selectedIndex(keyOf(r));
 return action(i<0?'+':'✓','toggle',keyOf(r),'iconbtn '+(i<0?'':'must-selected'),'aria-pressed="'+(i>=0)+'" aria-label="'+(i<0?'Add to Safari ':'Remove from Safari ')+esc(labelOf(r))+'"');
}
function picker(side){
 const isEnd=side==='to';
 const option=id=>action(esc(placeLabel(id))+(placeFor(id)?'<small>'+esc(placeFor(id).address)+'</small>':''),'choose',id,'outline full','data-side="'+side+'"');
 modal('<h2 class="dialogtitle">'+(isEnd?'Finish at':'Start from')+'</h2><div class="stack">'+(isEnd?option('last')+option('return'):option('gps'))+(state.baseResult?option('base'):'')+
 places.map(p=>'<div class="row">'+option(p.id)+action('×','delete-place',p.id,'iconbtn','aria-label="Remove saved place" data-side="'+side+'"')+'</div>').join('')+
 action('+ Save a place','address',side,'secondary full')+'<small>Saved Places use confirmed street addresses and are stored on this device. '+(isEnd?'Your selection becomes the default for new Safaris.':'Departure defaults to GPS next time.')+'</small></div>');
}
async function addPlace(ctx,item){
 const rev=++searchRev,status=$('address-status');
 status.textContent='Saving place…';$('address-results').innerHTML='';
 try{
  const result=await permanentAddress(item.label,state.token);
  if(rev!==searchRev||!dialog.open)return;
  const name=prompt('Name this place (Home, Hotel, etc.)',result.label.split(',')[0])?.trim();
  if(!name){status.textContent='Place not saved. Search again.';return;}
  const p={version:1,source:'mapbox-permanent',address:result.label,coords:result.coords,name:name.slice(0,60),id:crypto.randomUUID()};
  if(!readBaseCamp(p))throw Error();
  places.push(p);write('places-v1',places);await choosePlace(ctx.which.slice(6),p.id);
 }catch{if(rev===searchRev)status.textContent='Could not verify this place. Try the full street address.';}
}
async function choosePlace(side,id){
 close();trip[side]=id;if(side==='to')write('finish-v1',id);
 trip.route=null;rememberTrip();await showTrip();
}
function savedFinish(h){
 const p=h.preferences;
 if(p.tripEnd)return p.tripEnd;
 if(p.endMode==='custom'||p.endMode==='return'&&p.startMode==='custom')return 'missing';
 if(p.endMode==='base'||p.endMode==='return'&&p.startMode==='base')return 'base';
 return p.endMode==='last'?'last':'return';
}
async function reopen(h,edit=false){
 if(!h)return;
 if(trip.rows.length&&trip.id!==h.id&&!confirm('Replace the current draft with this Safari? Your saved Safaris stay unchanged.'))return;
 close();setBusy(true);
 try{
  const {ordered,loaded,missing}=await resolveSavedRows(h,edit);
  if(missing.length&&(!ordered.length||!confirm('Unavailable: '+missing.map(x=>x.name).join(', ')+'. Continue with remaining displays?')))throw Error('Saved displays unavailable. Original Safari preserved.');
  useSavedCatalog(loaded);
  trip={...freshTrip(),from:savedStart(h),camp:h.preferences.camp,date:h.kind==='saved'?h.date:'',rows:ordered,regions:new Set(h.regions),id:h.kind==='saved'?h.id:null,name:safariName(h),to:savedFinish(h),locked:!!h.preferences.locked};
  state.catalogNotice='';state.tab='explore';state.regionChoice=h.regions[0]||'';state.query='';state.filter='all';state.radius='all';state.notice='';state.busy=false;
  if(trip.to==='missing')trip.hint=h.preferences.endQuery||h.preferences.startQuery;
  rememberTrip();await showTrip();
 }catch(e){state.busy=false;notify(e.message);}
}
function materialize(){
 const p=trip.route;
 state.plan=p;state.historyId=trip.id;state.safariName=trip.name;selectDate(trip.date||tripDay());
 Object.assign(state,{startMode:trip.from==='gps'?'gps':trip.from==='base'?'base':'custom',endMode:['base','return','last'].includes(trip.to)?trip.to:'custom',start:'',end:'',budget:null,dwell:3,unknown:true,freeOnly:false});
}
async function showTrip(){
 if(!trip.rows.length||state.busy)return;
 trip.view='route';trip.expanded=false;trip.quick=false;trip.error='';trip.route=null;
 state.tab='explore';state.notice='';selectDate(trip.date||tripDay());setBusy(true);
 try{
  if(!linked())throw Error('Enable maps in Settings to calculate a route.');
  const to=placeFor(trip.to),from=placeFor(trip.from);
  if(!to&&!['last','return'].includes(trip.to))throw Error('Choose your destination again.'+(trip.hint?' Previous search: '+trip.hint:''));
  if(trip.from!=='gps'&&!from)throw Error('Choose your starting location again.');
  if(trip.camp&&campStamp(trip)&&trip.camp!==campStamp(trip)&&!confirm('Base Camp has changed. Use '+state.baseAddress+' for this Safari?'))throw Error('Change the affected endpoint or restore the original Base Camp.');
  trip.camp=campStamp(trip);
  const start=trip.from==='gps'?await gps(true):from?.coords;
  if(!start)throw Error('Choose a starting point.');
  const points=[start,...trip.rows.map(coordinatesOf)];
  const end=trip.to==='last'?null:trip.to==='return'?0:points.push(to.coords)-1;
  let order=trip.rows.map((_,i)=>i+1);
  if(!trip.locked&&order.length>1){
   const {durations}=await roadMatrix(points,state.token);
   const best=optimize({matrix:durations,start:0,end,candidates:order,must:order.length<=10?order:[],budget:Number.MAX_SAFE_INTEGER,dwell:0});
   if(best.error||best.order?.length!==order.length)throw Error('Could not connect every display. Check stops or retry.');
   order=best.order;
  }
  const rows=order.map(i=>trip.rows[i-1]);
  const p={points,order,rows:[null,...trip.rows],regions:[...trip.regions],end,dwell:3,preview:false,omitted:[],startBase:trip.from==='base',endBase:trip.to==='base',startLabel:placeLabel(trip.from),endLabel:placeLabel(trip.to),startNav:coordinateText(start),endNav:end===null?'':coordinateText(points[end]),from:trip.from,to:trip.to,locked:trip.locked};
  await updateRoad(p);if(!p.road)throw Error(p.roadError||'Road route unavailable.');
  trip.route=p;trip.rows=rows;rememberTrip();
 }catch(e){trip.error=e.message||'Route unavailable. Check your connection.';}
 finally{setBusy(false);window.scrollTo(0,0);}
}
function tripSummary(){
 const p=trip.route,n=trip.rows.length;
 return '<b>'+n+' display'+(n===1?'':'s')+'</b>'+(p?'<small>'+Math.ceil(p.road.duration/60)+' min driving · ~'+Math.ceil(p.road.duration/60+3*n)+' min with stops</small>':'');
}
function routePanel(){
 const p=trip.route;
 const endpoint=(side,label)=>action('<span>'+label+'</span><b>'+esc(placeLabel(trip[side]))+'</b><span>Change</span>','endpoint',side,'endpoint full');
 const warnings=trip.rows.filter(r=>availability(r,state.date)!=='scheduled');
 const segments=p?handoffSegments(p):[];
 return '<div class="row">'+action('‹ Map','mini')+'<strong>'+esc(trip.name||'My Safari')+'</strong>'+action('Stops','stops')+'</div>'+
 '<label class="trip-date-field">Safari date<input type="date" id="trip-date" value="'+esc(state.date)+'"></label>'+endpoint('from','From')+endpoint('to','To')+campLine(trip)+
 '<div class="row"><div>'+tripSummary()+'</div>'+action(trip.locked?'Locked':'Optimized','stops')+'</div>'+
 (state.busy?'<p role="status">Calculating route…</p>':trip.error?info(trip.error,'warning')+action('Retry','route'):'')+
 (p?'<div class="row">'+action(trip.id?'Update':'Save','save','', 'secondary')+(useIntegrated(p)?action('Start My Safari','start','','primary full'):segments.length?handoffLink(segments[0],'Start My Safari',true):'')+'</div>':'')+
 (warnings.length?'<details open><summary>'+warnings.length+' schedule alerts</summary>'+warnings.map(r=>'<p>'+esc(labelOf(r))+' · '+esc(labelStatus(r))+(r.end_date?' · Ends '+esc(r.end_date):'')+'</p>').join('')+'</details>':'')+
 (p?approachNotice(p):'')+
 '<label for="nav">Navigation</label><select id="nav">'+[['integrated','Jingle Safari Navigation (Beta)'],['follow','Follow Along'],['apple','Apple Maps'],['google','Google Maps']].map(([v,l])=>'<option value="'+v+'" '+(v===state.nav?'selected':'')+'>'+l+'</option>').join('')+'</select>'+(state.nav==='integrated'?btn('Test Navigation Voice','nav-audio','outline full'):following()?'<small>'+followHelp+'</small>':'')+'<small>Includes the final destination and estimates 3 min per display. Use controls while parked or as a passenger.</small>';
}

function atlas(fav=false){
 const list=visibleRows(fav),n=trip.rows.length,v=trip.view,r=trip.focus;
 const controls='<input id="search" aria-label="Find a display" placeholder="Find a display" value="'+esc(fav?state.favQuery:state.query)+'"><div class="row"><select aria-label="Filter" id="listfilter">'+displayFilters.filter(([id])=>id!=='must'&&(!fav||id!=='favorite')).map(([id,l])=>'<option value="'+id+'" '+(id===(fav?state.favFilter:state.filter)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select>'+(!fav?'<select aria-label="Within" id="radius">'+['all',5,10,25,50,100,1000].map(x=>'<option value="'+x+'" '+(String(x)===state.radius?'selected':'')+'>'+(x==='all'?'All areas':x+' mi')+'</option>').join('')+'</select>':'')+'</div>';
 const rows='<div id="displaylist">'+(list.length?list.map(displayRow).join(''):'<p>No matching displays. Try another area or filter.</p>')+'</div>';
 const bar='<div class="row tripbar">'+(n?action(tripSummary(),'stops') :(!list.length&&state.catalogStatus==='ready'?'<small>No matches. Try another radius or filter.</small>':'<b>'+list.length+' displays</b>'))+(n?action('Show Route ↑','route','','primary'):v==='list'?'':action('List','list'))+'</div>';
 if(fav)return '<h2>Favorite Displays</h2>'+favoriteLocationPanel()+controls+rows+dock(n?bar:btn('Explore','explore','primary full'));
 const area=state.catalogMode==='auto'?chooseRegionPanel():btn('My location','locate');
 const map=linked()?'<div class="map"><div id="interactive-map" class="interactive-map" aria-label="Interactive display map"></div><p id="maperror" hidden>Map unavailable. Use List.</p></div>':mapPanel();
 const top='<div class="row maptools">'+area+(state.catalogMode==='auto'?btn('<svg aria-hidden="true" width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg>','locate','outline iconbtn','aria-label="My Location" title="My Location" '+(state.catalogStatus==='loading'?'disabled':'')):'')+action(trip.quick?'Done':'Quick Select','quick','','secondary')+'</div>';
 let content='';
 if(v==='route')content=routePanel();
 else if(v==='stops'){
  content='<div class="row"><h3>My stops</h3>'+action('Add more','mini')+action('Clear','clear')+'</div>'+
  '<div class="row"><b>'+(trip.locked?'Order locked':'Optimize on routing')+'</b>'+action(trip.locked?'Optimize':'Lock order','lock')+'</div>'+
  trip.rows.map((x,i)=>'<div class="row stopline"><div><b>'+(i+1)+'. '+esc(labelOf(x))+'</b><small>'+esc(addressOf(x))+'</small></div><div class="actions">'+action('↑','up',i,'iconbtn','aria-label="Move up" '+(!i?'disabled':''))+action('↓','down',i,'iconbtn','aria-label="Move down" '+(i===n-1?'disabled':''))+action('×','toggle',keyOf(x),'iconbtn','aria-label="Remove stop"')+'</div></div>').join('')+bar;
 }else if(v==='card'&&r){
  const k=keyOf(r);
  content='<div class="row"><h3>'+esc(labelOf(r))+'</h3>'+btn(isFavorite(r)?'♥':'♡','favorite','iconbtn','data-key="'+k+'" aria-label="Favorite"')+action('×','mini','','iconbtn','aria-label="Close card"')+'</div><small>'+esc(addressOf(r))+' · '+esc(labelStatus(r))+'</small>'+fmCard(r)+'<div class="row">'+btn('Details','detail','outline','data-key="'+k+'"')+action(selectedIndex(k)<0?'+ Add to Safari':'Remove from Safari','toggle',k,'primary full')+'</div>'+bar;
 }else if(v==='list')content='<div class="row"><h3>'+(trip.quick?'Quick Select':'Displays')+'</h3>'+action('Map','mini')+'</div>'+controls+rows+bar;
 else content=(trip.quick?'<small>Tap bulbs to add or remove stops.</small>':'')+'<div class="row">'+(n?action('List','list'):'')+bar+'</div>';
 return '<section class="atlas '+v+(trip.expanded?' expanded':'')+'">'+(v==='route'?'':top+(state.regionChoice==='base'&&state.baseAddress?'<small class="camp-area">'+esc(state.baseAddress.split(',').slice(1,3).join(',').trim()||state.baseAddress)+'</small>':'')+(linked()?mapLegend():''))+map+'<div class="sheet">'+action('<span></span>','handle','','handle','aria-label="Expand or collapse panel"')+
 (state.catalogNotice?info(state.catalogNotice,'warning'):'')+(state.catalogStatus==='loading'?'<small>Loading displays…</small>':'')+content+'</div></section>';
}
async function tripAction(a,k,b,r){
 switch(a){
 case 'toggle':if(dialog.open)close();toggleStop(r||trip.rows.find(x=>keyOf(x)===k));return;
 case 'quick':trip.expanded=false;trip.quick=!trip.quick;trip.view=trip.quick?'list':'mini';break;
 case 'handle':if(trip.view==='list'&&!trip.expanded)trip.expanded=true;else{trip.expanded=false;trip.view=trip.view==='mini'?(trip.rows.length?'stops':'list'):'mini';}break;
 case 'list':case 'mini':case 'stops':trip.expanded=false;trip.view=a;break;
 case 'clear':if(!confirm('Clear the current draft? Saved Safaris will be kept.'))return;trip=freshTrip();break;
 case 'lock':trip.locked=!trip.locked;trip.route=null;break;
 case 'up':case 'down':{
  const i=Number(k),j=i+(a==='up'?-1:1);
  if(!trip.rows[j])return;
  [trip.rows[i],trip.rows[j]]=[trip.rows[j],trip.rows[i]];trip.locked=true;trip.route=null;break;
 }
 case 'route':return showTrip();
 case 'endpoint':return picker(k);
 case 'address':return addressDialog('place-'+k);
 case 'choose':return choosePlace(b.dataset.side,k);
 case 'delete-place':{
  if(!confirm('Remove this saved place? Safaris using it will need a replacement.'))return;
  const i=places.findIndex(x=>x.id===k);if(i>=0)places.splice(i,1);
  if(read('finish-v1','')===k)write('finish-v1','');
  if([trip.from,trip.to].includes(k))trip.route=null;
  write('places-v1',places);render();return picker(b.dataset.side);
 }
 case 'save':return modal('<h2 class="dialogtitle">Save Safari</h2><label for="trip-name">Safari name</label><input id="trip-name" maxlength="100" value="'+esc(trip.name)+'">'+action(trip.id?'Update Saved Safari':'Save Safari','confirm-save','','primary full')+(trip.id?action('Save as new','save-copy','','outline full'):''));
 case 'confirm-save':case 'save-copy':
  if(!trip.route)return;
  trip.name=$('trip-name').value.trim();if(a==='save-copy')trip.id=null;
  close();materialize();recordSafari('saved');trip.name=state.safariName;trip.id=state.historyId;rememberTrip();
  return notify(state.storageError?'Storage unavailable. Keep the app open.':'Safari saved on this device.');
 case 'start':{
  if(!trip.route||!linked()||!allowDeparture())return;
  // Invoke speech synchronously from the tap, before awaiting the iPhone GPS refresh.
  navSpeechError=false;
  if(!following())navVoice.speak('Preparing Safari navigation.',{kind:'startup'});
  if(!following()&&trip.from==='gps'){
   state.busy=true;render();
   let pos;
   try{pos=await gps(true);}catch(e){navVoice.cancel();trip.error=e.message;trip.route=null;return;}finally{setBusy(false);}
   if(distanceMiles(pos,trip.route.points[0])>0.15){navVoice.cancel();await showTrip();return notify('Your location changed. Check the updated route and tap Start again.');}
  }
  materialize();state.tab='review';beginSafari();startIntegratedNavigation();go('active');return;
 }
 }
 rememberTrip();render();
}
function allowDeparture(){
 if(pendingRun()&&!confirm('Starting a new Safari will discard the previous recovery checkpoint. Continue?'))return false;
 const day=tripDay();if(trip.date&&trip.date!==day&&!confirm('Planned for '+trip.date+'. Start today ('+day+') instead?'))return false;
 const closed=trip.rows.filter(r=>availability(r,day)==='closed');
 return !closed.length||confirm('Outside listed dates: '+closed.map(labelOf).join(', ')+'. Continue with these stops?');
}
function campStamp(p){return (p.from==='base'||p.to==='base')&&state.baseResult?(read('baseCamp',null)?.campId||'original'):''}
function campLine(p){return campStamp(p)?'<small class="trip-camp">Base Camp · '+esc(state.baseAddress)+'</small>':''}
function savedStart(h){const p=h.preferences;return p.tripFrom||(p.tripEnd&&p.startMode==='base'?'base':'gps')}
function tripInfo(h){return '<small>Planned for '+esc(h.date)+' · Start · '+esc(placeLabel(savedStart(h)))+'</small>'+(h.preferences.camp?'<small class="trip-camp">'+esc(h.preferences.camp===campStamp({from:'base'})?state.baseAddress:'Base Camp changed')+'</small>':'')}
function tripDay(){
 const central=[...trip.regions].some(id=>/nashville/i.test(id))||trip.rows.some(r=>/^NAS-/.test(r.display_id));
 if(!central)return today();
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const v=k=>parts.find(t=>t.type===k).value;return [v('year'),v('month'),v('day')].join('-')
}
// Only keep the itinerary, fixed destination and progress while a trip is active.
function checkpoint(){
 const p=state.plan;
 if(!p||p.preview)return;
 if(state.index>=p.order.length){write('resume-v1',null);return}
 const rows=p.order.map(i=>p.rows[i]);
 const itinerary={rows,regions:p.regions||[],from:p.from,to:p.to,locked:p.locked,endLabel:p.endLabel,
  destination:p.end==null?null:p.points[p.end],dwell:p.dwell,road:p.road?{distance:p.road.distance,duration:p.road.duration,legs:(p.road.legs||[]).map(({duration})=>({duration}))}:null};
 write('resume-v1',{itinerary,name:state.safariName,id:state.historyId,date:state.date,nav:state.nav,started:state.tripStartedAt,zone:state.tripStartZone,outcomes:state.outcomes})
}
function pendingRun(){
 const x=read('resume-v1',null),rows=x?.itinerary?.rows;
 return Array.isArray(rows)&&rows.length<=23&&rows.every(r=>r&&coordinatesOf(r))&&Array.isArray(x.outcomes)&&x.outcomes.length<rows.length&&x.outcomes.every(o=>['visited','skipped'].includes(o))&&typeof x.date==='string'?x:null
}
function offerRecovery(){
 const x=pendingRun();if(!x||dialog.open||state.tab==='active')return;
 modal('<h2 class="dialogtitle">Resume Safari?</h2><p>'+esc(x.name||'My Safari')+' · '+esc(x.date)+'</p><p>'+x.outcomes.filter(o=>o==='visited').length+' visited · '+x.outcomes.filter(o=>o==='skipped').length+' skipped · '+(x.itinerary.rows.length-x.outcomes.length)+' remaining</p><p>Next stop · '+esc(labelOf(x.itinerary.rows[x.outcomes.length]))+'</p><div class="stack">'+btn('Resume My Safari','resume-run','primary full')+btn('End Safari','end-run','outline danger full')+'</div>')
}
function recoverRun(endNow){
 const x=pendingRun();if(!x)return;
 if(endNow&&!confirm('End the previous Safari and keep its progress in History?'))return;
 const t=x.itinerary,points=[null,...t.rows.map(coordinatesOf)],end=t.destination?points.push(t.destination)-1:null;
 const plan={...t,points,rows:[null,...t.rows],order:t.rows.map((_,i)=>i+1),end,endNav:t.destination?coordinateText(t.destination):'',startNav:'',recovered:true,preview:false,omitted:[]};
 close();selectDate(x.date);
 Object.assign(state,{plan,historyId:x.id,safariName:x.name,tab:'active',tripStartedAt:x.started,tripStartZone:x.zone,outcomes:x.outcomes,index:x.outcomes.length,done:x.outcomes.filter(o=>o==='visited').length,skipped:x.outcomes.filter(o=>o==='skipped').length,nav:x.nav,endedEarly:false,launchPending:false});
 if(endNow)return finishSafari(true);
 if(following()||state.nav==='integrated'&&linked())startIntegratedNavigation();
 go('active')
}
function fieldStop(){const p=state.plan;return state.tab==='active'&&p&&!p.preview?p.rows[p.order[state.index]]:null}
function fieldButton(){return fieldStop()?btn('Verify display','field-note','outline full'):''}
function fieldDialog(edit=null){
 const r=edit||fieldStop();if(!r)return;
 modal('<h2 class="dialogtitle">'+(edit?'Edit observation':'Verify display')+'</h2><p>'+esc(edit?edit.name:labelOf(r))+'</p><div class="stack"><label>Lights<select id="obs-lights"><option>Unknown</option><option>Operating</option><option>Off</option></select></label><label>Viewing<select id="obs-mode"><option>Unknown</option><option>Drive-by</option><option>Park and view</option></select></label><label>Observed FM frequency<input id="obs-fm" inputmode="decimal" placeholder="Optional"></label><label><input type="checkbox" id="obs-location"> Location incorrect</label><label>Notes<textarea id="obs-notes" maxlength="500"></textarea></label><small>Saved on this device. Use while parked or as a passenger.</small>'+btn(edit?'Save changes':'Save observation',edit?'obs-update':'field-save','primary full')+(edit?btn('Cancel','obs-back','outline full'):'')+'</div>')
 if(edit){
  $('obs-lights').value=r.lights;
  $('obs-mode').value=r.viewing;
  $('obs-fm').value=r.observedFM||'';
  $('obs-location').checked=r.locationIncorrect;
  $('obs-notes').value=r.notes||'';
 }
 dialog.scrollTop=0;
}
function saveField(edit=null){
 const r=edit||fieldStop();if(!r||!$('obs-lights'))return;
 const fm=$('obs-fm').value.trim();
 if(fm&&!(Number(fm)>=87.5&&Number(fm)<=108)){alert('Enter a frequency between 87.5 and 108 MHz.');return}
 const row={...(edit||{id:r.display_id,name:labelOf(r),time:new Date().toISOString(),listedFM:fmFrequency(r)}),lights:$('obs-lights').value,viewing:$('obs-mode').value,observedFM:fm,locationIncorrect:$('obs-location').checked,notes:$('obs-notes').value.trim()};
 if(edit)return reviseObservation(row);
 if(!write('observations-v1',[...read('observations-v1',[]),row]))return alert('Could not save permanently. Check device storage.');
 close();notify('Observation saved.')
}

// Keep legacy records intact, including multiple visits to the same display.
const observations=()=>read('observations-v1',[]);
let fieldSnapshot=[],fieldNight='',fieldIndex=-1;
function fieldTime(row){
 const zone=/^NAS-/i.test(row.id)?'America/Chicago':/^KNO-|^LOU-|^LEX-|^RIC-|^LON-/i.test(row.id)?'America/New_York':deviceZone();
 const date=new Date(row.time);
 if(!Number.isFinite(+date))return {night:'unknown',stamp:'Time unavailable'};
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'numeric',day:'numeric',hour:'numeric',hourCycle:'h23'}).formatToParts(date);
 const num=k=>Number(parts.find(p=>p.type===k).value);
 const night=new Date(Date.UTC(num('year'),num('month')-1,num('day')-(num('hour')<12?1:0))).toISOString().slice(0,10);
 return {night,stamp:date.toLocaleString('en-US',{timeZone:zone,month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit',timeZoneName:'short'})};
}
function showFields(night='',message=''){
 fieldSnapshot=observations();
 const all=fieldSnapshot.map((row,i)=>({row,i,...fieldTime(row)})).reverse();
 const nights=[...new Set(all.map(x=>x.night))].sort().reverse();
 fieldNight=nights.includes(night)?night:'';
 const shown=all.filter(x=>!fieldNight||x.night===fieldNight);
 const options=nights.map(n=>'<option value="'+n+'" '+(n===fieldNight?'selected':'')+'>'+n+'</option>').join('');
 const cards=shown.map(({row:r,i,stamp})=>{
  const action=(title,key,cls='outline')=>btn(title,'obs-'+key,cls,'data-i="'+i+'" aria-label="'+title+' · '+esc(r.name)+'"');
  return '<article class="panel obs-card"><h3>'+esc(r.name)+'</h3><small>'+esc(stamp)+'</small>'+
   '<p><b>Lights</b> · '+esc(r.lights)+'<br><b>Viewing</b> · '+esc(r.viewing)+'</p>'+
   '<p>Listed FM · '+esc(r.listedFM||'—')+'<br>Observed FM · '+esc(r.observedFM||'—')+'</p>'+
   (r.locationIncorrect?'<strong class="danger">Location incorrect</strong>':'')+
   (r.notes?'<p class="obs-notes">'+esc(r.notes)+'</p>':'')+
   '<div class="obs-actions">'+action('Edit','edit')+action('Export','one')+action('Delete','remove','outline danger')+'</div></article>';
 }).join('');
 modal('<section class="obs"><h2 class="dialogtitle">Field Observations</h2>'+
  (message?'<p role="status">'+esc(message)+'</p>':'')+
  (all.length?'<label>Evening<select id="obs-night"><option value="">All evenings</option>'+options+'</select></label>'+
   '<small>Local noon to noon. After midnight counts toward the previous evening.</small>'+
   btn((fieldNight?'Export evening':'Export all')+' ('+shown.length+')','obs-batch','primary full')+
   '<small>JSON download · Records stay on this device.</small>'+cards:
   '<p>No observations yet. During a Safari, choose Verify display before marking a visit or skipping a stop.</p>')+
  btn('Back to Settings','settings','outline full')+'</section>');
 dialog.scrollTop=0;
}
function reviseObservation(row){
 if(JSON.stringify(fieldSnapshot)!==JSON.stringify(observations()))return showFields(fieldNight,'Observations changed. Please try again.');
 if(!fieldSnapshot[fieldIndex])return;
 const next=fieldSnapshot.slice();
 if(row)next[fieldIndex]=row;else next.splice(fieldIndex,1);
 if(!write('observations-v1',next))return alert('Unable to save changes. Check device storage.');
 showFields(fieldNight,row?'Changes saved.':'Observation deleted.');
}
function observationAction(a,i){
 if(a==='obs-open')return showFields();
 if(a==='obs-back')return showFields(fieldNight);
 if(a==='obs-batch')return exportField(fieldSnapshot.filter(r=>!fieldNight||fieldTime(r).night===fieldNight),fieldNight||'all');
 if(a==='obs-update')return saveField(fieldSnapshot[fieldIndex]);
 const row=fieldSnapshot[i];if(!row)return;
 fieldIndex=i;
 if(a==='obs-one')return exportField([row],'single-'+(i+1));
 if(a==='obs-edit')return fieldDialog(row);
 if(a==='obs-remove'&&confirm('Delete the observation for '+row.name+' ('+fieldTime(row).stamp+')? This cannot be undone.'))reviseObservation(null);
}
function exportField(rows=observations(),scope='all'){
 if(!rows.length)return alert('No observations saved yet.');
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)],{type:'application/json'}));
 link.href=url;link.download='Jingle-Safari-observations-'+scope+'-'+today()+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
let swipeY;
document.addEventListener('touchstart',e=>{swipeY=e.target.closest?.('.handle')?e.touches[0].clientY:null;},{passive:true});
document.addEventListener('touchend',e=>{
 if(swipeY==null||state.busy)return;
 const d=e.changedTouches[0].clientY-swipeY;swipeY=null;
 if(Math.abs(d)<25)return;
 if(e.cancelable)e.preventDefault();
 if(trip.view==='list'&&(d<0||trip.expanded))trip.expanded=d<0;else{trip.expanded=false;trip.view=d>0?'mini':trip.rows.length?'stops':'list';}render();
},{passive:false});

const splash=$('startup-splash'),splashStart=performance.now();
const SPLASH_MIN_MS=3000,SPLASH_MAX_MS=5000,SPLASH_FADE_MS=500;
if(state.reduce)splash?.classList.add('reduce-motion');
function dismissSplash(){
 if(!splash||splash.classList.contains('splash-away'))return;
 splash.classList.add('splash-away');$('app').inert=false;
 if(state.reduce||motionPreference.matches)queueMicrotask(()=>splash.remove());else setTimeout(()=>splash.remove(),SPLASH_FADE_MS);
}
const splashDeadline=setTimeout(dismissSplash,SPLASH_MAX_MS);
try{
 render();
 const startup=loadNearby({locate:true,force:true,camera:'fit'}).then(restoreTrip);
 const config=loadMapConfig().then(token=>{state.token=token;render();});
 void Promise.allSettled([startup,config]).then(()=>setTimeout(()=>{clearTimeout(splashDeadline);dismissSplash();offerRecovery()},Math.max(0,SPLASH_MIN_MS-(performance.now()-splashStart))));
}catch{setTimeout(()=>{clearTimeout(splashDeadline);dismissSplash()},Math.max(0,SPLASH_MIN_MS-(performance.now()-splashStart)));render();}

if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});





