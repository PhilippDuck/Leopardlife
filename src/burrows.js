// LeoLife – Warzenschweine und ihre Baue: Bei Gefahr rennen sie mit steil aufgestelltem Schwanz zum Bau und verschwinden darin,
// nachts schlafen sie dort. Sie kommen erst wieder heraus, wenn niemand in der Nähe ist – wer geduckt wartet, kann sie abpassen.
import { moveAnimal } from './ai.js';
import { addGrassClearZone } from './grasszones.js';
import { animals, placeAnimal } from './animals.js';
import { dayF } from './daynight.js';
import { scene } from './engine.js';
import { WART_BURROW } from './burrowmodel.js';
import { modelGeometry } from './meshmodel.js';
import { players } from './player.js';
import { H, PONDS, pondAt } from './terrain.js';
import { rnd } from './util.js';
import { seeded } from './noise.js';
import { WORLD_SEED } from './save.js';

const BURROW_N=7, FLEE_R=45, ENTER_R=1.1;
const BURROWS=[];
const burrowBaseGeo=modelGeometry(WART_BURROW.wood), burrowMat=new THREE.MeshLambertMaterial({vertexColors:true});
const BURROW_SCALE=1.15, BURROW_ENTRY=1.15;
/** Flach auslaufende, aufgewühlte Erde um den Eingang */
const soilMat=new THREE.MeshLambertMaterial({vertexColors:true});
function makeSoilPatch(x,z,y){
  const rings=5, sides=32, radius=6.5, vertices=[], colors=[], indices=[];
  const inner=new THREE.Color(0x765638), outer=new THREE.Color(0x8c784d), tint=new THREE.Color();
  for(let r=0;r<=rings;r++){
    const f=r/rings, rr=radius*f;
    for(let j=0;j<sides;j++){
      const a=j/sides*Math.PI*2, wx=x+Math.cos(a)*rr, wz=z+Math.sin(a)*rr;
      vertices.push(Math.cos(a)*rr,H(wx,wz)-y+0.075,Math.sin(a)*rr);
      tint.copy(inner).lerp(outer,Math.min(1,f*0.8));
      const shade=0.92+0.12*Math.sin(a*7+r*2.1);
      colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
      if(r>0){ const cur=r*sides+j, prev=(r-1)*sides+j, next=r*sides+(j+1)%sides, prevNext=(r-1)*sides+(j+1)%sides;
        indices.push(prev,prevNext,cur,prevNext,next,cur); }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3)); geo.setIndex(indices); geo.computeVertexNormals();
  const patch=new THREE.Mesh(geo,soilMat); patch.receiveShadow=true; return patch;
}
/** Lage der Baue aus dem Weltsamen (im Online-Spiel auf allen Geräten gleich) */
const burrowR=seeded((WORLD_SEED^0x62757272)>>>0);
function addBurrow(x,z){
  const y=H(x,z), ry=burrowR()*6.283, g=new THREE.Group(), geo=burrowBaseGeo.clone(), pos=geo.attributes.position;
  // Die Unterkante wird an die örtliche Geländehöhe angepasst, damit der Bau auch am Hang nicht auf einer Platte steht.
  const c=Math.cos(ry), s=Math.sin(ry);
  for(let i=0;i<pos.count;i++){
    const lx=pos.getX(i), lz=pos.getZ(i), wx=x+lx*c+lz*s, wz=z-lx*s+lz*c;
    pos.setY(i,pos.getY(i)+Math.max(-0.4,Math.min(0.4,H(wx,wz)-y)));
  }
  geo.computeVertexNormals();
  g.add(makeSoilPatch(x,z,y));
  const mound=new THREE.Mesh(geo,burrowMat); mound.scale.setScalar(BURROW_SCALE); mound.castShadow=true; mound.receiveShadow=true; g.add(mound);
  g.position.set(x,y-0.05,z); g.rotation.y=ry; scene.add(g);
  addGrassClearZone(x,z,1.65);
  BURROWS.push({x:x+Math.sin(ry)*BURROW_ENTRY,z:z+Math.cos(ry)*BURROW_ENTRY,g});   // Punkt vor dem Eingang
}
for(let i=0,t=0;BURROWS.length<BURROW_N&&t<200;t++){
  const r=55+burrowR()*140, an=burrowR()*6.283, x=Math.cos(an)*r, z=Math.sin(an)*r;
  if(pondAt(x,z,1.8)||Math.hypot(x-7,z-5)<25||BURROWS.some(b=>Math.hypot(b.x-x,b.z-z)<30)) continue;
  addBurrow(x,z); i++;
}
/** Nächster Bau des Tiers; wer weit weg wieder auftaucht, sucht sich einen neuen */
function homeOf(a){
  if(a.home&&Math.hypot(a.home.x-a.x,a.home.z-a.z)<70) return a.home;
  let best=null,bd=1e9; for(const b of BURROWS){ const d=Math.hypot(b.x-a.x,b.z-a.z); if(d<bd){ bd=d; best=b; } }
  a.home=best; return best;
}
/** Wählt für ein neues Tier den am wenigsten belegten Bau. */
function assignHome(a){
  if(a.home&&BURROWS.includes(a.home)) return a.home;
  let best=null, count=Infinity;
  for(const b of BURROWS){ const n=animals.filter(o=>o!==a&&!o.dead&&o.sp.burrow&&o.home===b).length;
    if(n<count){ best=b; count=n; } }
  a.home=best; return best;
}
/** Wird nach dem Laden aller Module aufgerufen, damit die Tiere ihre Baue ohne Import-Kreis zugeordnet bekommen. */
function initializeBurrowHomes(){
  const adults=animals.filter(a=>a.sp.burrow&&!a.juv);
  for(const a of adults){ assignHome(a); placeAnimal(a); }
  for(const a of animals) if(a.sp.burrow&&a.juv){ a.home=a.mom?.home||null; placeAnimal(a); }
}
const night=()=>dayF<0.22;
/** Ist es draußen ruhig genug? Schleichende Leoparden fallen erst aus der Nähe auf. */
function calmAt(b){
  for(const p of players){ if(p.dead) continue; const d=Math.hypot(p.x-b.x,p.z-b.z); if(d<(p.sneak?4:14)) return false; }
  for(const o of animals){ if(o.dead||!o.sp.pred||o.sp.croc||o.sp.friend) continue; if(Math.hypot(o.x-b.x,o.z-b.z)<14) return false; }
  return true;
}
function enter(a,b){
  a.burrowed=b; a.inT=rnd(18,35); a.state='wander'; a.g.visible=false;
  a.x=a.z=1e6;   // im Bau: aus der Welt genommen, damit keine Jagd, Anzeige oder Herde es mehr findet
}
function leave(a){
  const b=a.burrowed; a.burrowed=null; const an=Math.random()*6.283;
  a.x=b.x+Math.cos(an)*0.8; a.z=b.z+Math.sin(an)*0.8; a.tx=a.x; a.tz=a.z; a.timer=0; a.state='wander'; a.sus=0;
  a.g.position.set(a.x,H(a.x,a.z),a.z);
}
/** Tier im Bau: wartet, bis die Zeit um und es draußen ruhig ist (nachts bleibt es drin). Gibt true zurück, solange es drin ist. */
function burrowWait(a,dt){
  if(!a.burrowed) return false;
  a.g.visible=false;
  const mom=a.juv&&a.mom&&!a.mom.dead?a.mom:null;
  if(mom){ if(!mom.burrowed&&Math.hypot(mom.x-a.burrowed.x,mom.z-a.burrowed.z)<6) leave(a); return !!a.burrowed; }   // Junge kommen mit der Mutter heraus
  a.inT-=dt;
  if(a.inT<=0&&!night()&&calmAt(a.burrowed)) leave(a);
  return !!a.burrowed;
}
/** Zum Bau laufen: auf der Flucht, nachts, oder als Junges, wenn die Mutter schon drin ist. Gibt true zurück, wenn es das Tier steuert. */
function burrowSeek(a,dt){
  if(a.world) return false;   // Baue gibt es nur im eigenen Gebiet
  const mom=a.juv&&a.mom&&!a.mom.dead?a.mom:null;
  let b=null, fast=true;
  if(!a.home) assignHome(a);
  if(mom&&mom.burrowed) b=mom.burrowed;
  else if(a.state==='flee'){ const h=homeOf(a); if(h&&Math.hypot(h.x-a.x,h.z-a.z)<FLEE_R) b=h; }
  else if(a.state==='wander'&&night()&&!mom){ const h=homeOf(a); if(h&&Math.hypot(h.x-a.x,h.z-a.z)<FLEE_R*2){ b=h; fast=false; } }
  if(!b&&a.state==='wander'&&!mom&&a.home&&Math.hypot(a.home.x-a.x,a.home.z-a.z)>32) b=a.home;
  const tail=a.g.userData.tail; if(tail) tail.rotation.x=b&&fast||a.state==='flee'?1.45:0.5;   // auf der Flucht steht der Schwanz senkrecht
  if(!b) return false;
  const dx=b.x-a.x, dz=b.z-a.z, d=Math.hypot(dx,dz);
  if(d<ENTER_R+a.rad*0.5){ enter(a,b); return true; }
  const spd=a.sp.spd*(fast?1:0.35);
  moveAnimal(a,dx,dz,spd,dt);
  a.g.position.set(a.x,H(a.x,a.z),a.z);
  return true;
}

export { BURROWS, assignHome, burrowSeek, burrowWait, initializeBurrowHomes };
