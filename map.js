// Mapbox GL JS is loaded only after explicit user action and consent.
let loading, map, mapNode, mapKey, mode, markers=[], generation=0, exploration=null, activeCameraKey=null, exploreCamera=null, exploreMoved=false;
export const lodgePoint=(coords,number)=>({coords,status:'lodge',label:'Jingle Lodge · Base Camp'+(number?' · '+({'S':'Start','E':'End','S/E':'Start and end'})[number]:''),...(number?{number}:{})});
export function routeTerminals(p){
 const loop=p.end===0||p.startBase&&p.endBase&&p.end!=null&&p.points[0].every((v,i)=>v===p.points[p.end][i]);
 const start=p.startBase?lodgePoint(p.points[0],loop?'S/E':'S'):{coords:p.points[0],label:p.startLabel,number:loop?'S/E':'S'};
 return [start,...(!loop&&p.end!=null?[p.endBase?lodgePoint(p.points[p.end],'E'):{coords:p.points[p.end],label:p.endLabel,number:'E'}]:[])];
}
// Lodge is a device-local overlay, never a display or a remote map-fitting target.
export function fittingPoints(points,mode,remote=false){
 if(mode!=='explore')return points;
 const other=points.filter(p=>p.status!=='lodge');
 if(!other.length)return points;
 if(remote)return other;
 // Include a nearby saved home, but do not zoom out to a distant home while traveling.
 return points.filter(p=>p.status!=='lodge'||other.some(q=>Math.hypot((q.coords[0]-p.coords[0])*Math.cos(p.coords[1]*Math.PI/180),q.coords[1]-p.coords[1])<=0.5));
}
export function markerOffset(p,points){
 const near=(a,b)=>Math.abs(a[0]-b[0])<0.00015&&Math.abs(a[1]-b[1])<0.00015;
 if(p.status==='gps'&&points.some(q=>q.status==='lodge'&&near(p.coords,q.coords)))return [-25,0];
 if(p.status==='lodge'&&points.some(q=>q.status==='gps'&&near(p.coords,q.coords)))return [25,0];
 if(p.status==='lodge'&&points.some(q=>q.key&&near(p.coords,q.coords)))return [0,-25];
 return [0,0];
}
const CLUSTER_SOURCE='safari-display-clusters';
const cdn='https://api.mapbox.com/mapbox-gl-js/v3.25.0/';
function loadSDK(){
 if(window.mapboxgl)return Promise.resolve(window.mapboxgl);
 if(!loading)loading=new Promise((resolve,reject)=>{
   const css=document.createElement('link');css.rel='stylesheet';css.href=cdn+'mapbox-gl.css';document.head.append(css);
   const script=document.createElement('script');script.src=cdn+'mapbox-gl.js';script.async=true;script.referrerPolicy='strict-origin-when-cross-origin';
   const timer=setTimeout(()=>{script.remove();css.remove();loading=null;reject(Error('Map loading timed out'));},12000);
   script.onload=()=>{clearTimeout(timer);resolve(window.mapboxgl)};script.onerror=()=>{clearTimeout(timer);script.remove();css.remove();loading=null;reject(Error('Map library unavailable'))};document.head.append(script);
 });
 return loading;
}
function rememberExploreCamera(){if(mode!=='explore'||!map||!map.getCenter)return;const c=map.getCenter();const zoom=map.getZoom();if(Number.isFinite(c?.lng)&&Number.isFinite(c?.lat)&&Number.isFinite(zoom))exploreCamera={key:activeCameraKey,center:[c.lng,c.lat],zoom,moved:exploreMoved};}
export function unmountInteractiveMap(){rememberExploreCamera();generation++;exploration=null;for(const marker of markers)marker.remove();markers=[];if(map)map.remove();map=null;mapNode=null;mapKey=null;mode=null;}
function updateMarkers(sdk,m,points,onDisplay,vehicle,lodge,onLodge){
 for(const marker of markers)marker.remove();markers=[];
 for(const p of points){
  const el=document.createElement(p.key||p.cluster||p.status==='lodge'?'button':'div');if(p.key||p.cluster||p.status==='lodge')el.type='button';
  el.className='safari-map-pin'+(p.cluster?' cluster-marker':p.status==='gps'?' gps-marker':p.status==='lodge'?' lodge-marker':p.number?(!p.key?' terminal':''): ' bulb-marker '+p.status);
  el.setAttribute('aria-label',p.label);el.title=p.label;
  if(p.cluster){el.textContent=p.count;el.addEventListener('click',e=>{e.stopPropagation();expandCluster(m,p)});}
  else if(p.status==='gps'){const img=document.createElement('img');img.src=vehicle;img.alt='';el.append(img);}
  else if(p.status==='lodge'){const img=document.createElement('img');img.src=lodge;img.alt='';el.append(img);if(p.number){const tag=document.createElement('span');tag.className='lodge-terminal';tag.textContent=p.number;tag.setAttribute('aria-hidden','true');el.append(tag);}el.addEventListener('click',e=>{e.stopPropagation();onLodge?.()});}
  else if(p.number)el.textContent=p.number;
  else {const glass=document.createElement('span');glass.className='bulb-glass';glass.setAttribute('aria-hidden','true');const symbol=document.createElement('span');symbol.className='bulb-status';symbol.textContent=({favorite:'♥',visited:'✓',selected:'★',closed:'×',available:'•'})[p.status]||'•';glass.append(symbol);el.append(glass);}
  if(p.fm&&!p.number){const badge=document.createElement('span');badge.className='fm-marker';badge.textContent='FM';badge.setAttribute('aria-hidden','true');el.append(badge);}
  if(p.key)el.addEventListener('click',e=>{e.stopPropagation();onDisplay(p.key)});
  markers.push(new sdk.Marker({element:el,offset:markerOffset(p,points)}).setLngLat(p.coords).addTo(m));if(p.key||p.cluster){el.setAttribute('role','button');}else if(p.status==='gps'){el.setAttribute('role','img');}
 }
}
// Keep the existing HTML pins while letting Mapbox's GeoJSON worker cluster only
// display points. The GPS/preview origin never participates in a cluster.
export function clusterData(points,revision){
 return {type:'FeatureCollection',features:points.filter(p=>p.key).map(p=>({type:'Feature',geometry:{type:'Point',coordinates:p.coords},properties:{key:p.key,revision}}))};
}
export function visibleClusterPoints(features,points,revision){
 const byKey=new Map(points.filter(p=>p.key).map(p=>[p.key,p])),seen=new Set(),result=[];
 for(const f of features){
  const prop=f.properties||{},coords=f.geometry?.coordinates;
  if(prop.revision!==revision||!Array.isArray(coords))continue;
  if(prop.cluster){
   const id='cluster:'+prop.cluster_id;if(seen.has(id))continue;seen.add(id);
   result.push({cluster:true,id:prop.cluster_id,count:prop.point_count,coords,label:prop.point_count+' displays — zoom in',revision});
  }else if(byKey.has(prop.key)&&!seen.has('point:'+prop.key)){
   seen.add('point:'+prop.key);result.push(byKey.get(prop.key));
  }
 }
 return [...result,...points.filter(p=>!p.key)];
}
function expandCluster(m,p){
 const e=exploration,source=m.getSource(CLUSTER_SOURCE);
 if(!e||e.revision!==p.revision||!source)return;
 source.getClusterExpansionZoom(p.id,(err,zoom)=>{
  if(err||m!==map||exploration!==e||e.revision!==p.revision||!Number.isFinite(zoom))return;
  exploreMoved=true;m.easeTo({center:p.coords,zoom:Math.min(22,Math.max(m.getZoom()+1,zoom)),duration:350});
 });
}
function syncClusters(sdk,m){
 const e=exploration;
 if(!e||m!==map||!e.ready||!m.isSourceLoaded(CLUSTER_SOURCE))return;
 const visible=visibleClusterPoints(m.querySourceFeatures(CLUSTER_SOURCE),e.points,e.revision);
 const signature=JSON.stringify(visible);
 if(signature!==e.signature){e.signature=signature;updateMarkers(sdk,m,visible,e.onDisplay,e.vehicle,e.lodge,e.onLodge);}
}
function setExplorePoints(sdk,m,points,onDisplay,vehicle,lodge,onLodge){
 // Older/mock SDKs without GeoJSON source support gracefully keep individual pins.
 if(typeof m.getSource!=='function'||typeof m.querySourceFeatures!=='function'||typeof m.isSourceLoaded!=='function'){
  updateMarkers(sdk,m,points,onDisplay,vehicle,lodge,onLodge);return;
 }
 if(!exploration){
  const e=exploration={points,onDisplay,vehicle,lodge,onLodge,revision:1,ready:false,signature:''};
  updateMarkers(sdk,m,points.filter(p=>!p.key),onDisplay,vehicle,lodge,onLodge);
  m.on('load',()=>{
   if(m!==map||exploration!==e)return;
   try{
    m.addSource(CLUSTER_SOURCE,{type:'geojson',data:clusterData(e.points,e.revision),cluster:true,clusterRadius:60,clusterMaxZoom:15,clusterProperties:{revision:['max',['get','revision']]}});
    // A transparent layer keeps the source tiles active. Only accessible HTML pins are visible.
    m.addLayer({id:CLUSTER_SOURCE,source:CLUSTER_SOURCE,type:'circle',paint:{'circle-radius':1,'circle-opacity':0}});
    e.ready=true;syncClusters(sdk,m);
   }catch{e.failed=true;updateMarkers(sdk,m,e.points,e.onDisplay,e.vehicle,e.lodge,e.onLodge);}
  });
  m.on('render',()=>syncClusters(sdk,m));
  m.on('moveend',()=>syncClusters(sdk,m));
 }else{
  const e=exploration;e.points=points;e.onDisplay=onDisplay;e.vehicle=vehicle;e.lodge=lodge;e.onLodge=onLodge;e.revision++;e.signature='';
  if(e.failed){updateMarkers(sdk,m,points,onDisplay,vehicle,lodge,onLodge);return;}
  updateMarkers(sdk,m,points.filter(p=>!p.key),onDisplay,vehicle,lodge,onLodge);
  if(e.ready)m.getSource(CLUSTER_SOURCE).setData(clusterData(points,e.revision));
 }
}
function setMapPoints(sdk,m,points,onDisplay,vehicle,lodge,onLodge,mode){
 if(mode==='explore')setExplorePoints(sdk,m,points,onDisplay,vehicle,lodge,onLodge);
 else updateMarkers(sdk,m,points,onDisplay,vehicle,lodge,onLodge);
}
// Explore camera is session-local, separate from marker data and route previews.
function applyExploreIntent(sdk,m,points,remote,intent){
 if(intent==='gps'){
  const gps=points.find(p=>p.status==='gps');
  if(gps)m.easeTo({center:gps.coords,zoom:Math.max(12,m.getZoom()),duration:0});
  return;
 }
 if(intent!=='fit'||exploreMoved)return;
 const fit=fittingPoints(points,'explore',remote);
 if(fit.length>1){const b=new sdk.LngLatBounds();fit.forEach(p=>b.extend(p.coords));m.fitBounds(b,{padding:45,maxZoom:15,duration:0});}
 else if(fit.length===1)m.easeTo({center:fit[0].coords,zoom:12,duration:0});
}
export async function mountInteractiveMap(container,points,token,oldNode,onDisplay,geometry=null,{mode:nextMode='review',recenter=null,cameraKey=0,baseFocus=false,remote=false,vehicle='',lodge='',onLodge=()=>{}}={}){
 const key=JSON.stringify([points,geometry]);
 if(map&&oldNode===mapNode&&mode===nextMode&&(nextMode==='explore'?activeCameraKey===cameraKey:mapKey===key)){
  container.replaceWith(mapNode);map.resize();
  if(mapKey!==key){setMapPoints(window.mapboxgl,map,points,onDisplay,vehicle,lodge,onLodge,nextMode);mapKey=key;}
  if(nextMode==='explore'&&recenter)applyExploreIntent(window.mapboxgl,map,points,remote,recenter);
  return;
 }
 unmountInteractiveMap();
 const saved=nextMode==='explore'&&exploreCamera?.key===cameraKey?exploreCamera:null;
 if(!points?.length&&!saved)return;
 const rev=generation;
 const sdk=await loadSDK();if(rev!==generation||!container.isConnected)return;
 if(!sdk?.supported())throw Error('Interactive maps not supported');
 const camp=baseFocus&&nextMode==='explore'&&points.find(p=>p.status==='lodge');
 const fit=camp?[camp]:fittingPoints(points,nextMode,remote);
 const m=new sdk.Map({container,accessToken:token,style:'mapbox://styles/mapbox/streets-v12',center:saved?.center||fit[0].coords,zoom:saved?.zoom??12,attributionControl:true,cooperativeGestures:false});
 map=m;mapNode=container;mapKey=key;mode=nextMode;activeCameraKey=cameraKey;exploreMoved=!!saved?.moved;
 if(nextMode==='explore'){
  for(const event of ['movestart','zoomstart','dragstart','rotatestart','pitchstart'])m.on(event,e=>{if(m===map&&e?.originalEvent)exploreMoved=true;});
 }
 m.addControl(new sdk.NavigationControl({showCompass:false}),'top-right');
 const bounds=new sdk.LngLatBounds();for(const p of fit)bounds.extend(p.coords);
 setMapPoints(sdk,m,points,onDisplay,vehicle,lodge,onLodge,nextMode);
 if(geometry){
  for(const c of geometry.coordinates)bounds.extend(c);
  m.on('load',()=>{if(m!==map)return;try{
   m.addSource('safari-road',{type:'geojson',data:{type:'Feature',properties:{},geometry}});
   m.addLayer({id:'safari-road-casing',type:'line',source:'safari-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':9}});
   m.addLayer({id:'safari-road-route',type:'line',source:'safari-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#276fc0','line-width':5}});
  }catch{const err=document.getElementById('maperror');if(err){err.textContent='Route line unavailable. Use the ordered stops below.';err.hidden=false;}}});
 }
 if(nextMode==='explore'&&recenter==='gps')applyExploreIntent(sdk,m,points,remote,recenter);
 else if(!saved&&fit.length>1)m.fitBounds(bounds,{padding:45,maxZoom:15,duration:0});
 else if(nextMode==='explore'&&recenter==='fit')applyExploreIntent(sdk,m,points,remote,recenter);
 m.on('error',()=>{if(m===map){const err=document.getElementById('maperror');if(err)err.hidden=false;}});
}

// Navigation owns a stable map for the active session. GPS updates never rebuild maps.
let navMap=null,navMapGeneration=0,navNode=null,navPending=null,navMarker=null,navFollow=true,navSnapshot=null,navReady=false,navRoute=null;
const emptyRoute={type:'FeatureCollection',features:[]};
export function unmountNavigationMap(){
 navMapGeneration++;navMarker?.remove();navMap?.remove();navMap=null;navNode=null;navMarker=null;navPending=null;navReady=false;navSnapshot=null;navRoute=null;navFollow=true;
}
function navError(){const e=document.getElementById('navigation-map-error');if(e)e.hidden=false;}
export function updateNavigationMap(snapshot,{recenter=false}={}){
 navSnapshot=snapshot;if(recenter)navFollow=true;
 if(!navMap||!navReady)return;
 const m=navMap;
 try{
  if(snapshot.route!==navRoute){navRoute=snapshot.route;m.getSource('navigation-road').setData(navRoute?{type:'Feature',properties:{},geometry:navRoute.geometry}:emptyRoute);}
  if(snapshot.fix){
   navMarker.setLngLat(snapshot.fix.coords);
   if(!navMarker.getElement().isConnected)navMarker.addTo(m);
   navMarker.getElement().hidden=false;
   if(navFollow){const opts={center:snapshot.fix.coords,zoom:16.5,duration:0};if(snapshot.fix.heading!==null)opts.bearing=snapshot.fix.heading;m.easeTo(opts);}
  }else if(navMarker)navMarker.getElement().hidden=true;
 }catch{navError();}
}
export async function mountNavigationMap(container,token,oldNode,vehicle,snapshot){
 if(navNode&&oldNode===navNode&&(navMap||navPending)){
  if(container!==navNode){container.replaceWith(navNode);navMap?.resize();}updateNavigationMap(snapshot);return;
 }
 unmountNavigationMap();navNode=container;navSnapshot=snapshot;const rev=navMapGeneration;
 navPending=(async()=>{
  try{
   const sdk=await loadSDK();if(rev!==navMapGeneration||!navNode?.isConnected)return;
   if(!sdk?.supported())throw Error('Interactive maps not supported');
   const center=navSnapshot.fix?.coords||navSnapshot.route?.geometry.coordinates[0];
   // Never display a fabricated GPS location.
   if(!center){navPending=null;return;}
   const m=new sdk.Map({container:navNode,accessToken:token,style:'mapbox://styles/mapbox/navigation-night-v1',center,zoom:16.5,attributionControl:true,cooperativeGestures:true});
   navMap=m;
   const el=document.createElement('div');el.className='safari-map-pin gps-marker navigation-vehicle';el.setAttribute('aria-label','Current location');const img=document.createElement('img');img.src=vehicle;img.alt='';el.append(img);
   navMarker=new sdk.Marker({element:el});
   m.on('dragstart',()=>{navFollow=false;});
   m.on('rotatestart',e=>{if(e.originalEvent)navFollow=false;});
   m.on('load',()=>{
    if(rev!==navMapGeneration||navMap!==m)return;
    try{
     m.addSource('navigation-road',{type:'geojson',data:emptyRoute});
     m.addLayer({id:'navigation-casing',type:'line',source:'navigation-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#0c2030','line-width':12}});
     m.addLayer({id:'navigation-line',type:'line',source:'navigation-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#55b6ff','line-width':8}});
     navReady=true;updateNavigationMap(navSnapshot);
    }catch{navError();}
   });
   m.on('error',()=>{if(navMap===m)navError();});
  }catch{if(rev===navMapGeneration)navError();}
  finally{if(rev===navMapGeneration)navPending=null;}
 })();
 await navPending;
}
