import {keyOf,labelOf} from './core.js?v=0.1.19';
const validCoords=c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
export function readBaseCamp(record){
 return record?.version===1&&record.source==='mapbox-permanent'&&typeof record.address==='string'&&record.address.trim()&&validCoords(record.coords)?{version:1,source:record.source,address:record.address,coords:record.coords.slice()}:null;
}
export function sameAddress(a,b){return typeof a==='string'&&typeof b==='string'&&a.trim().replace(/\s+/g,' ').toLowerCase()===b.trim().replace(/\s+/g,' ').toLowerCase();}
export function makeSafariRecord({plan,id,date,regions=[],kind='saved',outcomes=[],preferences={},estimatedMinutes=null,estimatedMiles=null,now=new Date().toISOString()}){
 if(!plan||plan.preview||!plan.order?.length)return null;
 return {version:1,id,date,recordedAt:now,kind,regions:[...regions],stops:plan.order.map((idx,i)=>({key:keyOf(plan.rows[idx]),name:labelOf(plan.rows[idx]),city:plan.rows[idx].city||'',state:plan.rows[idx].state||'',status:outcomes[i]||'remaining'})),preferences:{budget:preferences.budget,dwell:preferences.dwell,unknown:!!preferences.unknown,freeOnly:!!preferences.freeOnly,startMode:['gps','base'].includes(preferences.startMode)?preferences.startMode:'gps',endMode:['return','last','base'].includes(preferences.endMode)?preferences.endMode:'return'},estimatedMinutes:Number.isFinite(estimatedMinutes)?estimatedMinutes:null,estimatedMiles:Number.isFinite(estimatedMiles)?estimatedMiles:null};
}
export function readSafariHistory(records){return Array.isArray(records)?records.filter(r=>r?.version===1&&typeof r.id==='string'&&['saved','completed','ended'].includes(r.kind)&&typeof r.date==='string'&&Array.isArray(r.stops)&&r.stops.length&&r.stops.every(s=>typeof s.key==='string'&&typeof s.name==='string'&&['remaining','visited','skipped'].includes(s.status))&&Array.isArray(r.regions)&&r.preferences):[];}
export function upsertSafari(records,record){return record?[record,...records.filter(r=>r.id!==record.id)].slice(0,100):records;}
export function historyCounts(record){return {visited:record.stops.filter(s=>s.status==='visited').length,skipped:record.stops.filter(s=>s.status==='skipped').length,remaining:record.stops.filter(s=>s.status==='remaining').length};}

