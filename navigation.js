// Provider-neutral, foreground-only navigation. All position/route state is ephemeral.
const R=6371008.8,rad=Math.PI/180;
export const validPoint=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
export function metres(a,b){
 const x=(b[0]-a[0])*rad*Math.cos((a[1]+b[1])*rad/2),y=(b[1]-a[1])*rad;
 return R*Math.hypot(x,y);
}
function project(p,a,b){
 const lngScale=R*rad*Math.cos(p[1]*rad),latScale=R*rad, ax=(a[0]-p[0])*lngScale,ay=(a[1]-p[1])*latScale,bx=(b[0]-a[0])*lngScale,by=(b[1]-a[1])*latScale;
 const d=bx*bx+by*by,t=d?Math.max(0,Math.min(1,-(ax*bx+ay*by)/d)):0;
 return {t,error:Math.hypot(ax+t*bx,ay+t*by)};
}
export function normalizeFix(p,now=Date.now()){
 const c=p?.coords,coords=[c?.longitude,c?.latitude],time=p?.timestamp;
 if(!validPoint(coords)||!Number.isFinite(time)||time>now+1000||now-time>12000||!Number.isFinite(c?.accuracy)||c.accuracy<0||c.accuracy>45)return null;
 return {coords,time,accuracy:c.accuracy,heading:Number.isFinite(c.heading)&&c.heading>=0&&c.heading<360&&Number.isFinite(c.speed)&&c.speed>=2?c.heading:null,speed:Number.isFinite(c.speed)&&c.speed>=0?c.speed:null};
}
export function formatNavDistance(m){
 if(!Number.isFinite(m))return '—';
 if(m>=804.672)return (m/1609.344).toFixed(1)+' mi';
 return Math.max(0,Math.round(m*3.28084/25)*25)+' ft';
}
export function maneuverSymbol(type,modifier){
 if(type==='arrive')return '●';
 if(type==='roundabout'||type==='rotary'||type==='roundabout turn'||type==='exit roundabout'||type==='exit rotary')return '⟳';
 if(modifier==='uturn')return '↶';
 if(modifier==='slight right')return '↗';
 if(modifier==='slight left')return '↖';
 if(modifier?.includes('right'))return '↱';
 if(modifier?.includes('left'))return '↰';
 return '↑';
}
// Legs are made of validated maneuver-bearing steps, in provider order. Project
// onto nearby route segments; never jump ahead across a loop or onto a future leg.
export function prepareLeg(leg,target){
 let total=0;const segments=[],steps=[];
 for(const step of leg.steps){
  const coords=step.geometry.coordinates,start=total;
  let length=0;for(let i=1;i<coords.length;i++)length+=metres(coords[i-1],coords[i]);
  if(step.distance>0&&length===0)throw Error('Route step geometry is incomplete.');
  const scale=length>0?step.distance/length:0;
  for(let i=1;i<coords.length;i++){
   const len=metres(coords[i-1],coords[i])*scale;
   if(len>0)segments.push({a:coords[i-1],b:coords[i],start:total,len});
   total+=len;
  }
  steps.push({...step,start,end:total});
 }
 const end=steps.at(-1).maneuver.location;
 if(!validPoint(end)||!validPoint(target)||metres(end,target)>150)throw Error('The road endpoint is too far from the display. Check the destination in your maps app.');
 if(!segments.length&&total!==0)throw Error('Route geometry is incomplete.');
 return {segments,steps,total,end,target,duration:leg.duration};
}
export function locateOnLeg(leg,fix,prior=null){
 const max=prior?prior.progress+Math.max(100,Math.min(1200,(fix.time-prior.time)/1000*45+80)):120;
 const min=prior?Math.max(0,prior.progress-45):0;
 let best=null;
 for(const s of leg.segments){
  if(s.start+s.len<min||s.start>max)continue;
  const p=project(fix.coords,s.a,s.b),along=s.start+s.len*p.t;
  if(along<min||along>max)continue;
  if(!best||p.error<best.error-2||(Math.abs(p.error-best.error)<=2&&along<best.progress))best={progress:along,error:p.error};
 }
 if(!best&&leg.total===0)best={progress:0,error:metres(fix.coords,leg.end)};
 if(!best||best.error>Math.max(45,fix.accuracy*1.5))return null;
 return {progress:Math.max(prior?.progress||0,best.progress),time:fix.time};
}
export function legGuidance(leg,progress){
 const found=leg.steps.findIndex(s=>s.end>progress+4),stepIndex=found<0?leg.steps.length-1:found;
 const step=leg.steps[stepIndex],next=leg.steps[Math.min(stepIndex+1,leg.steps.length-1)];
 const remaining=Math.max(0,leg.total-progress);
 const maneuver=remaining<=4?leg.steps.at(-1).maneuver:next.maneuver;
 const nextDistance=remaining<=4?0:Math.max(0,step.end-progress);
 // Remaining ETA is derived from remaining step distances and durations, not GPS speed.
 const seconds=leg.steps.reduce((sum,s)=>sum+(s.end>s.start?s.duration*Math.max(0,Math.min(1,(s.end-progress)/(s.end-s.start))):0),0);
 return {stepIndex,maneuver,step,remaining,seconds,nextDistance};
}
export function remainingPoints(plan,index,origin){
 if(!validPoint(origin)||!plan?.points)return [];
 const rest=plan.order.slice(index).map(i=>plan.points[i]);
 if(plan.end!==null)rest.push(plan.points[plan.end]);
 return rest.every(validPoint)?[origin,...rest]:[];
}
export function createNavigationSession({requestRoute,onChange=()=>{},onSpeak=()=>{},now=()=>Date.now(),autoLimit=3,follow=false}){
 let active=true,sequence=0,route=null,legs=[],legIndex=0,targets=[],fix=null,prior=null,off=[],near=0,lastTime=-Infinity,attempts=0,lastRequest=-Infinity,pending=false,spoken=new Set(),fmSpoken=false,snapshot={status:'locating'};
 const emit=(status,extra={})=>{snapshot={status,fix,route,legIndex,attempts,...extra};onChange(snapshot);};
 const resetLeg=()=>{prior=null;off=[];near=0;spoken.clear();fmSpoken=false;};
 function invalidate(status){sequence++;pending=false;route=null;legs=[];resetLeg();emit(status);}
 async function calculate(pos,{automatic=false}={}){
  if(!active||pending||!pos||!targets.length)return;
  if(follow){
   const distance=metres(pos.coords,targets[0]);
   near=distance<=Math.max(30,Math.min(55,pos.accuracy+15))?near+1:0;
   emit(near>=2?'arrived':'following',{distance});
   return;
  }
  if(automatic){if(attempts>=autoLimit||now()-lastRequest<30000){emit('off-route',{message:'Route uncertain. Retry or use Apple/Google Maps when parked.'});return;}attempts++;}
  pending=true;const id=++sequence;lastRequest=now();route=null;legs=[];resetLeg();emit('routing');
  try{
   const result=await requestRoute([pos.coords,...targets]);
   if(!active||id!==sequence)return;
   if(result.legs?.length!==targets.length)throw Error('Route legs do not match the itinerary.');
   legs=result.legs.map((l,i)=>prepareLeg(l,targets[i]));route=result;legIndex=0;pending=false;
   if(!fix||now()-fix.time>12000){emit('gps-lost');return;}
   processFix(fix);
  }catch(e){if(active&&id===sequence){pending=false;route=null;legs=[];emit('error',{message:e.message||'Navigation route unavailable.'});}}
 }
 function processFix(p){
  if(!active||!route||pending)return;
  const leg=legs[legIndex];if(!leg)return;
  if(snapshot.status==='arrived'){emit('arrived',{remaining:0,seconds:0});return;}
  const progress=locateOnLeg(leg,p,prior);
  if(!progress){
   near=0;off.push(p.time);if(off.length>3)off.splice(1,1);
   emit('off-route',{message:'Checking route…'});
   if(off.length>=3&&off.at(-1)-off[0]>=4000&&now()-lastRequest>=30000&&attempts<autoLimit)void calculate(p,{automatic:true});
   return;
  }
  off=[];prior=progress;
  const g=legGuidance(leg,progress.progress);
  if(g.remaining<=65&&metres(p.coords,leg.end)<=Math.max(30,Math.min(55,p.accuracy+15)))near++;else near=0;
  if(near>=2){emit('arrived',{remaining:0,seconds:0});onSpeak({kind:'arrival'});return;}
  const remainingSafari=g.remaining+legs.slice(legIndex+1).reduce((s,l)=>s+l.total,0);
  const remainingSeconds=g.seconds+legs.slice(legIndex+1).reduce((s,l)=>s+l.duration,0);
  emit('driving',{...g,remainingSafari,remainingSeconds});
  const prompts=g.step.voiceInstructions.filter(v=>v.distanceAlongGeometry>=g.nextDistance).sort((a,b)=>a.distanceAlongGeometry-b.distanceAlongGeometry);
  const next=prompts[0],key=next&&g.stepIndex+':'+next.distanceAlongGeometry;
  if(next&&!spoken.has(key)){
   for(const v of prompts)spoken.add(g.stepIndex+':'+v.distanceAlongGeometry);
   onSpeak({kind:'maneuver',text:next.announcement});
  }
  if(!fmSpoken&&g.remaining<=400&&g.nextDistance>120){fmSpoken=true;onSpeak({kind:'fm'});}
 }
 return {
  get snapshot(){return snapshot;},
  setTargets(list){targets=list.map(p=>p.slice());invalidate(targets.length?'locating':'complete');if(fix&&now()-fix.time<=12000&&targets.length)void calculate(fix);},
  receive(position){
   if(!active)return;
   const p=normalizeFix(position,now());
   if(!p){fix=null;if(follow)near=0;if((follow&&snapshot.status==='arrived')||!['error','arrived','complete','paused'].includes(snapshot.status))emit('gps-lost');return;}
   if(p.time<=lastTime)return;lastTime=p.time;fix=p;
   if(snapshot.status==='paused'||snapshot.status==='complete')return;
   if(follow){void calculate(p);return;}
   if(pending){emit('routing');return;}
   if(route)processFix(p);else if(['locating','gps-lost'].includes(snapshot.status))void calculate(p);
  },
  advance(list,{skip=false}={}){
   const next=list.map(p=>p.slice());
   if(!next.length){targets=[];invalidate('complete');return;}
   const reuse=!skip&&snapshot.status==='arrived'&&route&&legs[legIndex+1]&&next.length===legs.length-legIndex-1&&next.every((p,i)=>metres(p,legs[legIndex+1+i].target)<1);
   targets=next;
   if(reuse){legIndex++;resetLeg();emit('locating');if(fix&&now()-fix.time<=12000)processFix(fix);}
   else {invalidate('locating');if(fix&&now()-fix.time<=12000)void calculate(fix);}
  },
  retry(){if(!active||pending||!targets.length||now()-lastRequest<5000)return;invalidate('locating');if(fix&&now()-fix.time<=12000)void calculate(fix);},
  gpsError(){fix=null;if(follow)near=0;if((follow&&snapshot.status==='arrived')||!['arrived','complete','paused','error'].includes(snapshot.status))emit('gps-lost');},
  tick(){if(active&&fix&&now()-fix.time>12000){fix=null;if(follow)near=0;if((follow&&snapshot.status==='arrived')||!['arrived','complete','paused','error'].includes(snapshot.status))emit('gps-lost');}},
  pause(){if(!active)return;fix=null;lastTime=-Infinity;invalidate('paused');},
  resume(){if(active&&snapshot.status==='paused')emit('locating');},
  stop(){active=false;sequence++;pending=false;fix=null;route=null;legs=[];}
 };
}
