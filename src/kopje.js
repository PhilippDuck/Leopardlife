// LeoLife – Felsplateaus (Kopjes): Inseln aus großen Granitblöcken mitten in der Savanne. Oben ist es flach – der Leopard
// klettert hinauf (Aussicht, sicher vor Löwen und Hyänen, Beute mitnehmen, schlafen). Am Fuß liegt eine begehbare Höhle,
// die im Startgebiet und in der weiten Welt zum Bau für die Jungen werden kann. Lage: kopjesites.js.
// Für das Klettern stehen Fläche und Höhle als Einträge ohne Teile in der Baumliste (kopje: Fels, cave: Höhle) –
// so gelten Sicherheit, Schlafen und Beute-Mitnehmen wie auf Bäumen.
import { applySurface } from './surfacetex.js';
import { scene } from './engine.js';
import { seeded } from './noise.js';
import { H, addCol, addSight, registerCull, removeCol, removeSight, unregisterCull } from './terrain.js';
import { releaseTree, treeSlot, trees } from './vegetation.js';
import { homeKopjes, worldKopje } from './kopjesites.js';
import { players } from './player.js';
import { followers } from './cubfollow.js';
import { animals } from './animals.js';
import { modelGeometry } from './meshmodel.js';
import { CAVE_WALL } from './cavewallmodel.js';
import { BONES } from './bonesmodel.js';

/** Höhe der abgeflachten Oberseite in der Felsform (Einheitskugel) */
const KOP_FLAT=0.62;
/** Verbeulte Kugel mit flacher Oberseite: Granitblock (Versatz hängt nur von der Lage ab, gemeinsame Ecken bleiben zusammen) */
const kopRockGeo=(()=>{
  const g=new THREE.IcosahedronGeometry(1,2), p=g.attributes.position;
  for(let i=0;i<p.count;i++){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i), n=1+0.09*Math.sin(x*5.1+z*3.3)+0.05*Math.sin(y*9.0+x*7.0)+0.04*Math.cos(z*11.0-y*4.0);
    let yy=y*n; if(yy>KOP_FLAT) yy=KOP_FLAT+(yy-KOP_FLAT)*0.2; p.setXYZ(i,x*n,yy,z*n); }
  g.computeVertexNormals(); return g;
})();
const kopRockMat=applySurface(new THREE.MeshLambertMaterial({color:0xffffff}),'rock');
/** Höhleneingang: dunkle Halbkuppel hinter dem Felsbogen */
const kopCaveGeo=new THREE.SphereGeometry(1,16,8,0,Math.PI*2,0,Math.PI/2);
const kopCaveMat=new THREE.MeshBasicMaterial({color:0x14100c});
/** Felsbogen am Höhleneingang aus denselben Granitblöcken wie der Fels: [zur Seite, nach außen, Höhe der Mitte, Breite, Höhe, Tiefe, Drehung, Helligkeit] */
const MOUTH_BLOCKS=[[-1.75,0.55,0.75,0.8,1.7,1.25,0.25,-0.02],[1.7,0.6,0.7,0.85,1.6,1.2,-0.3,0.01],[0.05,0.45,2.35,2.45,0.85,1.35,0.06,0.03],[-2.6,0.7,0.2,0.75,0.7,0.8,1.1,0.03],[2.45,1.1,0.1,0.55,0.5,0.6,2.0,-0.03]];

/* ---------- Höhlenraum: unter den Felsplateaus im Startgebiet (und dem Bau) liegt ein Raum zum Hineingehen ---------- */
/** Tiefe des Raums unter dem Boden, Radius und Höhe (m) */
const ROOM_D=22, ROOM_R=7.5, ROOM_H=4.2;
const roomDomeGeo=(()=>{
  const g=new THREE.SphereGeometry(1,22,10,0,Math.PI*2,0,Math.PI/2), p=g.attributes.position;
  for(let i=0;i<p.count;i++){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i), n=1+0.07*Math.sin(x*6.1+z*4.3)+0.05*Math.sin(y*8.0+x*5.0); p.setXYZ(i,x*n,y*n,z*n); }
  g.computeVertexNormals(); return g;
})();
// Die Sonne scheint auch hier unten (kein Schatten der Erde darüber): Wände und Boden leuchten deshalb fast nur aus sich selbst
const roomWallMat=applySurface(new THREE.MeshLambertMaterial({color:0x1a120c,emissive:0x3a2a1c,side:THREE.BackSide}),'cave');
const roomFloorMat=applySurface(new THREE.MeshLambertMaterial({color:0x140e08,emissive:0x4a3824}),'soil');
const roomGlowMat=new THREE.MeshBasicMaterial({color:0xffe2b0,transparent:true,opacity:0.55,depthWrite:false,side:THREE.DoubleSide});
/** Felswände rundum im Raum (Meshy-Modell, 3 m hoch), ein Liegeplatz aus Sand und daneben alte Knochen */
const roomWallGeo=modelGeometry(CAVE_WALL.wood), roomBonesGeo=modelGeometry(BONES.wood);
const roomRockMat=applySurface(new THREE.MeshLambertMaterial({color:0x9a8270,emissive:0x24190f,vertexColors:true}),'cave');
const roomBonesMat=new THREE.MeshLambertMaterial({color:0xb8a890,emissive:0x3a3024,vertexColors:true});
const roomSandMat=applySurface(new THREE.MeshLambertMaterial({color:0x1c140c,emissive:0x6b5538}),'soil');
/** Unregelmäßiger, flacher Sandfleck */
const roomSandGeo=(()=>{ const g=new THREE.CircleGeometry(1.5,18); g.rotateX(-Math.PI/2); const p=g.attributes.position;
  for(let i=1;i<p.count;i++){ const x=p.getX(i), z=p.getZ(i), a=Math.atan2(z,x), n=1+0.12*Math.sin(a*3+0.7)+0.07*Math.sin(a*5); p.setXYZ(i,x*n*1.25,0,z*n); } return g; })();
/** Baut den Raum unter dem Felsen k (Mitte x,y,z = Boden); gibt Raum-Beschreibung und Objekte zurück */
function buildRoom(k,gy,m,rr){
  const room={x:k.x,y:gy-ROOM_D,z:k.z,r:ROOM_R,h:ROOM_H,out:[m.ox,m.oz]}, objs=[];
  const dome=new THREE.Mesh(roomDomeGeo,roomWallMat); dome.position.set(room.x,room.y-0.2,room.z); dome.scale.set(ROOM_R,ROOM_H,ROOM_R); objs.push(dome);
  const floor=new THREE.Mesh(new THREE.CircleGeometry(ROOM_R*1.02,24),roomFloorMat); floor.rotation.x=-Math.PI/2; floor.position.set(room.x,room.y,room.z); floor.receiveShadow=true; objs.push(floor);
  // Licht vom Eingang: heller Fleck an der Wand in Richtung Ausgang
  const glow=new THREE.Mesh(new THREE.CircleGeometry(1.1,16),roomGlowMat); glow.position.set(room.x+m.ox*(ROOM_R-0.35),room.y+1.0,room.z+m.oz*(ROOM_R-0.35)); glow.lookAt(room.x,room.y+1.0,room.z); glow.scale.set(1,1.3,1); objs.push(glow);
  // Felswände rundum (nicht vor dem Ausgang), mit der Innenseite zur Mitte
  const n=9, mesh=new THREE.InstancedMesh(roomWallGeo,roomRockMat,n), mt=new THREE.Matrix4(), q=new THREE.Quaternion(), e=new THREE.Euler(), v=new THREE.Vector3(), sc=new THREE.Vector3();
  for(let i=0;i<n;i++){ const a=k.cave+0.75+i/(n-1)*(6.283-1.5), d=ROOM_R*rr(0.84,0.92), s=rr(0.9,1.25);
    mesh.setMatrixAt(i,mt.compose(v.set(room.x+Math.sin(a)*d,room.y-0.1,room.z+Math.cos(a)*d),q.setFromEuler(e.set(0,a+Math.PI+rr(-0.3,0.3),0)),sc.set(s*rr(1.1,1.5),s*rr(0.9,1.2),s))); }
  // Gegenüber dem Ausgang: glatt gelegener Sand als Liegeplatz (Leoparden bauen keine Nester), am Rand alte Knochen
  const bx=room.x-m.ox*ROOM_R*0.4, bz=room.z-m.oz*ROOM_R*0.4, turn=rr(0,6.28);
  const sand=new THREE.Mesh(roomSandGeo,roomSandMat); sand.position.set(bx,room.y+0.02,bz); sand.rotation.y=turn; sand.receiveShadow=true; objs.push(sand);
  const bones=new THREE.Mesh(roomBonesGeo,roomBonesMat); bones.position.set(bx+m.oz*ROOM_R*0.42,room.y,bz-m.ox*ROOM_R*0.42); bones.rotation.y=turn; objs.push(bones);
  objs.push(mesh);
  return {room,objs};
}

/** Lage des Höhleneingangs am Fuß des Felsens: Punkt auf der Wand und Richtung nach außen */
function caveMouth(k){ const ox=Math.sin(k.cave), oz=Math.cos(k.cave); return {x:k.x+ox*k.R*0.97,z:k.z+oz*k.R*0.97,ox,oz}; }

/** Baut das Felsplateau k auf. Gibt die Baum-Plätze (Fläche, Höhle) und eine Aufräum-Funktion zurück. */
function buildKopje(k){
  const r=seeded(k.seed), rr=(a,b)=>a+r()*(b-a), gy=H(k.x,k.z), blocks=[], cleanup=[];
  const hue=rr(0.04,0.08), sat=rr(0.08,0.16), lit=rr(0.46,0.54);
  const block=(x,z,y,sx,sy,sz,ry,dl)=>blocks.push({x,y,z,sx,sy,sz,ry,l:lit+dl});
  if(k.small) return buildRocks(k,r,rr,gy,blocks,block,cleanup,hue,sat);
  // Hauptfels: oben flach auf Höhe top, unten im Boden
  const sy=k.top*1.25; block(k.x,k.z,gy+k.top-KOP_FLAT*sy,k.R,sy,k.R*0.88,rr(0,6.28),0);
  // Blöcke rundum (nicht vor der Höhle), zwei rahmen den Eingang
  const m=caveMouth(k), n=6+Math.floor(r()*4);
  for(let i=0;i<n;i++){ const a=k.cave+0.6+i/n*(6.283-1.2)+rr(-0.15,0.15), d=k.R*rr(0.85,1.12), s=rr(1.1,2.4), x=k.x+Math.sin(a)*d, z=k.z+Math.cos(a)*d, h=s*rr(0.7,1);
    block(x,z,H(x,z)+h*0.15,s,h,s*rr(0.8,1),rr(0,6.28),rr(-0.05,0.05));
    const c=addCol(x,z,s*0.85,h<1); cleanup.push(()=>removeCol(c)); }
  // Den Eingang rahmt ein Bogen aus Blöcken: zwei Pfeiler, eine Deckplatte, Brocken am Fuß; die Seiten sind Hindernisse
  for(const [a,o,y,bx,by,bz,ry,dl] of MOUTH_BLOCKS){ const x=m.x+m.oz*a+m.ox*o, z=m.z-m.ox*a+m.oz*o; block(x,z,H(m.x,m.z)+y,bx,by,bz,k.cave+ry,dl); }
  for(const side of [-1,1]){ const a=k.cave+side*0.36, x=k.x+Math.sin(a)*k.R*0.98, z=k.z+Math.cos(a)*k.R*0.98, s=rr(1.3,1.7);
    const c=addCol(x,z,s*0.75,false); cleanup.push(()=>removeCol(c)); }
  // ein, zwei Blöcke oben auf der Fläche, am Rand gegenüber der Höhle (Wackelsteine)
  for(let i=0,t=1+Math.floor(r()*2);i<t;i++){ const a=k.cave+Math.PI+rr(-0.7,0.7), d=k.R*0.6, s=rr(0.9,1.4);
    block(k.x+Math.sin(a)*d,k.z+Math.cos(a)*d,gy+k.top+s*0.45,s,s*0.85,s*0.9,rr(0,6.28),0.03); }
  // Jede Höhle führt in einen begehbaren Raum unter dem Felsen und kann zum Bau werden.
  const rm=m?buildRoom(k,gy,m,rr):null;
  return finish(k,gy,blocks,cleanup,hue,sat,m,rm);
}
/** Kleine Felsgruppe: ein flacher Block mit Brocken rundum, ohne Höhle (nur der Platz oben zum Klettern) */
function buildRocks(k,r,rr,gy,blocks,block,cleanup,hue,sat){
  const sy=k.top*1.3; block(k.x,k.z,gy+k.top-KOP_FLAT*sy,k.R,sy,k.R*rr(0.75,0.95),rr(0,6.28),0);
  const n=3+Math.floor(r()*3);
  for(let i=0;i<n;i++){ const a=i/n*6.283+rr(-0.4,0.4), d=k.R*rr(0.8,1.15), s=rr(0.7,1.5), x=k.x+Math.sin(a)*d, z=k.z+Math.cos(a)*d, h=s*rr(0.6,1);
    block(x,z,H(x,z)+h*0.15,s,h,s*rr(0.8,1),rr(0,6.28),rr(-0.06,0.05));
    const c=addCol(x,z,s*0.8,h<1); cleanup.push(()=>removeCol(c)); }
  if(r()<0.5){ const a=rr(0,6.28), s=rr(0.6,0.9); block(k.x+Math.sin(a)*k.R*0.45,k.z+Math.cos(a)*k.R*0.45,gy+k.top+s*0.4,s,s*0.8,s*0.9,rr(0,6.28),0.03); }
  return finish(k,gy,blocks,cleanup,hue,sat,null);
}
/** Blöcke als ein Mesh in die Szene, Kollision und Sicht, Baum-Plätze zum Klettern */
function finish(k,gy,blocks,cleanup,hue,sat,m,rm=null){
  const mesh=new THREE.InstancedMesh(kopRockGeo,kopRockMat,blocks.length), mt=new THREE.Matrix4(), q=new THREE.Quaternion(), e=new THREE.Euler(), v=new THREE.Vector3(), s=new THREE.Vector3(), c=new THREE.Color();
  blocks.forEach((b,i)=>{ q.setFromEuler(e.set(0,b.ry,0)); mesh.setMatrixAt(i,mt.compose(v.set(b.x,b.y,b.z),q,s.set(b.sx,b.sy,b.sz))); mesh.setColorAt(i,c.setHSL(hue,sat,b.l)); });
  mesh.castShadow=true; mesh.receiveShadow=true;
  const objs=[mesh];
  if(m){ const my=H(m.x,m.z), cave=new THREE.Mesh(kopCaveGeo,kopCaveMat); cave.position.set(m.x+m.ox*0.2,my-0.1,m.z+m.oz*0.2); cave.scale.set(1.45,2.1,0.95); cave.rotation.y=k.cave; objs.push(cave); }
  if(rm) objs.push(...rm.objs);
  for(const o of objs){ scene.add(o); const cu=registerCull(o,k.x,k.z,k.R+6); cleanup.push(()=>{ unregisterCull(cu); scene.remove(o); }); }
  cleanup.push(()=>mesh.dispose?.());
  { const col=addCol(k.x,k.z,k.R*0.9,false), sg=addSight(k.x,k.z,k.R*0.9,k.top,1); cleanup.push(()=>{ removeCol(col); removeSight(sg); }); }
  // Für das Klettern: Fläche oben und Höhle als Baum-Einträge ohne Teile (cy weit unten: wird nie ausgeblendet)
  const top={x:k.x,z:k.z,y:gy,f:1,parts:[],cx:0,cy:-1e4,cz:0,rx:k.R*0.5,ry:1,perch:[0,k.top+0.08,0],tr:k.R*0.9,kopje:k,reach:k.R*0.9,walkR:k.R*0.42};
  const spots=[top];
  if(m){ const my=H(m.x,m.z), cv={x:m.x,z:m.z,y:my,f:1,parts:[],cx:0,cy:-1e4,cz:0,rx:1,ry:1,perch:[-m.ox*0.7,0.02,-m.oz*0.7],tr:0.3,kopje:k,cave:true,reach:1.3,walkR:0.35,out:[m.ox,m.oz]};
    // mit Raum: drinnen herumgehen (Mitte des Raums unter dem Felsen)
    if(rm){ const R=rm.room; cv.perch=[R.x-m.x,R.y-my,R.z-m.z]; cv.walkR=R.r-1.3; cv.room=R; }
    spots.push(cv); }
  const slots=spots.map(t=>{ const i=treeSlot(); trees[i]=t; return i; });
  cleanup.push(()=>slots.forEach(releaseTree));
  return {slots,drop:()=>{ for(const fn of cleanup) fn(); }};
}
homeKopjes.forEach(buildKopje);

/** Felsplateau in einem nachgeladenen Abschnitt der weiten Welt (wird mit ihm entfernt, solange niemand oben ist) */
function fillKopje(chunk){
  const k=worldKopje(chunk.cx,chunk.cz); if(!k) return;
  const b=buildKopje(k);
  chunk.content.push({
    inUse:()=>players.some(p=>b.slots.includes(p.tree))||followers.some(f=>b.slots.includes(f.tree)||b.slots.includes(f.waitTree))||animals.some(a=>a.carc&&b.slots.includes(a.carc.tree)),
    drop:b.drop });
}

export { fillKopje };
