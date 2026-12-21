const base='https://api.mapbox.com';
async function request(path,params,fetcher=fetch){
  const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),25000);
  try{const response=await fetcher(base+path+'?'+new URLSearchParams(params),{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error('Mapbox request failed ('+response.status+'). Check token, allowed URLs, quotas and connectivity.');return await response.json();}
  finally{clearTimeout(timeout);}
}
// Normalize common street suffixes and directional spellings, without conflating different street names.
const aliases={street:'st',drive:'dr',lane:'ln',road:'rd',avenue:'ave',court:'ct',circle:'cir',boulevard:'blvd',place:'pl',terrace:'ter',way:'way',parkway:'pkwy',north:'n',south:'s',east:'e',west:'w',trail:'trl'};
export const normalizeAddressPart=v=>String(v??'').toLowerCase().replace(/[.]/g,'').trim().split(/\s+/).map(w=>aliases[w]||w).join(' ');
const numberStreet=v=>{const m=String(v??'').trim().match(/^(\d+[a-z]?)\s+(.+)$/i);return m?{number:m[1].toLowerCase(),street:normalizeAddressPart(m[2])}:null;};
const validCoords=c=>Array.isArray(c)&&c.length>=2&&c.slice(0,2).every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=90;
export class AddressMatchError extends Error{
 constructor(candidates=[]){super(candidates.length?'No sufficiently precise address match. Review possible matches.':'No sufficiently precise address match. Check the address or enter verified coordinates.');this.name='AddressMatchError';this.candidates=candidates;}
}
export function assessAddress(feature,record){
 const p=feature?.properties||{},c=feature?.geometry?.coordinates,m=p.match_code||{};
 if(!validCoords(c)||p.feature_type!=='address')return null;
 const input=numberStreet(record.address),actual=numberStreet(p.name||p.full_address?.split(',')[0]);
 const sameNumber=input&&actual&&input.number===actual.number;
 const sameStreet=sameNumber&&input.street===actual.street;
 const explicitMatch=m.address_number==='matched'&&m.street==='matched';
 const region=p.context?.region?.region_code||p.context?.region?.name||'';
 const wrongRegion=m.region==='unmatched'||(region&&record.state&&normalizeAddressPart(region)!==normalizeAddressPart(record.state)&&String(p.context?.region?.region_code_full||'').toUpperCase()!=='US-'+String(record.state).toUpperCase());
 // Never suggest coordinates from a different region or a different known house number.
 if(wrongRegion||(input&&actual&&!sameNumber)||m.address_number==='unmatched')return null;
 const label=p.full_address||[p.name,p.place_formatted].filter(Boolean).join(', ')||record.address;
 const result={coords:c.slice(0,2),label,confidence:m.confidence||'unknown',accuracy:p.coordinates?.accuracy||'unknown'};
 const localityConflict=m.place==='unmatched'||m.postcode==='unmatched'||m.locality==='unmatched';
 const exactOrHigh=['exact','high'].includes(m.confidence);
 const match=(sameStreet||(!actual&&explicitMatch))&&m.street!=='unmatched';
 // Medium confidence can be safe when actual number and street agree and no supplied locality conflicts.
 const accuracyOk=!['street','intersection','approximate'].includes(result.accuracy);
 if(accuracyOk&&!localityConflict&&match&&(exactOrHigh||m.confidence==='medium'))return {...result,accepted:true,quality:m.confidence==='medium'||m.address_number==='plausible'||result.accuracy==='interpolated'?'Estimated address match':'Address matched'};
 // Candidate must have the same house number (or provider matched number); explicit owner confirmation only.
 if(sameNumber||m.address_number==='matched')return {...result,accepted:false,quality:'Needs confirmation'};
 return null;
}
export async function geocode(address,token,{strict=true,record,fetcher=fetch}={}){
 const common={access_token:token,autocomplete:'false',permanent:'false',country:'US',limit:strict?'5':'1',...(strict?{types:'address'}:{})};
 const query=String(address).trim().replace(/\s+/g,' ');
 if(!strict||!record){
   const j=await request('/search/geocode/v6/forward',{...common,q:query},fetcher);
   const f=j.features?.[0],p=f?.properties||{},c=f?.geometry?.coordinates;
   if(!validCoords(c)||['low','medium'].includes(p.match_code?.confidence)||strict&&p.feature_type!=='address')throw new AddressMatchError();
   return {coords:c.slice(0,2),label:p.full_address||p.name||address,quality:'Address matched'};
 }
 const candidates=[];
 const inspect=j=>{for(const f of j.features||[]){const result=assessAddress(f,record);if(result&&!candidates.some(x=>x.label===result.label&&x.coords.join()===result.coords.join()))candidates.push(result);}return candidates.find(x=>x.accepted);};
 let match=inspect(await request('/search/geocode/v6/forward',{...common,q:query},fetcher));
 if(match)return match;
 // One bounded structured retry. Retain locality and ZIP; never broaden silently to a different city.
 const fields={address_line1:String(record.address).trim().replace(/\s+/g,' '),place:String(record.city||'').trim(),region:String(record.state||'').trim(),postcode:String(record.zip||'').trim()};
 for(const k of Object.keys(fields))if(!fields[k])delete fields[k];
 match=inspect(await request('/search/geocode/v6/forward',{...common,...fields},fetcher));
 if(match)return match;
 throw new AddressMatchError(candidates.slice(0,5));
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


// Convert an explicitly reviewed temporary candidate into a single storage-authorized
// permanent lookup. Never export the temporary coordinate itself.
export function distanceMeters(a,b){
 const rad=Math.PI/180,lat1=a[1]*rad,lat2=b[1]*rad;
 const h=Math.sin((lat2-lat1)/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin((b[0]-a[0])*rad/2)**2;
 return 6371000*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export async function permanentReviewedLocation(address,record,candidate,token,fetcher=fetch){
 if(!validCoords(candidate?.coords)||!candidate.label||!['rooftop','parcel','point','interpolated'].includes(candidate.accuracy))throw Error('Review a precise address match first.');
 const j=await request('/search/geocode/v6/forward',{access_token:token,autocomplete:'false',permanent:'true',country:'US',types:'address',limit:'5',q:String(address).trim().replace(/\s+/g,' ')},fetcher);
 const matches=(j.features||[]).map(f=>assessAddress(f,record)).filter(v=>v&&['rooftop','parcel','point','interpolated'].includes(v.accuracy)&&normalizeAddressPart(v.label)===normalizeAddressPart(candidate.label)&&distanceMeters(v.coords,candidate.coords)<=25);
 if(matches.length!==1)throw Error('Permanent lookup did not reproduce the reviewed pin uniquely. Nothing saved. Use the session-only option or enter independently sourced coordinates.');
 return matches[0].coords;
}
