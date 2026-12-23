// Mapbox GL JS is loaded only after explicit user action and consent.
let loading, map, mapNode, mapKey, mode, markers=[], generation=0, exploration=null;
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
export function unmountInteractiveMap(){generation++;exploration=null;for(const marker of markers)marker.remove();markers=[];if(map)map.remove();map=null;mapNode=null;mapKey=null;mode=null;}
function updateMarkers(sdk,m,points,onDisplay,vehicle){
 for(const marker of markers)marker.remove();markers=[];
 for(const p of points){
  const el=document.createElement(p.key||p.cluster?'button':'div');if(p.key||p.cluster)el.type='button';
  el.className='safari-map-pin'+(p.cluster?' cluster-marker':p.status==='gps'?' gps-marker':p.number?(!p.key?' terminal':''): ' bulb-marker '+p.status);
  el.setAttribute('aria-label',p.label);el.title=p.label;
  if(p.cluster){el.textContent=p.count;el.addEventListener('click',e=>{e.stopPropagation();expandCluster(m,p)});}
  else if(p.status==='gps'){const img=document.createElement('img');img.src=vehicle;img.alt='';el.append(img);}
  else if(p.number)el.textContent=p.number;
  else {const glass=document.createElement('span');glass.className='bulb-glass';glass.setAttribute('aria-hidden','true');const symbol=document.createElement('span');symbol.className='bulb-status';symbol.textContent=({favorite:'♥',visited:'✓',selected:'★',closed:'×',available:'•'})[p.status]||'•';glass.append(symbol);el.append(glass);}
  if(p.fm&&!p.number){const badge=document.createElement('span');badge.className='fm-marker';badge.textContent='FM';badge.setAttribute('aria-hidden','true');el.append(badge);}
  if(p.key)el.addEventListener('click',e=>{e.stopPropagation();onDisplay(p.key)});
  markers.push(new sdk.Marker({element:el}).setLngLat(p.coords).addTo(m));if(p.key||p.cluster){el.setAttribute('role','button');}else if(p.status==='gps'){el.setAttribute('role','img');}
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
  m.easeTo({center:p.coords,zoom:Math.min(22,Math.max(m.getZoom()+1,zoom)),duration:350});
 });
}
function syncClusters(sdk,m){
 const e=exploration;
 if(!e||m!==map||!e.ready||!m.isSourceLoaded(CLUSTER_SOURCE))return;
 const visible=visibleClusterPoints(m.querySourceFeatures(CLUSTER_SOURCE),e.points,e.revision);
 const signature=JSON.stringify(visible);
 if(signature!==e.signature){e.signature=signature;updateMarkers(sdk,m,visible,e.onDisplay,e.vehicle);}
}
function setExplorePoints(sdk,m,points,onDisplay,vehicle){
 // Older/mock SDKs without GeoJSON source support gracefully keep individual pins.
 if(typeof m.getSource!=='function'||typeof m.querySourceFeatures!=='function'||typeof m.isSourceLoaded!=='function'){
  updateMarkers(sdk,m,points,onDisplay,vehicle);return;
 }
 if(!exploration){
  const e=exploration={points,onDisplay,vehicle,revision:1,ready:false,signature:''};
  updateMarkers(sdk,m,points.filter(p=>!p.key),onDisplay,vehicle);
  m.on('load',()=>{
   if(m!==map||exploration!==e)return;
   try{
    m.addSource(CLUSTER_SOURCE,{type:'geojson',data:clusterData(e.points,e.revision),cluster:true,clusterRadius:60,clusterMaxZoom:15,clusterProperties:{revision:['max',['get','revision']]}});
    // A transparent layer keeps the source tiles active. Only accessible HTML pins are visible.
    m.addLayer({id:CLUSTER_SOURCE,source:CLUSTER_SOURCE,type:'circle',paint:{'circle-radius':1,'circle-opacity':0}});
    e.ready=true;syncClusters(sdk,m);
   }catch{e.failed=true;updateMarkers(sdk,m,e.points,e.onDisplay,e.vehicle);}
  });
  m.on('render',()=>syncClusters(sdk,m));
  m.on('moveend',()=>syncClusters(sdk,m));
 }else{
  const e=exploration;e.points=points;e.onDisplay=onDisplay;e.vehicle=vehicle;e.revision++;e.signature='';
  if(e.failed){updateMarkers(sdk,m,points,onDisplay,vehicle);return;}
  updateMarkers(sdk,m,points.filter(p=>!p.key),onDisplay,vehicle);
  if(e.ready)m.getSource(CLUSTER_SOURCE).setData(clusterData(points,e.revision));
 }
}
function setMapPoints(sdk,m,points,onDisplay,vehicle,mode){
 if(mode==='explore')setExplorePoints(sdk,m,points,onDisplay,vehicle);
 else updateMarkers(sdk,m,points,onDisplay,vehicle);
}
export async function mountInteractiveMap(container,points,token,oldNode,onDisplay,geometry=null,{mode:nextMode='review',recenter=false,remote=false,vehicle=''}={}){
 const key=JSON.stringify([points,geometry]);
 if(map&&oldNode===mapNode&&mode===nextMode&&(nextMode==='explore'||mapKey===key)){
  container.replaceWith(mapNode);map.resize();
  if(mapKey!==key){const hadGPS=markers.some(x=>x.getElement?.().classList.contains('gps-marker'));setMapPoints(window.mapboxgl,map,points,onDisplay,vehicle,nextMode);mapKey=key;if(!hadGPS&&points.some(p=>p.status==='gps')&&!recenter){const bounds=new window.mapboxgl.LngLatBounds();points.forEach(p=>bounds.extend(p.coords));map.fitBounds(bounds,{padding:45,maxZoom:15,duration:0});}}
  if(recenter){if(remote&&points.length){const bounds=new window.mapboxgl.LngLatBounds();points.forEach(p=>bounds.extend(p.coords));if(points.length>1)map.fitBounds(bounds,{padding:45,maxZoom:15,duration:0});else map.easeTo({center:points[0].coords,zoom:12,duration:0});}else{const gps=points.find(p=>p.status==='gps');if(gps)map.easeTo({center:gps.coords,zoom:Math.max(12,map.getZoom()),duration:0});}}
  return;
 }
 unmountInteractiveMap();if(!points?.length)return;const rev=generation;
 const sdk=await loadSDK();if(rev!==generation||!container.isConnected)return;
 if(!sdk?.supported())throw Error('Interactive maps not supported');
 const m=new sdk.Map({container,accessToken:token,style:'mapbox://styles/mapbox/streets-v12',center:points[0].coords,zoom:12,attributionControl:true,cooperativeGestures:true});
 map=m;mapNode=container;mapKey=key;mode=nextMode;
 m.addControl(new sdk.NavigationControl({showCompass:false}),'top-right');
 const bounds=new sdk.LngLatBounds();for(const p of points)bounds.extend(p.coords);
 setMapPoints(sdk,m,points,onDisplay,vehicle,nextMode);
 if(geometry){
  for(const c of geometry.coordinates)bounds.extend(c);
  m.on('load',()=>{if(m!==map)return;try{
   m.addSource('safari-road',{type:'geojson',data:{type:'Feature',properties:{},geometry}});
   m.addLayer({id:'safari-road-casing',type:'line',source:'safari-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':9}});
   m.addLayer({id:'safari-road-route',type:'line',source:'safari-road',layout:{'line-join':'round','line-cap':'round'},paint:{'line-color':'#276fc0','line-width':5}});
  }catch{const err=document.getElementById('maperror');if(err){err.textContent='Route line unavailable. Use the ordered stops below.';err.hidden=false;}}});
 }
 if(points.length>1)m.fitBounds(bounds,{padding:45,maxZoom:15,duration:0});
 m.on('error',()=>{if(m===map){const err=document.getElementById('maperror');if(err)err.hidden=false;}});
}
