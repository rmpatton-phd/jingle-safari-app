const base='https://api.mapbox.com';
async function request(path,params,fetcher=fetch){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
  try{const response=await fetcher(base+path+'?'+new URLSearchParams(params),{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Mapbox request failed ('+response.status+'). Check token, allowed URLs, quotas and connectivity.');return await response.json();}
  finally{clearTimeout(timeout);}
}
export async function geocode(address,token,{strict=true,fetcher=fetch}={}){
  const j=await request('/search/geocode/v6/forward',{q:address,access_token:token,autocomplete:'false',permanent:'false',country:'US',limit:'1',...(strict?{types:'address'}:{})},fetcher);
  const f=j.features?.[0];const coords=f?.geometry?.coordinates;const score=f?.properties?.match_code?.confidence;
  if(!coords||coords.length<2||!coords.every(Number.isFinite)||Math.abs(coords[0])>180||Math.abs(coords[1])>90||['low','medium'].includes(score)||strict&&f.properties?.feature_type!=='address')throw Error('No sufficiently precise address match. Check the address.');
  return {coords:coords.slice(0,2),label:f.properties?.full_address||f.properties?.name||address};
}
export async function roadMatrix(points,token,fetcher=fetch){
  if(points.length<2||points.length>25)throw Error('Matrix accepts 2–25 coordinates.');
  const coords=points.map(p=>p.join(',')).join(';');
  const j=await request('/directions-matrix/v1/mapbox/driving/'+coords,{access_token:token,annotations:'duration,distance'},fetcher);
  if(j.code!=='Ok'||j.durations?.length!==points.length||j.durations.some(row=>row.length!==points.length)||j.distances?.length!==points.length||j.distances.some(row=>row.length!==points.length))throw Error('Road matrix was incomplete.');
  return {durations:j.durations,distances:j.distances};
}
export function staticMap(points,token,numbered=false){
  if(!points.length)return '';
  const pins=points.slice(0,25).map((p,i)=>'pin-s'+(numbered&&i<10?'-'+(i===0?'s':i):'')+'+'+(i===0&&numbered?'166fbe':'b42d35')+'('+p.map(x=>x.toFixed(5)).join(',')+')').join(',');
  return base+'/styles/v1/mapbox/streets-v12/static/'+pins+'/auto/640x330?'+new URLSearchParams({access_token:token,padding:'35',attribution:'true',logo:'true'});
}

export function validPublicToken(value){return typeof value==='string'&&/^pk\.[A-Za-z0-9._-]+$/.test(value);}
export async function loadMapConfig(fetcher=fetch){
  try{const r=await fetcher('./map-config.json',{cache:'no-store',signal:AbortSignal.timeout(6000)});if(!r.ok)return '';const c=await r.json();return validPublicToken(c.mapboxPublicToken)?c.mapboxPublicToken:'';}catch{return '';}
}
// Temporary geocoding results are held only in the current JS session, never exported or persisted.
export function createSessionGeocoder(lookup=geocode){
 const cache=new Map();
 const locate=async(address,token,options={})=>{const key=JSON.stringify([address,options.strict!==false,token]);if(cache.has(key))return cache.get(key);const value=await lookup(address,token,options);cache.set(key,value);return value;};
 locate.clear=()=>cache.clear();return locate;
}

