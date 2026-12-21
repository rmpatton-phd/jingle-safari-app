// Mapbox GL JS is loaded only after explicit user action and consent.
let loading, map, mapNode, mapKey, generation=0;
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
export function unmountInteractiveMap(){generation++;if(map)map.remove();map=null;mapNode=null;mapKey=null;}
export async function mountInteractiveMap(container,points,token,oldNode,onDisplay,geometry=null){
 if(!points?.length)return;
 const key=JSON.stringify([points,geometry]);
 if(map&&mapKey===key&&oldNode===mapNode){container.replaceWith(mapNode);map.resize();return;}
 unmountInteractiveMap();const rev=generation;
 const sdk=await loadSDK();if(rev!==generation||!container.isConnected)return;
 if(!sdk?.supported())throw Error('Interactive maps not supported');
 const m=new sdk.Map({container,accessToken:token,style:'mapbox://styles/mapbox/streets-v12',center:points[0].coords,zoom:12,attributionControl:true,cooperativeGestures:true});
 map=m;mapNode=container;mapKey=key;
 m.addControl(new sdk.NavigationControl({showCompass:false}),'top-right');
 const bounds=new sdk.LngLatBounds();
 for(const p of points){bounds.extend(p.coords);const marker=document.createElement('button');marker.type='button';marker.className='safari-map-pin'+(!p.key?' terminal':'');marker.textContent=p.number||'✦';marker.setAttribute('aria-label',p.label);marker.title=p.label;if(p.key)marker.addEventListener('click',e=>{e.stopPropagation();onDisplay(p.key)});else marker.disabled=true;new sdk.Marker({element:marker}).setLngLat(p.coords).addTo(m);}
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

