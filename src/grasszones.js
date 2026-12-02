// Grasfreie Bereiche, die von Bauwerken zur Laufzeit registriert werden.
const grassClearZones=[];
const listeners=new Set();
function addGrassClearZone(x,z,r){
  const zone={x,z,r}; grassClearZones.push(zone);
  for(const listener of listeners) listener(zone,grassClearZones.length-1);
}
function onGrassClearZone(listener){
  listeners.add(listener);
  grassClearZones.forEach(listener);
}
function isGrassClear(x,z){
  return grassClearZones.some(zone=>{ const dx=x-zone.x,dz=z-zone.z; return dx*dx+dz*dz<zone.r*zone.r; });
}
export { addGrassClearZone, onGrassClearZone, isGrassClear };
