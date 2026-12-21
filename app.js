import {columns,coordinatesOf,parseCSV,serializeCSV,addressOf,labelOf,keyOf,hash,availability,optimize,routeTotal,navURL,mapLookupURL} from './core.js';
import {roadMatrix,loadMapConfig,createSessionGeocoder,AddressMatchError,permanentReviewedLocation} from './provider.js';
import {mountInteractiveMap,unmountInteractiveMap} from './map.js';
import {vehicle} from './brand.js';
const $=id=>document.getElementById(id),main=$('main'),dialog=$('dialog'),body=$('dialogbody');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{let d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const mins=s=>Number.isFinite(s)?Math.ceil(s/60)+' min':'Unavailable';
const clock=m=>m>=60?Math.floor(m/60)+' hr'+(m%60?' '+m%60+' min':''):m+' min';
function read(k,d){try{return JSON.parse(localStorage.getItem('jingle-v01-'+k))??d}catch{try{return JSON.parse(sessionStorage.getItem('jingle-v01-'+k))??d}catch{return d}}}
function write(k,v){try{localStorage.setItem('jingle-v01-'+k,JSON.stringify(v))}catch{state.storageError=true;try{sessionStorage.setItem('jingle-v01-'+k,JSON.stringify(v))}catch{}}}
const state={tab:'explore',data:[],headers:columns.slice(),file:'',favorites:new Set(read('favorites',[])),visited:new Set(read('visited-'+today().slice(0,4),[])),must:new Set(),chosen:new Set(),query:'',filter:'all',budget:90,dwell:3,date:today(),unknown:false,excludeVisited:true,freeOnly:false,startMode:'gps',start:'',endMode:'return',end:'',gps:null,token:'',consent:read('mapsConsent',false),guide:read('guide',true),reduce:read('reduce',false),nav:read('nav','apple'),plan:null,index:0,done:0,skipped:0,notice:'',busy:false,revision:0,mapPoints:[],locations:new Map(),storageError:false};
const jokes=['Why did the Christmas lights go to school? To get a little brighter!','What does a Christmas tree use to get online? A pine connection!','Why are holiday lights so good at making friends? They know how to brighten the room.','That display was tree-mendous! Let’s see what glows around the next corner.'];
$('brand-vehicle').src=vehicle;
document.querySelector('.lights').innerHTML=Array.from({length:17},(_,i)=>'<b style="--bulb:'+['#ff5858','#ffdc62','#5bf69a','#65c8ff'][i%4]+';--delay:'+i*.21+'s"></b>').join('');
document.body.classList.toggle('reduce-motion',state.reduce);
const byKey=k=>state.data.find(r=>keyOf(r)===k);
const isVisited=r=>state.visited.has(keyOf(r)), isFavorite=r=>state.favorites.has(keyOf(r));
function visitKey(){return 'visited-'+(state.date.slice(5,7)==='01'?Number(state.date.slice(0,4))-1:state.date.slice(0,4))}
function selectDate(d){state.date=d;state.visited=new Set(read(visitKey(),[]));}
selectDate(state.date);
const labelStatus=r=>({closed:'Outside listed dates',unknown:'Schedule unconfirmed',scheduled:'Within listed dates'}[availability(r,state.date)]);
const info=(msg,kind='status')=>'<div role="status" class="status '+kind+'">'+esc(msg)+'</div>';
const btn=(title,action,cls='secondary',extra='')=>'<button class="'+cls+'" data-act="'+action+'" '+extra+'>'+title+'</button>';
const checked=b=>b?'checked':'';
const linked=()=>Boolean(state.token)&&state.consent;
const sessionGeocode=createSessionGeocoder();
const locationOf=r=>state.locations.get(keyOf(r));
const locationText=r=>coordinatesOf(r)?'Verified CSV coordinates':locationOf(r)?.status==='resolved'?locationOf(r).result.quality:locationOf(r)?.status==='review'?'Location needs review':locationOf(r)?.status==='missing'?'Address not found':'Location not checked';
const locateDisplay=async(r,token,{retry=false}={})=>{
 const k=keyOf(r),saved=locationOf(r),coords=coordinatesOf(r);
 if(coords)return {coords,label:addressOf(r),quality:'Verified CSV coordinates'};
 if(!retry&&saved?.status==='resolved')return saved.result;
 if(!retry&&['review','missing'].includes(saved?.status))throw new AddressMatchError(saved.candidates);
 try{if(retry)sessionGeocode.clear();const result=await sessionGeocode(addressOf(r),token,{record:r});state.locations.set(k,{status:'resolved',result});return result;}
 catch(e){if(e instanceof AddressMatchError){state.locations.set(k,{status:e.candidates.length?'review':'missing',candidates:e.candidates});}throw e;}
};
function locationReview(r){
 const k=keyOf(r),loc=locationOf(r),c=loc?.candidates||[];
 const mapLink=(provider,target,label)=>'<a class="btn outline full" href="'+esc(mapLookupURL(provider,target))+'" target="_blank" rel="noopener">'+label+'</a>';
 const searchLinks='<div class="stack">'+mapLink('apple',addressOf(r),'Original address in Apple Maps')+mapLink('google',addressOf(r),'Original address in Google Maps')+'</div>';
 modal('<h2 class="dialogtitle">Review location</h2><p><b>'+esc(labelOf(r))+'</b><br>'+esc(addressOf(r))+'</p>'+info(locationText(r),loc?.status==='resolved'?'status':'warning')+searchLinks+
 (c.length?'<p>Mapbox may spell a street differently. The original address will never be replaced. Compare the proposed pin with the original address above.</p>'+c.map((v,i)=>'<div class="panel"><small>Mapbox suggestion</small><b>'+esc(v.label)+'</b><p class="muted">Match: '+esc(v.confidence)+' · '+esc(v.accuracy)+'<br>'+esc(v.coords.slice().reverse().map(n=>n.toFixed(6)).join(', '))+'</p><div class="stack">'+mapLink('apple',v.coords.slice().reverse().join(','),'Proposed pin in Apple Maps')+mapLink('google',v.coords.slice().reverse().join(','),'Proposed pin in Google Maps')+btn('Use pin for this session','confirm-location','primary full','data-key="'+k+'" data-i="'+i+'"')+(['rooftop','parcel','point','interpolated'].includes(v.accuracy)?btn('Save verified pin to CSV','save-pin','secondary full','data-key="'+k+'" data-i="'+i+'"'):'')+'</div><small class="muted">Saving makes one paid permanent Mapbox lookup (about $0.005) and preserves your address. Export the revised CSV to keep it.</small></div>').join(''):'<p>Check the address, including ZIP code, or enter independently verified latitude and longitude.</p>')+
 '<div class="stack">'+btn('Retry address lookup','retry-location','secondary full','data-key="'+k+'"')+btn('Edit address or coordinates','edit','outline full','data-key="'+k+'"')+'</div>');
}
const navTarget=(p,idx)=>p.points?.[idx]?p.points[idx].slice().reverse().join(','):addressOf(p.rows[idx]);
function requestMapPermission(action,key=''){if(!state.token){notify('Automatic maps and routing are temporarily unavailable. You can use manual navigation.');return;}modal('<h2 class="dialogtitle">Enable maps &amp; routing?</h2><p>Mapbox receives selected addresses and route locations to calculate your Safari. GPS permission is separate. <a href="https://www.mapbox.com/legal/privacy" target="_blank" rel="noopener">Privacy</a></p>'+btn('Enable maps',action,'primary full',key?'data-key="'+key+'"':'')+'<p class="muted">Your choice is remembered on this device when storage is available. Change it any time in Settings.</p>');}
function resetPlan(){state.revision++;state.plan=null;state.index=0;state.mapPoints=[];}
function go(tab){if(state.busy)return;state.tab=tab;state.notice='';render();window.scrollTo(0,0);}
function notify(s){state.notice=s;render()}
function modal(html){body.innerHTML=html;if(!dialog.open)dialog.showModal();}
function close(){dialog.close();body.innerHTML='';}
function setBusy(b){state.busy=b;render()}
function saveLocal(){write('favorites',[...state.favorites]);write(visitKey(),[...state.visited]);}
function displayRow(r){
 const k=keyOf(r);return '<article class="display"><div class="row"><div style="min-width:0;flex:1"><b>'+esc(labelOf(r))+'</b><div class="address">'+esc(addressOf(r))+'</div><small>'+esc(labelStatus(r))+(r.music_fm_mhz?' · '+esc(r.music_fm_mhz)+' FM':'')+(isVisited(r)?' · Visited':'')+'</small><small class="location-status">'+esc(locationText(r))+'</small>'+(['review','missing'].includes(locationOf(r)?.status)?btn('Review location','location-review','link','data-key="'+k+'"'):'')+'</div><div class="actions">'+btn(isFavorite(r)?'♥':'♡','favorite','iconbtn '+(isFavorite(r)?'active-fav':''),'data-key="'+k+'" aria-label="'+(isFavorite(r)?'Remove favorite':'Favorite')+'"')+btn('›','detail','iconbtn','data-key="'+k+'" aria-label="Display details"')+'</div></div></article>';
}
function mapPanel(){
 if(state.mapPoints.length)return '<div class="map"><div id="interactive-map" class="interactive-map" aria-label="Interactive display map"></div><p id="maperror" class="muted" hidden>Map unavailable. Use the display list below.</p></div><small>Tap a marker to view a display. Mapbox / OpenStreetMap.</small>'+btn('Refresh map','map','link');
 return '<div class="map"><div class="map-placeholder"><div style="font-size:32px">✧</div><b>Christmas lights map</b><p class="muted">'+(state.token?'Explore display locations on the map.':'Maps are not available yet. Browse the list instead.')+'</p>'+btn('Show map','map','secondary',state.token?'':'disabled')+'</div></div>';
}
function explore(fav=false){
 let list=state.data.filter(r=>(!fav||isFavorite(r))&&(!state.query||[labelOf(r),addressOf(r)].join(' ').toLowerCase().includes(state.query.toLowerCase()))&&(state.filter==='all'||state.filter==='unvisited'&&!isVisited(r)||state.filter==='free'&&r.admission==='free'));
 return '<div class="titlebar"><h2>'+(fav?'Favorites':'Explore Displays')+'</h2>'+btn('Import CSV','import','secondary')+'</div>'+
 (!fav&&!state.data.length?'<div class="panel empty"><img src="./icon.png" alt=""><h3>Festive Lights &amp; Scenic Drives</h3><p>Import your Christmas display CSV to begin your adventure.</p>'+btn('Choose CSV file','import','primary full')+'<p class="muted">Your list is loaded on this device only.</p></div>':!fav?'<div class="row wrap"><p class="muted">'+esc(state.file)+' · '+state.data.length+' displays</p>'+btn('Manage displays','manage','link')+'</div>'+mapPanel():'')+
 (state.data.length?'<div class="field"><label for="search">Find a display</label><input id="search" placeholder="Name or address" value="'+esc(state.query)+'"></div><div class="row"><label for="listfilter">Filter</label><select id="listfilter"><option value="all">All displays</option><option value="unvisited" '+(state.filter==='unvisited'?'selected':'')+'>Unvisited</option><option value="free" '+(state.filter==='free'?'selected':'')+'>Free only</option></select></div><div id="displaylist">'+(list.length?list.map(displayRow).join(''):'<p class="empty muted">No matching displays.</p>')+'</div>':'')+
 (state.data.length?btn('Plan My Safari','plan','primary full'):'');
}
function eligible(r,ignoreSelected=false){
 const k=keyOf(r),status=availability(r,state.date);
 return (ignoreSelected||state.chosen.has(k))&&status!=='closed'&&(state.unknown||status!=='unknown')&&(!state.excludeVisited||!isVisited(r)||state.must.has(k))&&(!state.freeOnly||r.admission==='free');
}
function planScreen(){
 const cnt=state.data.filter(r=>eligible(r)).length;
 const available=state.data.filter(r=>eligible(r,true));
 return '<div class="titlebar"><h2>Plan My Safari ✨</h2>'+btn('Reset','reset','link')+'</div>'+
 (!state.data.length?info('Import your display CSV before planning a safari.','warning')+btn('Import CSV','import','primary full'):'')+
 '<div class="panel"><div class="field"><label for="startmode">Start</label><select id="startmode"><option value="gps">Current location</option><option value="custom" '+(state.startMode==='custom'?'selected':'')+'>Custom address or landmark</option></select></div>'+
 (state.startMode==='gps'?'<div class="row"><small>'+ (state.gps?'GPS location acquired':'Location requested only when you tap below or plan')+'</small>'+btn('Use GPS','gps')+'</div>':'<div class="field"><label for="startaddr">Starting address</label><input id="startaddr" value="'+esc(state.start)+'" placeholder="Public landmark, street and city"></div>')+
 '<div class="field" style="margin-top:12px"><label for="endmode">End</label><select id="endmode"><option value="return">Back to start</option><option value="custom" '+(state.endMode==='custom'?'selected':'')+'>Different destination</option></select></div>'+
 (state.endMode==='custom'?'<div class="field"><label for="endaddr">Ending address</label><input id="endaddr" value="'+esc(state.end)+'" placeholder="Street address and city"></div>':'')+'</div>'+
 '<div class="panel"><div class="row"><label for="time">Time available</label><output id="timeout" class="big-value">'+clock(state.budget)+'</output></div><input id="time" type="range" min="30" max="240" step="15" value="'+state.budget+'"><div class="row muted"><span>30 min</span><span>4 hr</span></div><hr><div class="row"><label for="dwell">Viewing time per stop</label><select id="dwell" style="width:110px">'+[1,2,3,5,8,10,15].map(n=>'<option '+(n===state.dwell?'selected':'')+' value="'+n+'">'+n+' min</option>').join('')+'</select></div><div class="field" style="margin-top:12px"><label for="date">Safari date</label><input id="date" type="date" value="'+esc(state.date)+'"></div><label class="check"><input id="unknown" type="checkbox" '+checked(state.unknown)+'> Include displays with unconfirmed dates</label><label class="check"><input id="exclude" type="checkbox" '+checked(state.excludeVisited)+'> Skip visited displays (unless must-see)</label><label class="check"><input id="freeonly" type="checkbox" '+checked(state.freeOnly)+'> Free only (excludes unknown admission)</label></div>'+
 '<div class="panel"><h3>Must-see displays &amp; candidates</h3><p class="muted">Choose up to 23 candidates for road-time planning. Starred must-sees cannot be silently dropped.</p><div class="row">'+btn('Select first 23 eligible','selectall','outline')+btn('Clear','clear','link')+'</div>'+
 (state.data.length?state.data.map(r=>{const k=keyOf(r);return '<div class="display"><div class="row"><label class="check" style="flex:1"><input type="checkbox" data-candidate="'+k+'" '+checked(state.chosen.has(k))+' '+(!eligible(r,true)?'disabled':'')+'><span>'+esc(labelOf(r))+'<br><small>'+esc(labelStatus(r))+'</small></span></label>'+btn(state.must.has(k)?'★':'☆','must','iconbtn','data-key="'+k+'" aria-label="Toggle must-see '+esc(labelOf(r))+'"')+'</div></div>'}).join(''):'<p class="muted">No display data loaded.</p>')+
 '<p class="muted">'+cnt+' eligible selected · '+available.length+' available · '+state.must.size+' must-see</p></div>'+
 (!state.token?info('Automatic routing is not available yet. Manual mode gives an unoptimized sequence without ETA.','warning'):'')+
 '<div class="stack">'+btn(state.busy?'Planning…':'Review My Safari','generate','primary full',state.busy||!state.data.length||!state.token?'disabled':'')+btn('Review manually (no ETA)','manual','outline full',state.busy||!state.data.length?'disabled':'')+'</div>';
}
function routeStats(p){const t=p.matrix?routeTotal(p.order,p.matrix,0,p.end,p.dwell):null;let distance=0;if(p.matrix){const path=[0,...p.order,p.end];for(let i=1;i<path.length;i++){const v=path[i]===path[i-1]?0:p.distances[path[i-1]]?.[path[i]];if(typeof v!=='number'){distance=NaN;break}distance+=v;}}
 return '<div class="stats"><div><b>'+p.order.length+'</b><span>Displays</span></div><div><b>'+(p.matrix&&Number.isFinite(distance)?(distance/1609.344).toFixed(1)+' mi':'—')+'</b><span>Distance</span></div><div><b>'+(t?mins(t.total):'—')+'</b><span>Est. total</span></div></div>'+(t?'<p class="muted">Driving '+mins(t.drive)+' + viewing '+p.order.length*p.dwell+' min. No live traffic or queue estimates.</p>':'<p class="status warning">Manual order only. Driving time and time-budget compliance are unknown.</p>')+(t&&t.total>p.budget*60?info('This route exceeds the selected time budget. Change the order or return to planning.','error'):'');}
function routeRows(p,editable=true){return p.order.map((idx,i)=>{const r=p.rows[idx];const mandatory=state.must.has(keyOf(r));return '<div class="routeitem"><span class="number">'+(i+1)+'</span><div><b>'+esc(labelOf(r))+(mandatory?' ★':'')+'</b><small>'+esc(addressOf(r))+'</small>'+(p.matrix?'<small>'+esc(locationText(r))+'</small>':'')+(p.matrix?'<small>'+mins(p.matrix[i===0?0:p.order[i-1]]?.[idx])+' drive</small>':'')+'</div>'+(editable?'<div class="actions">'+btn('↑','up','', 'data-i="'+i+'" aria-label="Move stop up" '+(i===0?'disabled':''))+btn('↓','down','','data-i="'+i+'" aria-label="Move stop down" '+(i===p.order.length-1?'disabled':''))+btn('×','remove','','data-i="'+i+'" aria-label="Remove stop" '+(mandatory?'disabled':''))+'</div>':'')+'</div>'}).join('');}
function review(){
 const p=state.plan;if(!p)return planScreen();
 const t=p.matrix?routeTotal(p.order,p.matrix,0,p.end,p.dwell):null;
 return '<div class="titlebar"><h2>Review My Safari</h2>'+btn('Edit plan','plan','link')+'</div>'+routeStats(p)+(p.points?'<div class="map"><div id="interactive-map" class="interactive-map" aria-label="Safari destination map"></div><p id="maperror" hidden>Map unavailable. Use the list below.</p></div><p class="muted">Numbered destination pins, not the exact road path.</p>':'')+
 '<div class="panel"><h3>Ordered stops</h3><p class="muted">Start: '+esc(p.startLabel)+'<br>End: '+esc(p.endLabel)+'</p>'+routeRows(p)+'<p class="muted">Viewing '+p.dwell+' minutes at each display · '+esc(state.date)+'</p></div>'+
 (p.omitted?.length?'<div class="panel"><h3>Displays not included</h3>'+p.omitted.map(v=>info(v,'warning')).join('')+'<label class="check"><input id="omission-ack" type="checkbox" '+checked(p.omissionsAccepted)+'> Continue without these displays</label></div>':'')+
 '<div class="panel"><label for="nav">Navigation</label><select id="nav"><option value="apple">Apple Maps</option><option value="google" '+(state.nav==='google'?'selected':'')+'>Google Maps</option></select><p class="muted">Opens the next stop in your selected maps app. Tesla destination sharing is deferred.</p></div>'+btn('Start Safari','start','primary full',!p.order.length||p.omitted?.length&&!p.omissionsAccepted||t&&(!Number.isFinite(t.total)||t.total>p.budget*60)?'disabled':'');
}
function active(){
 const p=state.plan;if(!p)return planScreen();const returning=state.index===p.order.length;const r=returning?null:p.rows[p.order[state.index]];const target=returning?p.endNav:navTarget(p,p.order[state.index]);
 return '<div class="titlebar"><h2>Safari in Progress</h2>'+btn('End','end','link danger')+'</div><div class="stats"><div><b>'+state.done+'</b><span>Visited</span></div><div><b>'+state.skipped+'</b><span>Skipped</span></div><div><b>'+Math.max(0,p.order.length-state.index)+'</b><span>Remaining</span></div></div><div class="panel"><small>'+(returning?'Final destination':'Stop '+(state.index+1)+' of '+p.order.length)+'</small><h3 style="font-size:23px">'+esc(returning?'End of Safari':labelOf(r))+'</h3><p>'+esc(returning?p.endLabel:addressOf(r))+'</p>'+(!returning&&r.music_fm_mhz?'<p class="big-value">Tune to '+esc(r.music_fm_mhz)+' FM</p>':'')+(target?'<a class="btn primary full" href="'+esc(navURL(state.nav,target))+'" target="_blank" rel="noopener">Navigate with '+(state.nav==='apple'?'Apple Maps':'Google Maps')+'</a>':info('Return destination was not set in manual mode. Use your maps app directly.','warning'))+'<p class="muted">Passenger or parked use only. Navigation opens another app.</p><div class="row">'+btn(returning?'Finish Safari':'Mark visited',returning?'finish':'visit','secondary full')+(!returning?btn('Skip','skip','outline'):'')+'</div></div>'+
 (state.guide?'<div class="panel guide"><h3>Skipper Sparkle · Safari Guide</h3><p>'+esc(jokes[state.index%jokes.length])+'</p>'+btn('Speak joke','speak','outline')+' '+btn('Mute guide','mute','link')+'</div>':'')+'<div class="panel"><h3>Safari stops</h3>'+routeRows(p,false)+'</div>';
}
function complete(){return '<h2>Safari Complete! ✨</h2><div class="panel empty"><h3>Making spirits bright!</h3><p>'+state.done+' display'+(state.done===1?'':'s')+' visited · '+state.skipped+' skipped.</p>'+btn('Plan another safari','plan','primary full')+'</div>'}
function render(){
 const oldMap=$('interactive-map');if(oldMap)oldMap.remove();
 document.querySelectorAll('nav button').forEach(b=>{const a=b.dataset.tab===state.tab||b.dataset.tab==='plan'&&['review','active','complete'].includes(state.tab);a?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current')});
 main.innerHTML=(state.notice?info(state.notice,state.notice.startsWith('Error:')?'error':'warning'):'')+(state.storageError?info('Device storage unavailable; mapping permission and saved preferences may not persist.','warning'):'')+
 (state.tab==='explore'?explore():state.tab==='favorites'?explore(true):state.tab==='review'?review():state.tab==='active'?active():state.tab==='complete'?complete():planScreen());
 if(state.busy){main.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);main.setAttribute('aria-busy','true')}else main.removeAttribute('aria-busy');
 const container=$('interactive-map');if(container&&linked()){const p=state.plan;const points=state.tab==='review'&&p?.points?[{coords:p.points[0],label:p.startLabel,number:'S'},...p.order.map((i,n)=>({coords:p.points[i],label:labelOf(p.rows[i]),number:String(n+1),key:keyOf(p.rows[i])})),...(p.end?[{coords:p.points[p.end],label:p.endLabel,number:'E'}]:[])]:state.mapPoints; mountInteractiveMap(container,points,state.token,oldMap,k=>{const r=byKey(k);if(r)details(r)}).catch(()=>{const error=$('maperror');if(error)error.hidden=false;});}else unmountInteractiveMap();
}
function settings(){
 modal('<h2 class="dialogtitle">Settings</h2><p class="muted">Jingle Safari v0.1.3 Alpha · Personal testing</p><div class="panel"><h3>Maps &amp; routing</h3><p>'+ (state.token?'Automatic planning is available.':'Automatic planning is temporarily unavailable.') +'</p><label class="check"><input id="maps-consent" type="checkbox" '+checked(state.consent)+'> Allow sending selected display addresses and start/end locations to Mapbox for maps and routing.</label><a href="https://www.mapbox.com/legal/privacy" target="_blank" rel="noopener">Mapbox privacy</a></div><div class="panel"><h3>Install Jingle Safari</h3><p>iPhone: open in Safari, tap the Page Menu (•••) or Share icon, choose Add to Home Screen and turn on Open as Web App.</p><p>Android: open in Chrome, tap the menu (⋮), then Add to Home screen or Install app.</p></div><div class="panel"><label class="check"><input id="guide-setting" type="checkbox" '+checked(state.guide)+'> Safari Guide enabled</label><label class="check"><input id="reduce-setting" type="checkbox" '+checked(state.reduce)+'> Reduce animation</label></div>'+btn('Forget loaded data','forget','outline danger full')+'<p class="muted">Private test CSV stays in memory; re-import after reload. Favorites and visits are stored locally. GPS and maps require HTTPS or localhost.</p>');
}
function importDialog(){
 modal('<h2 class="dialogtitle">Import CSV</h2><p>Choose your private display file. Review before replacing the loaded list.</p><label class="field">CSV file<input id="csvfile" type="file" accept=".csv,text/csv"></label><div id="importpreview"></div>');
 $('csvfile').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;const dest=$('importpreview');try{if(file.size>5*1024*1024)throw Error('CSV exceeds the 5 MB alpha limit.');const result=parseCSV(await file.text());dest.innerHTML=info(result.data.length+' valid rows. '+result.issues.length+' invalid/duplicate rows.')+(result.issues.length?'<p class="muted">'+result.issues.slice(0,15).map(esc).join('<br>')+'</p>':'')+'<p class="muted">'+result.data.slice(0,4).map(r=>esc(labelOf(r))+' — '+esc(addressOf(r))).join('<br>')+'</p><button id="confirmimport" class="primary full">Load '+result.data.length+' displays</button>'; $('confirmimport').onclick=()=>{if(state.data.length&&!confirm('Replace the loaded list? Export unsaved edits first.'))return;resetPlan();sessionGeocode.clear();state.locations.clear();state.data=result.data;state.headers=result.headers;state.file=file.name;state.must.clear();state.chosen=new Set(result.data.slice(0,23).map(keyOf));state.query='';close();go('explore')};}catch(err){dest.innerHTML=info('Error: '+err.message,'error')}});
}
function manage(){modal('<h2 class="dialogtitle">Manage displays</h2><p class="muted">Changes are in memory until you export a revised CSV. The original file is untouched.</p><div class="row wrap">'+btn('Add display','add','secondary')+btn('Export revised CSV','export','primary')+'</div>'+state.data.map(r=>'<div class="display row"><div><b>'+esc(labelOf(r))+'</b><small>'+esc(addressOf(r))+'</small></div>'+btn('Edit','edit','outline','data-key="'+keyOf(r)+'"')+'</div>').join(''));}
function edit(r){const fields=[['name','Display name'],['address','Street address'],['city','City'],['state','State'],['zip','ZIP'],['latitude','Latitude (verified)'],['longitude','Longitude (verified)'],['display_type','Type'],['admission','Admission'],['music_fm_mhz','FM radio'],['hours_local','Hours'],['start_date','Opening date (YYYY-MM-DD)'],['end_date','Closing date (YYYY-MM-DD)'],['notes','Notes']];modal('<h2 class="dialogtitle">'+(r?'Edit display':'Add display')+'</h2><form id="editform">'+fields.map(([f,l])=>'<label class="field">'+l+'<input name="'+f+'" value="'+esc(r?.[f])+'" '+(f==='address'?'required':'')+'></label>').join('')+'<button class="primary full" type="submit">Save changes in memory</button></form>'+(r?btn('Delete display','delete','link danger','data-key="'+keyOf(r)+'"'):'')+'<div id="editerror"></div>');
 $('editform').onsubmit=e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.target));const record={...r,...values};if(!record.address.trim()){return}if(r&&addressOf(r)!==addressOf(record)&&coordinatesOf(r)&&record.latitude===r.latitude&&record.longitude===r.longitude){$('editerror').innerHTML=info('Address changed. Clear the old coordinates or enter newly verified coordinates.','warning');return;}if(!r||record.latitude!==r.latitude||record.longitude!==r.longitude){record.coordinate_source=coordinatesOf(record)?'Owner-entered coordinates':'';if(!state.headers.includes('coordinate_source'))state.headers.push('coordinate_source');}if((record.latitude?.trim()||record.longitude?.trim())&&!coordinatesOf(record)){$('editerror').innerHTML=info('Enter valid paired latitude and longitude, or leave both blank.','error');return;}if(state.data.some(x=>x!==r&&addressOf(x).toLowerCase().trim()===addressOf(record).toLowerCase().trim())){$('editerror').innerHTML=info('Duplicate address.','error');return;}record.display_id=r?.display_id||'JS-'+hash(addressOf(record)+Date.now());if(!r||r.start_date!==record.start_date||r.end_date!==record.end_date)record.test_window_status='';if(r){const old=keyOf(r);state.locations.delete(old);sessionGeocode.clear();state.data[state.data.indexOf(r)]=record;for(const s of [state.favorites,state.visited,state.must,state.chosen])if(s.delete(old))s.add(keyOf(record));saveLocal();}else{state.data.push(record);state.chosen.add(keyOf(record));}resetPlan();manage();render();};
}
function details(r){modal('<h2 class="dialogtitle">'+esc(labelOf(r))+'</h2><p>'+esc(addressOf(r))+'</p><div class="panel">'+[['Display type',r.display_type],['Admission',r.admission],['Hours',r.hours_local],['FM',r.music_fm_mhz],['Opening date',r.start_date],['Closing date',r.end_date],['Notes',r.notes]].map(([k,v])=>'<div class="row"><b>'+k+'</b><span>'+esc(v||'Unknown')+'</span></div><hr>').join('')+'<p>'+esc(labelStatus(r))+' · '+esc(locationText(r))+'</p></div><div class="stack"><a class="btn primary" href="'+esc(navURL(state.nav,coordinatesOf(r)?.slice().reverse().join(',')||locationOf(r)?.result?.coords?.slice().reverse().join(',')||addressOf(r)))+'" target="_blank" rel="noopener">Navigate to display</a>'+btn(state.must.has(keyOf(r))?'Remove must-see':'Make must-see','must','secondary','data-key="'+keyOf(r)+'"')+btn(isVisited(r)?'Undo visited':'Mark visited','togglevisited','outline','data-key="'+keyOf(r)+'"')+btn('Review location','location-review','outline','data-key="'+keyOf(r)+'"')+btn('Edit display','edit','outline','data-key="'+keyOf(r)+'"')+'</div>');}
async function gps(){
 if(!navigator.geolocation)throw Error('GPS is unavailable. Choose custom start.');
 return new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(p=>{const c=[p.coords.longitude,p.coords.latitude];state.gps=c;resolve(c)},()=>reject(Error('Location unavailable. Allow location or choose a custom start.')),{enableHighAccuracy:false,timeout:12000,maximumAge:30000}));
}
async function generate(manual=false){
 if(state.busy)return;
 const eligibleRows=state.data.filter(r=>eligible(r));
 if(!state.data.length||!eligibleRows.length){notify('Error: No eligible displays. Check date, filters and candidate selections.');return}
 if([...state.must].some(k=>!eligibleRows.some(r=>keyOf(r)===k))){notify('Error: A must-see is excluded by filters or is not selected. Adjust preferences.');return}
 if(eligibleRows.length>23){notify('Error: Select no more than 23 candidates for this alpha.');return}
 if(!manual&&!linked()){requestMapPermission('allow-route');return}
 if((state.startMode==='custom'&&!state.start.trim())||(state.endMode==='custom'&&!state.end.trim())){notify('Error: Enter the start/end address.');return}
 const rev=++state.revision;state.notice='';setBusy(true);
 try{
  const startLabel=state.startMode==='gps'?'Current location':state.start.trim(),endLabel=state.endMode==='return'?startLabel:state.end.trim();
  const base={rows:[null,...eligibleRows],startLabel,endLabel,budget:state.budget,dwell:state.dwell,omitted:[]};
  if(manual){state.plan={...base,order:eligibleRows.map((_,i)=>i+1),endNav:state.endMode==='custom'?state.end.trim():state.startMode==='custom'?state.start.trim():state.gps?state.gps.slice().reverse().join(','):''};}
  else{
   const token=state.token, missing=[],found=[],points=[];
   const start=state.startMode==='gps'?(state.gps||await gps()):(await sessionGeocode(state.start,token,{strict:false})).coords;
   points.push(start);
   for(const r of eligibleRows){try{const g=await locateDisplay(r,token);points.push(g.coords);found.push(r);}catch(e){if(!(e instanceof AddressMatchError))throw e;const why=e.candidates.length?'Location needs confirmation':'Address not found';missing.push(labelOf(r)+' — '+why);if(state.must.has(keyOf(r)))throw Error('Must-see '+labelOf(r)+': '+why+'. Review its location in Explore.');}}
   if(!found.length)throw Error('No selected display could be geocoded.');
   let end=0,endNav=state.startMode==='gps'?start.slice().reverse().join(','):state.start;
   if(state.endMode==='custom'){const endPt=(await sessionGeocode(state.end,token,{strict:false})).coords;end=points.length;points.push(endPt);endNav=endPt.slice().reverse().join(',');}
   const {durations,distances}=await roadMatrix(points,token);
   const candidates=found.map((_,i)=>i+1),must=candidates.filter(i=>state.must.has(keyOf(found[i-1])));
   const result=optimize({matrix:durations,start:0,end,candidates,must,budget:state.budget,dwell:state.dwell});
   if(result.error)throw Error(result.error);
   if(rev!==state.revision)return;
   state.plan={...base,rows:[null,...found],matrix:durations,distances,end,points,token,endNav,order:result.order,omitted:[...missing,...candidates.filter(i=>!result.order.includes(i)).map(i=>labelOf(found[i-1])+' — '+routeOmission(i,result.order,durations,end,state.dwell,state.budget))]};
   
  }
  if(rev===state.revision){state.tab='review';window.scrollTo(0,0);}
 }catch(e){if(rev===state.revision)state.notice='Error: '+e.message+' You can correct the input or review manually without an ETA.';}
 finally{setBusy(false)}
}
function routeOmission(i,order,matrix,end,dwell,budget){
 const costs=Array.from({length:order.length+1},(_,j)=>routeTotal([...order.slice(0,j),i,...order.slice(j)],matrix,0,end,dwell).total);
 if(!costs.some(Number.isFinite))return 'Road connection unavailable for this route';
 return Math.min(...costs)>budget*60?'Would exceed available time':'Not included in optimized route';
}
async function retryLocation(r){
 if(state.busy)return;close();setBusy(true);
 try{await locateDisplay(r,state.token,{retry:true});}
 catch(e){if(!(e instanceof AddressMatchError))state.notice='Error: '+e.message;}
 finally{setBusy(false);locationReview(r);}
}
async function showMap(){
 if(state.busy)return;if(!linked())return requestMapPermission('allow-map');if(!state.data.length)return;
 state.notice='';setBusy(true);const rev=state.revision;
 try{const pts=[];const rows=state.data.slice(0,23);let unresolved=0;for(const r of rows){try{const g=await locateDisplay(r,state.token);pts.push({coords:g.coords,label:labelOf(r),key:keyOf(r)})}catch(e){if(!(e instanceof AddressMatchError))throw e;unresolved++;}}if(rev===state.revision){state.mapPoints=pts;state.notice='Showing '+pts.length+' of '+rows.length+' display locations.'+(unresolved?' '+unresolved+' need review below.':' Check locations before driving.');}}
 catch(e){state.notice='Error: '+e.message}finally{setBusy(false)}
}
document.addEventListener('click',async e=>{
 const tab=e.target.closest('[data-tab]');if(tab){if(state.busy)return;if(state.tab==='active'&&!confirm('Leave the in-progress safari?'))return;return go(tab.dataset.tab)}
 const b=e.target.closest('[data-act]');if(!b||b.disabled)return;const a=b.dataset.act,k=b.dataset.key,r=byKey(k),i=Number(b.dataset.i);
 if(state.busy)return;
 switch(a){
 case 'settings':settings();break;
 case 'allow-lookup':case 'allow-route':case 'allow-map':state.consent=true;write('mapsConsent',true);close();if(a==='allow-route')await generate(false);else if(a==='allow-lookup'&&r){await retryLocation(r);}else await showMap();break;
 case 'import':importDialog();break;
 case 'manage':manage();break;
 case 'add':edit(null);break;
 case 'edit':if(r)edit(r);break;
 case 'delete':if(r&&confirm('Remove this display from the loaded CSV? The source file is unchanged.')){state.data=state.data.filter(x=>x!==r);state.locations.delete(k);state.must.delete(k);state.chosen.delete(k);resetPlan();manage();render()}break;
 case 'export':{if(!confirm('Export a revised copy? The original CSV will not be overwritten. Open only trusted CSVs in spreadsheet programs; formula-like text is preserved.'))return;const blob=new Blob([serializeCSV(state.data,state.headers)],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=(state.file.replace(/\.csv$/i,'')||'Jingle_Safari')+'-revised.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);break;}
 case 'forget':if(confirm('Forget the loaded CSV, current route and saved favorites/visits on this device?')){close();resetPlan();state.consent=false;write('mapsConsent',false);sessionGeocode.clear();state.locations.clear();state.data=[];state.file='';state.gps=null;state.must.clear();state.chosen.clear();state.favorites.clear();state.visited.clear();try{Object.keys(localStorage).filter(k=>k.startsWith('jingle-v01-visited-')||k==='jingle-v01-favorites').forEach(k=>localStorage.removeItem(k))}catch{}go('explore')}break;
 case 'location-review':if(r)locationReview(r);break;
 case 'retry-location':if(r){if(!linked())requestMapPermission('allow-lookup',k);else await retryLocation(r);}break;
 case 'save-pin':if(r&&linked()){
 const candidate=locationOf(r)?.candidates?.[i];
 if(!candidate||!confirm('Have you verified that this pin is the correct location? Make one paid permanent Mapbox lookup (about $0.005) to save coordinates for personal use? Your original address will remain unchanged.'))break;
 close();setBusy(true);
 try{const coords=await permanentReviewedLocation(addressOf(r),r,candidate,state.token);r.longitude=String(coords[0]);r.latitude=String(coords[1]);r.coordinate_source='Mapbox permanent geocoding; owner-reviewed';if(!state.headers.includes('coordinate_source'))state.headers.push('coordinate_source');state.locations.delete(k);resetPlan();state.tab='explore';}
 catch(err){state.notice='Error: '+err.message;}
 finally{setBusy(false);}
 if(coordinatesOf(r)){await showMap();state.notice+=' · Verified coordinates saved in memory. Export revised CSV from Manage displays.';render();}break;
 }
 break;
 case 'confirm-location':if(r){const candidate=locationOf(r)?.candidates?.[i];if(candidate){state.locations.set(k,{status:'resolved',result:{...candidate,quality:'Location confirmed for this session'}});resetPlan();close();go('explore');await showMap();}}break;
 case 'detail':if(r)details(r);break;
 case 'favorite':if(state.favorites.has(k))state.favorites.delete(k);else state.favorites.add(k);saveLocal();render();break;
 case 'must':if(state.must.has(k))state.must.delete(k);else{state.must.add(k);state.chosen.add(k);}resetPlan();render();if(dialog.open&&r)details(r);break;
 case 'togglevisited':if(state.visited.has(k))state.visited.delete(k);else state.visited.add(k);saveLocal();resetPlan();render();if(r)details(r);break;
 case 'plan':go('plan');break;
 case 'reset':Object.assign(state,{budget:90,dwell:3,unknown:false,excludeVisited:true,freeOnly:false,startMode:'gps',start:'',endMode:'return',end:'',notice:''});state.must.clear();state.chosen=new Set(state.data.slice(0,23).map(keyOf));selectDate(today());resetPlan();render();break;
 case 'selectall':state.chosen=new Set(state.data.filter(r=>eligible(r,true)).slice(0,23).map(keyOf));render();break;
 case 'clear':state.chosen.clear();state.must.clear();render();break;
 case 'gps':try{await gps();notify('GPS acquired. Location stays local until you run a connected route request.')}catch(err){notify('Error: '+err.message)}break;
 case 'map':await showMap();break;
 case 'generate':await generate(false);break;
 case 'manual':await generate(true);break;
 case 'up':case 'down':case 'remove':{const p=state.plan;if(!p)break;if(a==='remove'){if(state.must.has(keyOf(p.rows[p.order[i]])))return;p.order.splice(i,1)}else{const j=i+(a==='up'?-1:1);if(j>=0&&j<p.order.length)[p.order[i],p.order[j]]=[p.order[j],p.order[i]];}render();break;}
 case 'start':state.index=0;state.done=0;state.skipped=0;go('active');break;
 case 'visit':{const row=state.plan.rows[state.plan.order[state.index]];if(row){state.visited.add(keyOf(row));saveLocal();state.done++;state.index++;render()}break;}
 case 'skip':state.skipped++;state.index++;render();break;
 case 'finish':go('complete');break;
 case 'end':if(confirm('End this safari now?'))go('complete');break;
 case 'speak':if('speechSynthesis'in window){const u=new SpeechSynthesisUtterance(jokes[state.index%jokes.length]);speechSynthesis.cancel();speechSynthesis.speak(u)}else notify('Speech is unavailable in this browser.');break;
 case 'mute':state.guide=false;write('guide',false);if('speechSynthesis'in window)speechSynthesis.cancel();render();break;
 }
});
$('settings').onclick=()=>{if(!state.busy)settings()};
document.addEventListener('input',e=>{const t=e.target;if(t.id==='time'){state.budget=Number(t.value);$('timeout').textContent=clock(state.budget);resetPlan()}if(t.id==='startaddr'){state.start=t.value;resetPlan()}if(t.id==='endaddr'){state.end=t.value;resetPlan()}if(t.id==='search'){state.query=t.value;const el=$('displaylist');if(el){let d=state.data.filter(r=>(state.tab!=='favorites'||isFavorite(r))&&(!state.query||[labelOf(r),addressOf(r)].join(' ').toLowerCase().includes(state.query.toLowerCase()))&&(state.filter==='all'||state.filter==='unvisited'&&!isVisited(r)||state.filter==='free'&&r.admission==='free'));el.innerHTML=d.length?d.map(displayRow).join(''):'<p class="empty muted">No matching displays.</p>';}}});
document.addEventListener('change',e=>{const t=e.target;if(t.id==='omission-ack'){if(state.plan)state.plan.omissionsAccepted=t.checked;render();return}if(t.id==='maps-consent'){state.consent=t.checked;write('mapsConsent',state.consent);resetPlan();sessionGeocode.clear();state.locations.clear();render();return}if(t.id==='listfilter'){state.filter=t.value;render();return}if(t.id==='nav'){state.nav=t.value;write('nav',state.nav);return}if(t.id==='guide-setting'){state.guide=t.checked;write('guide',state.guide);return}if(t.id==='reduce-setting'){state.reduce=t.checked;write('reduce',state.reduce);document.body.classList.toggle('reduce-motion',state.reduce);return}if(t.dataset.candidate){if(t.checked)state.chosen.add(t.dataset.candidate);else{state.chosen.delete(t.dataset.candidate);state.must.delete(t.dataset.candidate)}resetPlan();render();return}switch(t.id){case 'date':selectDate(t.value);break;case 'dwell':state.dwell=Number(t.value);break;case 'unknown':state.unknown=t.checked;break;case 'exclude':state.excludeVisited=t.checked;break;case 'freeonly':state.freeOnly=t.checked;break;case 'startmode':state.startMode=t.value;break;case 'endmode':state.endMode=t.value;break;default:return}resetPlan();render()});
state.token=await loadMapConfig();
render();
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});

