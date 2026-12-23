export const columns = ['display_id','name','address','city','state','zip','display_type','admission','music_fm_mhz','hours_local','start_date','end_date','test_window_status','source_type','source_url','source_date','secondary_source_url','notes','checked_on','season','latitude','longitude','coordinate_source'];
export const addressOf = r => [r.address,r.city,r.state,r.zip].filter(Boolean).join(', ');
export const labelOf = r => r.name || r.address;
export function coordinatesOf(r){if(r.latitude==null||r.longitude==null||String(r.latitude).trim()===''||String(r.longitude).trim()==='')return null;const lat=Number(r.latitude),lon=Number(r.longitude);return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?[lon,lat]:null;}
export function parseCSV(input) {
  const rows=[]; let row=[],cell='',quoted=false,closed=false;
  const s=input.replace(/^\uFEFF/,'');
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(quoted){if(c==='"'){if(s[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c === '"' && cell==='' && !closed){quoted=true;continue;}
    if(c===','){row.push(cell);cell='';closed=false;continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);if(row.some(x=>x.trim()))rows.push(row);row=[];cell='';closed=false;continue;}
    if(closed||c==='"')throw Error('Invalid CSV quoting near row '+(rows.length+1));
    cell+=c;
  }
  if(quoted)throw Error('Unclosed quoted CSV field.');
  row.push(cell);if(row.some(x=>x.trim()))rows.push(row);
  if(rows.length<2)throw Error('Select a CSV with a header and at least one display.');
  const headers=rows.shift().map(h=>h.trim().toLowerCase());
  if(headers.some(h=>!h)||new Set(headers).size!==headers.length)throw Error('Empty or duplicate column names.');
  if(!headers.includes('address'))throw Error('CSV needs an address column. City and state are recommended.');
  const data=[],issues=[],ids=new Set(),addresses=new Set();
  rows.forEach((values,i)=>{
    if(values.length!==headers.length){issues.push('Row '+(i+2)+': wrong column count.');return;}
    const r=Object.fromEntries(headers.map((h,j)=>[h,values[j]])); 
    if(!r.address?.trim()){issues.push('Row '+(i+2)+': missing address.');return;}
    const k=addressOf(r).trim().toLowerCase().replace(/\s+/g,' ');
    if(addresses.has(k)){issues.push('Row '+(i+2)+': duplicate address.');return;}
    r.display_id=r.display_id?.trim()||'JS-'+hash(k);
    if(ids.has(r.display_id)){issues.push('Row '+(i+2)+': duplicate ID.');return;}
    ids.add(r.display_id);addresses.add(k);data.push(r);
  });
  if(!data.length)throw Error('No valid display rows.');
  return {data,headers:[...headers,...columns.filter(c=>!headers.includes(c))],issues};
}
export function hash(str){let n=2166136261;for(const c of str){n=Math.imul(n^c.charCodeAt(0),16777619);}return (n>>>0).toString(36);}
export function keyOf(r){return hash(String(r.display_id)+'|'+addressOf(r).toLowerCase());}
export function serializeCSV(rows,headers=columns){
  const q=x=>'"'+String(x??'').replaceAll('"','""')+'"';
  return '\uFEFF'+[headers,...rows.map(r=>headers.map(h=>r[h]))].map(r=>r.map(q).join(',')).join('\r\n')+'\r\n';
}
export function availability(r,date){
  const valid=x=>!x||(/^\d{4}-\d{2}-\d{2}$/.test(x)&&!Number.isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x);
  if(!valid(date)||!date||!valid(r.start_date)||!valid(r.end_date)||(r.start_date&&r.end_date&&r.start_date>r.end_date))return 'unknown';
  if((r.start_date&&date<r.start_date)||(r.end_date&&date>r.end_date)||r.test_window_status==='closed_before_test'&&!r.end_date)return 'closed';
  if(r.test_window_status==='recheck_specific_date'||!r.end_date)return 'unknown';
  return 'scheduled';
}
export function routeTotal(order,matrix,start,end,dwell){
  const path=[start,...order,...(end===null?[]:[end])];let drive=0;
  for(let i=1;i<path.length;i++){const v=path[i]===path[i-1]?0:matrix[path[i-1]]?.[path[i]];if(typeof v!=='number'||!Number.isFinite(v)||v<0)return {drive:Infinity,total:Infinity};drive+=v;}
  return {drive,total:drive+dwell*60*order.length};
}
export function optimize({matrix,start=0,end=0,candidates,must=[],budget,dwell}){
  if(!must.every(i=>candidates.includes(i)))return {error:'A must-see is unavailable under the selected filters.'};
  if(must.length>10)return {error:'Alpha supports up to 10 must-see stops per plan.'};
  const cost=o=>routeTotal(o,matrix,start,end,dwell).total;
  // Exact dynamic programming for mandatory stops. Then least-cost insertions, with 2-opt improvement.
  let order=[];
  if(must.length){
    const n=must.length,states=new Map();
    const edge=(a,b)=>b===null||a===b?0:typeof matrix[a]?.[b]==='number'&&Number.isFinite(matrix[a][b])&&matrix[a][b]>=0?matrix[a][b]:Infinity;
    for(let i=0;i<n;i++)states.set((1<<i)+':'+i,{cost:edge(start,must[i]),path:[must[i]]});
    for(let mask=1;mask<(1<<n);mask++)for(let j=0;j<n;j++){const prev=states.get(mask+':'+j);if(!prev||!Number.isFinite(prev.cost))continue;for(let k=0;k<n;k++){if(mask&(1<<k))continue;const m=mask|(1<<k),key=m+':'+k,c=prev.cost+edge(must[j],must[k]);if(c<(states.get(key)?.cost??Infinity))states.set(key,{cost:c,path:[...prev.path,must[k]]});}}
    let best=Infinity;for(let j=0;j<n;j++){const st=states.get(((1<<n)-1)+':'+j);if(st&&st.cost+edge(must[j],end)<best){best=st.cost+edge(must[j],end);order=st.path;}}
    if(order.length!==must.length||cost(order)>budget*60)return {error:'Must-sees do not fit within the time budget (including return and viewing), or a road leg is unavailable.'};
  }
  while(true){
    let best=null;
    for(const i of candidates){if(order.includes(i))continue;for(let j=0;j<=order.length;j++){const next=[...order.slice(0,j),i,...order.slice(j)],t=cost(next);if(t<=budget*60&&(!best||t<best.t))best={next,t};}}
    if(!best)break;order=best.next;
    let changed=true;while(changed){changed=false;outer:for(let a=0;a<order.length-1;a++)for(let b=a+1;b<order.length;b++){const next=[...order.slice(0,a),...order.slice(a,b+1).reverse(),...order.slice(b+1)];if(cost(next)+0.01<cost(order)){order=next;changed=true;break outer;}}}
  }
  if(!order.length)return {error:'No eligible display fits this time budget and route.'};
  return {order,...routeTotal(order,matrix,start,end,dwell)};
}
export const navURL=(provider,addr)=>provider==='apple'?'https://maps.apple.com/?'+new URLSearchParams({daddr:addr,dirflg:'d'}):'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination:addr,travelmode:'driving'});


export const mapLookupURL=(provider,target)=>provider==='apple'?'https://maps.apple.com/?'+new URLSearchParams({q:target}):'https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:target});


export function parseCoordinatePair(value){
 const parts=String(value??'').split(',');return parts.length===2?coordinatesOf({latitude:parts[0],longitude:parts[1]}):null;
}
export const coordinateText=coords=>coords.slice().reverse().join(',');
export function orderedRoutePoints(plan){return [0,...plan.order,...(plan.end===null?[]:[plan.end])].map(i=>plan.points[i]);}
// Provider limits are expressed as destinations per leg, including its final stop.
// Conservatively cap mobile Google links at three intermediate waypoints.
export function navigationSegments(provider,origin,destinations){
 if(!['apple','google'].includes(provider)||!destinations.length||destinations.some(v=>!v))return [];
 const limit=provider==='apple'?14:4,segments=[];
 for(let i=0;i<destinations.length;i+=limit){
  const chunk=destinations.slice(i,i+limit),source=i?destinations[i-1]:origin;
  const q=new URLSearchParams(provider==='apple'?{mode:'driving',destination:chunk.at(-1)}:{api:'1',travelmode:'driving',destination:chunk.at(-1)});
  if(source)q.set(provider==='apple'?'source':'origin',source);
  if(provider==='apple')for(const v of chunk.slice(0,-1))q.append('waypoint',v);
  else if(chunk.length>1)q.set('waypoints',chunk.slice(0,-1).join('|'));
  segments.push({url:(provider==='apple'?'https://maps.apple.com/directions?':'https://www.google.com/maps/dir/?')+q,first:i,last:i+chunk.length-1,stops:chunk.length});
 }
 return segments;
}


// Discovery uses the owner's supplied coordinates only. Distances are straight-line.
export function distanceMiles(a,b){
 const rad=Math.PI/180, dLat=(b[1]-a[1])*rad,dLon=(b[0]-a[0])*rad;
 const h=Math.sin(dLat/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dLon/2)**2;
 return 3958.7613*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
export function fmFrequency(r){const raw=String(r?.music_fm_mhz??'').trim(),n=Number(raw);return raw&&Number.isFinite(n)&&n>=87.5&&n<=108?n.toFixed(1):'';}
export const displayFilters=Object.freeze([['all','All Displays'],['fm','Displays with FM Radio'],['home','Individual Homes'],['neighborhood','Neighborhood Displays'],['favorite','Favorite Displays'],['must','Must-See Displays'],['unvisited','Unvisited Displays'],['visited','Visited Displays']]);
export function filterDisplays(rows,{favorites=new Set(),visited=new Set(),must=new Set(),fav=false,query='',filter='all',origin=null,radius='all',includeUnknownDistance=false}={}){
 const q=query.trim().toLowerCase();
 const distance=r=>coordinatesOf(r)&&origin?distanceMiles(origin,coordinatesOf(r)):Infinity;
 const matches=r=>{const k=keyOf(r),type=String(r.display_type||'').trim().toLowerCase();
  return ({all:()=>true,fm:()=>!!fmFrequency(r),home:()=>type==='residential'||(!type&&['KNX-001','KNX-002','KNX-003'].includes(r.display_id)),neighborhood:()=>type==='neighborhood',favorite:()=>favorites.has(k),must:()=>must.has(k),unvisited:()=>!visited.has(k),visited:()=>visited.has(k),free:()=>r.admission==='free'}[filter]||(()=>false))();};
 const result=rows.filter(r=>(!fav||favorites.has(keyOf(r)))&&(!q||[labelOf(r),addressOf(r)].join(' ').toLowerCase().includes(q))&&matches(r)&&(!origin||fav||radius==='all'||(includeUnknownDistance&&!coordinatesOf(r))||distance(r)<=Number(radius)));
 return origin?result.sort((a,b)=>distance(a)-distance(b)):result;
}
export function markerStatus({closed,selected,favorite,visited}){
 return closed?'closed':selected?'selected':favorite?'favorite':visited?'visited':'available';
}

// Geolocation provides meters, but the personal-testing UI displays US customary units.
export function formatAccuracy(meters){
 const feet=Number(meters)/0.3048;
 if(!Number.isFinite(feet)||feet<0)return 'unknown';
 return feet>=5280? (feet/5280).toFixed(1)+' mi':Math.round(feet)+' ft';
}

// Rotate the four-color palette itself, so all 17 bulbs change every second.
export const headerPalette=Object.freeze(['#ff5858','#ffdc62','#5bf69a','#65c8ff']);
export function headerChaseColors(elapsedMs,reduced=false){
  const n=headerPalette.length,shift=reduced?0:Math.floor(Math.max(0,elapsedMs)/1000)%n;
  return Array.from({length:17},(_,i)=>headerPalette[(i-shift+n)%n]);
}
