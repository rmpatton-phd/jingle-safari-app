import {keyOf,labelOf,coordinatesOf,distanceMiles} from './core.js?v=0.1.25';
export function sortPlanningRows(rows,origin,sort='nearest',must=new Set()){
 const distance=r=>origin&&coordinatesOf(r)?distanceMiles(origin,coordinatesOf(r)):null;
 const name=(a,b)=>labelOf(a).localeCompare(labelOf(b),undefined,{sensitivity:'base'})||keyOf(a).localeCompare(keyOf(b));
 return [...rows].sort((a,b)=>{
  if(sort==='name')return name(a,b);
  if(sort==='must'){const diff=Number(must.has(keyOf(b)))-Number(must.has(keyOf(a)));if(diff)return diff;}
  const x=distance(a),y=distance(b);
  if(x===null||y===null)return x===y?name(a,b):x===null?1:-1;
  return (sort==='farthest'?y-x:x-y)||name(a,b);
 });
}

