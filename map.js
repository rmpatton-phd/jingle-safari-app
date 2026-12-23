// Mapbox GL JS is loaded only after explicit user action and consent.
let loading, map, mapNode, mapKey, mode, markers=[], generation=0;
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
export function unmountInteractiveMap(){generation++;for(const marker of markers)marker.remove();markers=[];if(map)map.remove();map=null;mapNode=null;mapKey=null;mode=null;}
function updateMarkers(sdk,m,points,onDisplay,vehicle){
 for(const marker of markers)marker.remove();markers=[];
 for(const p of points){
  const el=document.createElement(p.key?'button':'div');if(p.key)el.type='button';
  el.className='safari-map-pin'+(p.status==='gps'?' gps-marker':p.number?(!p.key?' terminal':''): ' bulb-marker '+p.status);
  el.setAttribute('aria-label',p.label);el.title=p.label;
  if(p.status==='gps'){const img=document.createElement('img');img.src=vehicle;img.alt='';el.append(img);}
  else if(p.number)el.textContent=p.number;
  else {const glass=document.createElement('span');glass.className='bulb-glass';glass.setAttribute('aria-hidden','true');const symbol=document.createElement('span');symbol.className='bulb-status';symbol.textContent=({favorite:'♥',visited:'✓',selected:'★',closed:'×',available:'•'})[p.status]||'•';glass.append(symbol);el.append(glass);}
  if(p.fm&&!p.number){const badge=document.createElement('span');badge.className='fm-marker';badge.textContent='FM';badge.setAttribute('aria-hidden','true');el.append(badge);}
  if(p.key)el.addEventListener('click',e=>{e.stopPropagation();onDisplay(p.key)});
  markers.push(new sdk.Marker({element:el}).setLngLat(p.coords).addTo(m));if(p.key){el.setAttribute('role','button');}else if(p.status==='gps'){el.setAttribute('role','img');}
 }
}
export async function mountInteractiveMap(container,points,token,oldNode,onDisplay,geometry=null,{mode:nextMode='review',recenter=false,remote=false,vehicle=''}={}){
 const key=JSON.stringify([points,geometry]);
 if(map&&oldNode===mapNode&&mode===nextMode&&(nextMode==='explore'||mapKey===key)){
  container.replaceWith(mapNode);map.resize();
  if(mapKey!==key){const hadGPS=markers.some(x=>x.getElement?.().classList.contains('gps-marker'));updateMarkers(window.mapboxgl,map,points,onDisplay,vehicle);mapKey=key;if(!hadGPS&&points.some(p=>p.status==='gps')&&!recenter){const bounds=new window.mapboxgl.LngLatBounds();points.forEach(p=>bounds.extend(p.coords));map.fitBounds(bounds,{padding:45,maxZoom:15,duration:0});}}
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
 updateMarkers(sdk,m,points,onDisplay,vehicle);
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
