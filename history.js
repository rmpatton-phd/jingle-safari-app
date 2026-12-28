import {keyOf,labelOf,availability} from './core.js?v=0.1.30';
const validCoords=c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
export function readBaseCamp(record){
 return record?.version===1&&record.source==='mapbox-permanent'&&typeof record.address==='string'&&record.address.trim()&&validCoords(record.coords)?{version:1,source:record.source,address:record.address,coords:record.coords.slice()}:null;
}
export function sameAddress(a,b){return typeof a==='string'&&typeof b==='string'&&a.trim().replace(/\s+/g,' ').toLowerCase()===b.trim().replace(/\s+/g,' ').toLowerCase();}
export const safariCities=h=>[...new Set(h.stops.map(s=>[s.city,s.state].filter(Boolean).join(', ')).filter(Boolean))].join(' · ')||'Christmas lights';
export const safariName=h=>String(h.name||'').trim()||safariCities(h)+' Safari';
export function makeSafariRecord({plan,id,date,regions=[],kind='saved',outcomes=[],preferences={},estimatedMinutes=null,estimatedMiles=null,now=new Date().toISOString(),name='',favorite=false,savedId=null,previous=null,startedAt=null,startTimeZone=null,timeZone=deviceZone()}){
 if(!plan||(!plan.order?.length)||plan.preview&&kind!=='saved')return null;
 return {version:3,id,date,recordedAt:now,...(kind==='saved'?{createdAt:previous?previous.createdAt||null:now,updatedAt:now,createdTimeZone:previous?(previous.createdTimeZone||previous.savedTimeZone||null):validZone(timeZone),savedTimeZone:validZone(timeZone)}:{startedAt:validTimestamp(startedAt)?startedAt:null,endedAt:now,startTimeZone:validZone(startTimeZone),endTimeZone:validZone(timeZone),elapsedSeconds:elapsedSeconds(startedAt,now)}),kind,name:String(name).trim().slice(0,100),favorite:!!favorite,savedId:kind==='saved'?null:savedId,regions:[...regions],stops:plan.order.map((idx,i)=>({key:keyOf(plan.rows[idx]),name:labelOf(plan.rows[idx]),city:plan.rows[idx].city||'',state:plan.rows[idx].state||'',schedule:availability(plan.rows[idx],date),status:kind==='saved'?'remaining':outcomes[i]||'remaining'})),preferences:{budget:preferences.budget,dwell:preferences.dwell,unknown:!!preferences.unknown,freeOnly:!!preferences.freeOnly,startMode:['gps','base','custom','exploration'].includes(preferences.startMode)?preferences.startMode:'gps',endMode:['return','last','base','custom'].includes(preferences.endMode)?preferences.endMode:'return',startQuery:preferences.startMode==='custom'?String(preferences.start||'').slice(0,300):'',endQuery:preferences.endMode==='custom'?String(preferences.end||'').slice(0,300):'',regionChoice:preferences.regionChoice==='custom'?'':String(preferences.regionChoice||''),remote:!!plan.preview||preferences.startMode==='exploration'},estimatedMinutes:Number.isFinite(estimatedMinutes)?estimatedMinutes:null,estimatedMiles:Number.isFinite(estimatedMiles)?estimatedMiles:null};
}
export function readSafariHistory(records){return Array.isArray(records)?records.filter(r=>r&&[1,2,3].includes(r.version)&&typeof r.id==='string'&&['saved','completed','ended'].includes(r.kind)&&typeof r.date==='string'&&Array.isArray(r.stops)&&r.stops.length&&r.stops.every(s=>typeof s.key==='string'&&typeof s.name==='string'&&['remaining','visited','skipped'].includes(s.status))&&Array.isArray(r.regions)&&r.preferences):[];}
export function upsertSafari(records,record){return record?[record,...records.filter(r=>r.id!==record.id)]:records;}
export function duplicateSafari(record,id,now=new Date().toISOString(),timeZone=deviceZone()){
 const {startedAt,endedAt,startTimeZone,endTimeZone,elapsedSeconds,...rest}=record;
 return {...rest,version:3,id,kind:'saved',savedId:null,name:(safariName(record).slice(0,93)+' (copy)').slice(0,100),favorite:false,recordedAt:now,createdAt:now,updatedAt:now,createdTimeZone:validZone(timeZone),savedTimeZone:validZone(timeZone),stops:record.stops.map(s=>({...s,status:'remaining'})),preferences:{...record.preferences},regions:[...record.regions]};
}
export const deviceZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone;
export function validZone(zone){try{if(typeof zone!=='string'||!zone)return null;new Intl.DateTimeFormat('en-US',{timeZone:zone});return zone;}catch{return null;}}
export function validTimestamp(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value));}
export function elapsedSeconds(start,end){if(!validTimestamp(start)||!validTimestamp(end)||Date.parse(end)<Date.parse(start))return null;return Math.floor((Date.parse(end)-Date.parse(start))/1000);}
export function historyTiming(record){
 const end=validTimestamp(record.endedAt)?record.endedAt:validTimestamp(record.recordedAt)?record.recordedAt:null;
 const start=validTimestamp(record.startedAt)&&end&&Date.parse(record.startedAt)<=Date.parse(end)?record.startedAt:null;
 return {start,end,startZone:validZone(record.startTimeZone),endZone:validZone(record.endTimeZone),elapsed:elapsedSeconds(start,end)};
}
// Saved plans use creation time; history uses actual trip end time.
export function savedSafariTiming(record){
 if(validTimestamp(record.createdAt))return {stamp:record.createdAt,zone:validZone(record.createdTimeZone),label:'Saved'};
 if(validTimestamp(record.updatedAt))return {stamp:record.updatedAt,zone:validZone(record.savedTimeZone),label:'Last updated'};
 if(validTimestamp(record.recordedAt))return {stamp:record.recordedAt,zone:validZone(record.savedTimeZone),label:'Saved record ·'};
 return {stamp:null,zone:null,label:null};
}
export function sortSavedSafaris(records){
 const stamp=r=>{const t=savedSafariTiming(r).stamp;return t?Date.parse(t):-Infinity;};
 return [...records].sort((a,b)=>{const x=stamp(a),y=stamp(b);return x===y?0:y>x?1:-1;});
}
export function sortTripHistory(records){return [...records].sort((a,b)=>{const stamp=r=>Date.parse(historyTiming(r).end||r.date)||0;return stamp(b)-stamp(a);});}
export function formatTripStamp(value,zone,{date=false,seconds=false}={}){
 if(!validTimestamp(value))return null;
 const z=validZone(zone);return new Intl.DateTimeFormat('en-US',{...(z?{timeZone:z}:{}),...(date?{month:'short',day:'numeric',year:'numeric'}:{}),hour:'numeric',minute:'2-digit',...(seconds?{second:'2-digit'}:{}),hour12:true,timeZoneName:'short'}).format(new Date(value));
}
export function tripLocalDate(value,zone){
 if(!validTimestamp(value))return null;
 return new Intl.DateTimeFormat('en-US',{...(validZone(zone)?{timeZone:zone}:{}),year:'numeric',month:'long',day:'numeric'}).format(new Date(value));
}
export function historyCounts(record){return {visited:record.stops.filter(s=>s.status==='visited').length,skipped:record.stops.filter(s=>s.status==='skipped').length,remaining:record.stops.filter(s=>s.status==='remaining').length};}


// A favorite is a flag on the original plan or trip, not a duplicate record.
export function sortFavoriteSafaris(records){
 const stamp=r=>Date.parse((r.kind==='saved'?savedSafariTiming(r).stamp:historyTiming(r).end)||r.date)||0;
 return records.filter(r=>r.favorite===true).sort((a,b)=>stamp(b)-stamp(a));
}
