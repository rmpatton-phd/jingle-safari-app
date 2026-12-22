import {parseCSV,columns,coordinatesOf,distanceMiles,addressOf} from './core.js?v=0.1.11';
export const CATALOG_CACHE='jingle-safari-regional-catalog-v2';
const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
export function validateRegions(value){
 if(value?.schemaVersion!==1||!Array.isArray(value.regions))throw Error('Unsupported display catalog.');
 const ids=new Set();
 return value.regions.map(r=>{
  if(typeof r.id!=='string'||!/^[a-z0-9-]+$/.test(r.id)||ids.has(r.id)||typeof r.name!=='string'||!r.name.trim()||!validPoint(r.center)||!Number.isFinite(r.coverageMiles)||r.coverageMiles<=0||r.coverageMiles>250||typeof r.file!=='string'||!/^[A-Za-z0-9_-]+\.csv$/.test(r.file))throw Error('Invalid display region.');
  ids.add(r.id);return r;
 });
}
export function nearbyRegions(regions,origin,radius=25){
 if(!validPoint(origin))return [];
 const miles=Number(radius)||25;
 return regions.map(r=>({r,d:distanceMiles(origin,r.center)})).filter(({r,d})=>d<=r.coverageMiles+miles).sort((a,b)=>a.d-b.d).map(x=>x.r);
}
export function mergeCatalogs(results){
 const ids=new Set(),addresses=new Set(),headers=new Set(columns),data=[];
 let issues=0;
 for(const result of results){
  result.headers.forEach(h=>headers.add(h));issues+=result.issues.length;
  for(const row of result.data){
   const id=row.display_id,addr=addressOf(row).trim().toLowerCase().replace(/\s+/g,' ');
   if(ids.has(id)||addresses.has(addr)){issues++;continue;}
   ids.add(id);addresses.add(addr);data.push(row);
  }
 }
 return {data,headers:[...headers],issues,missing:data.filter(r=>!coordinatesOf(r)).length};
}
// Cache public catalog only, not GPS or imported private CSV. Network-first; deleted
// files are not resurrected from cache. Cache fallback on transport/5xx errors.
export async function readCatalogFile(file,parse,{fetcher=fetch,cacheStorage=globalThis.caches}={}){
 const url=new URL(file,import.meta.url).href;
 let cache;try{cache=await cacheStorage?.open(CATALOG_CACHE)}catch{}
 let response;
 try{response=await fetcher(url,{cache:'no-cache',signal:AbortSignal.timeout(10000)});}
 catch(e){const old=await cache?.match(url);if(!old)throw e;return {value:parse(await old.text()),cached:true};}
 if(response.status>=500){const old=await cache?.match(url);if(old)return {value:parse(await old.text()),cached:true};}
 if(!response.ok)throw Error('Catalog file unavailable ('+response.status+').');
 const copy=response.clone();const value=parse(await response.text());
 try{await cache?.put(url,copy)}catch{}
 return {value,cached:false};
}
export const getRegions=options=>readCatalogFile('regions.json',text=>validateRegions(JSON.parse(text)),options);
export async function getRegionalDisplays(regions,options){
 const loaded=await Promise.allSettled(regions.map(r=>readCatalogFile(r.file,parseCSV,options)));
 const valid=loaded.filter(x=>x.status==='fulfilled').map(x=>x.value);
 if(!valid.length&&regions.length)throw Error('Nearby display files could not be loaded.');
 return {...mergeCatalogs(valid.map(x=>x.value)),cached:valid.some(x=>x.cached),failed:loaded.filter(x=>x.status==='rejected').length};
}
