const base='https://api.mapbox.com';
async function request(path,params,fetcher=fetch,signal){
  const controller=new AbortController();const abort=()=>controller.abort();if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});const timeout=setTimeout(abort,25000);
  try{const response=await fetcher(base+path+'?'+new URLSearchParams(params),{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Mapbox request failed ('+response.status+'). Check token, allowed URLs, quotas and connectivity.');return await response.json();}
  finally{clearTimeout(timeout);signal?.removeEventListener("abort",abort);}
}
const validCoords=c=>Array.isArray(c)&&c.length===2&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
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

// Only owner-supplied coordinates or device GPS are sent. No geocoding endpoint.
export async function roadDirections(points,token,fetcher=fetch){
 if(points.length<2||points.length>25||!points.every(validCoords))throw Error('Directions require 2–25 valid coordinates.');
 const j=await request('/directions/v5/mapbox/driving/'+points.map(p=>p.join(',')).join(';'),{access_token:token,overview:'full',geometries:'geojson',steps:'false'},fetcher);
 const r=j.routes?.[0],validNumber=n=>Number.isFinite(n)&&n>=0;
 if(j.code!=='Ok'||!r||r.geometry?.type!=='LineString'||!Array.isArray(r.geometry.coordinates)||r.geometry.coordinates.length<2||!r.geometry.coordinates?.every(validCoords)||!validNumber(r.duration)||!validNumber(r.distance)||r.legs?.length!==points.length-1||!r.legs.every(l=>validNumber(l.duration)&&validNumber(l.distance)))throw Error('Road route unavailable or incomplete.');
 return {geometry:r.geometry,duration:r.duration,distance:r.distance,legs:r.legs.map(l=>({duration:l.duration,distance:l.distance}))};
}

// Search Box sessions are temporary. Never persist provider results or coordinates.
export async function suggestAddress(query,session,token,fetcher=fetch,{addressesOnly=false,places=false}={}){
 const q=String(query).trim();if(q.length<3||!session) return [];
 const j=await request('/search/searchbox/v1/suggest',{q,session_token:session,access_token:token,country:'US',language:'en',types:addressesOnly?'address':places?'address,poi,place,postcode,locality':'address,poi',limit:'5'},fetcher);
 return (j.suggestions||[]).filter(x=>typeof x.mapbox_id==='string'&&x.mapbox_id&&typeof x.name==='string').map(x=>({id:x.mapbox_id,label:x.full_address||[x.name,x.place_formatted].filter(Boolean).join(', ')}));
}
export async function retrieveAddress(id,session,token,fetcher=fetch){
 if(!id||!session)throw Error('Choose an address suggestion.');
 const j=await request('/search/searchbox/v1/retrieve/'+encodeURIComponent(id),{session_token:session,access_token:token},fetcher),f=j.features?.[0],p=f?.properties,coords=f?.geometry?.coordinates;
 if(!validCoords(coords)||!p)throw Error('Address location unavailable. Try another match.');
 return {coords,label:p.full_address||[p.name,p.place_formatted].filter(Boolean).join(', ')};
}

// Paid permanent lookup only after an explicit selection of a Base Camp address.
export async function permanentAddress(address,token,fetcher=fetch){
 const q=String(address).trim();if(q.length<8)throw Error('Enter the complete street address, city and state.');
 const j=await request('/search/geocode/v6/forward',{q,access_token:token,permanent:'true',autocomplete:'false',country:'US',types:'address',limit:'3'},fetcher);
 const match=f=>{const p=f?.properties,m=p?.match_code,c=p?.coordinates;return p?.feature_type==='address'&&validCoords(f.geometry?.coordinates)&&['exact','high'].includes(m?.confidence)&&m?.address_number==='matched'&&m?.street==='matched'&&['matched','inferred'].includes(m?.region)&&['matched','inferred'].includes(m?.place)&&['rooftop','parcel','point'].includes(c?.accuracy);};
 const found=(j.features||[]).filter(match);if(found.length!==1)throw Error('No unique precise address match. Check the house number, street, city and state.');
 const p=found[0].properties,label=p.full_address||[p.name,p.place_formatted].filter(Boolean).join(', ');if(!label)throw Error('Address unavailable.');return {label,coords:found[0].geometry.coordinates};
}


// Navigation is opt-in, separate from the legacy geometry-only planning contract.
// Plain text announcements are passed to the local speech engine; no SSML or remote TTS.
export async function navigationDirections(points,token,fetcher=fetch,signal){
 if(points.length<2||points.length>25||!points.every(validCoords))throw Error('Directions require 2–25 valid coordinates.');
 const j=await request('/directions/v5/mapbox/driving/'+points.map(p=>p.join(',')).join(';'),{access_token:token,overview:'full',geometries:'geojson',steps:'true',banner_instructions:'true',voice_instructions:'true',voice_units:'imperial',language:'en'},fetcher,signal);
 const r=j.routes?.[0],num=n=>Number.isFinite(n)&&n>=0,geo=(g,min=1)=>g?.type==='LineString'&&Array.isArray(g.coordinates)&&g.coordinates.length>=min&&g.coordinates.every(validCoords);
 if(j.code!=='Ok'||!r||!geo(r.geometry,2)||!num(r.duration)||!num(r.distance)||r.legs?.length!==points.length-1)throw Error('Navigation route unavailable or incomplete.');
 const legs=r.legs.map(l=>{
  if(!num(l.distance)||!num(l.duration)||!Array.isArray(l.steps)||l.steps.length<2||l.steps.at(-1)?.maneuver?.type!=='arrive')throw Error('Navigation maneuvers unavailable.');
  const steps=l.steps.map(s=>{
   const m=s.maneuver;
   if(!geo(s.geometry)||!num(s.distance)||!num(s.duration)||!m||!validCoords(m.location)||typeof m.instruction!=='string'||!m.instruction||typeof m.type!=='string'||s.distance>0&&s.geometry.coordinates.length<2)throw Error('Navigation maneuver incomplete.');
   const voiceInstructions=Array.isArray(s.voiceInstructions)?s.voiceInstructions.filter(v=>num(v.distanceAlongGeometry)&&typeof v.announcement==='string'&&v.announcement.trim()).map(v=>({distanceAlongGeometry:v.distanceAlongGeometry,announcement:v.announcement.slice(0,500)})):[];
   return {distance:s.distance,duration:s.duration,geometry:s.geometry,maneuver:{location:m.location,type:m.type,modifier:m.modifier,instruction:m.instruction.slice(0,500)},voiceInstructions};
  });
  return {distance:l.distance,duration:l.duration,steps};
 });
 return {geometry:r.geometry,distance:r.distance,duration:r.duration,legs};
}
