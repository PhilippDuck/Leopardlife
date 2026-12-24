// LeoLife – Funde in der weiten Welt: Aufbau (Steinkreis, Elefantenfriedhof; die Riesenakazie pflanzt chunkplants.js) und Entdecken.
// Wer einen Fund zum ersten Mal erreicht, bekommt Erfahrung; danach steht er dauerhaft auf der Karte (S.finds).
import { applySurface } from './surfacetex.js';
import { gainXp } from './actions.js';
import { snd } from './audio.js';
import { BONES } from './bonesmodel.js';
import { CHUNK } from './chunks.js';
import { tell } from './coop.js';
import { scene } from './engine.js';
import { findAt, findsAround, FIND_CELL } from './findsites.js';
import { modelGeometry } from './meshmodel.js';
import { seeded } from './noise.js';
import { players } from './player.js';
import { NET_GUEST, REG_ID, S, pScale, save, xpNeed } from './save.js';
import { H, addCol, addSight, registerCull, removeCol, removeSight, unregisterCull } from './terrain.js';
import { floatText } from './ui.js';

const FIND_INFO={
  tree:{n:'Riesenakazie',t:'Du hast eine Riesenakazie gefunden – ein uralter Baum, der die ganze Savanne überragt. Mit Klettern kommst du hinauf.'},
  bones:{n:'Elefantenfriedhof',t:'Du hast einen Elefantenfriedhof gefunden. Hierher kommen alte Elefanten seit vielen Generationen.'},
  stones:{n:'Steinkreis',t:'Du hast einen Steinkreis gefunden. Zwischen den Felsen bist du von allen Seiten schwer zu sehen.'}
};
/** Ab dieser Entfernung (m) zeigt die Spürkarte ein „?“ in Richtung eines unbekannten Fundes */
const FIND_HINT=260;

/* ---------- Aufbau ---------- */
const findRockGeo=(()=>{ const g=new THREE.IcosahedronGeometry(1,1), p=g.attributes.position;
  for(let i=0;i<p.count;i++){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i), n=1+0.1*Math.sin(x*5.3+z*3.1)+0.06*Math.sin(y*8.0+x*6.0); p.setXYZ(i,x*n,y*n,z*n); }
  g.computeVertexNormals(); return g; })();
const findRockMat=applySurface(new THREE.MeshLambertMaterial({color:0xffffff}),'rock');
const findBoneGeo=modelGeometry(BONES.wood), findBoneMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true});
/** Stoßzahn: gebogen und zur Spitze hin dünner, steht mit dem dicken Ende im Boden */
const tuskGeo=(()=>{ const n=9, m=7, pos=[], idx=[];
  for(let i=0;i<=n;i++){ const u=i/n, a=u*1.9, cx=Math.sin(a)*1.15, cy=(1-Math.cos(a))*1.15, r=0.15*(1-u*0.93);
    for(let j=0;j<m;j++){ const b=j/m*6.2832, o=Math.cos(b)*r; pos.push(cy-o*Math.cos(a+1.5708)*-1,cx+o*Math.sin(a)*-1,Math.sin(b)*r); } }
  for(let i=0;i<n;i++) for(let j=0;j<m;j++){ const a=i*m+j, b=i*m+(j+1)%m; idx.push(a,b,a+m,b,b+m,a+m); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
const tuskMat=new THREE.MeshLambertMaterial({color:0xe9dfc4,side:THREE.DoubleSide});

/** Fund eines nachgeladenen Abschnitts aufbauen (Steinkreis und Elefantenfriedhof) */
function fillFinds(chunk){
  const x0=chunk.cx*CHUNK, z0=chunk.cz*CHUNK, f=findAt(Math.floor(x0/FIND_CELL),Math.floor(z0/FIND_CELL));
  if(!f||f.kind==='tree'||Math.floor(f.x/CHUNK)!==chunk.cx||Math.floor(f.z/CHUNK)!==chunk.cz) return;
  const r=seeded(f.seed), rr=(a,b)=>a+r()*(b-a), cleanup=[], m=new THREE.Matrix4(), q=new THREE.Quaternion(), e=new THREE.Euler(), v=new THREE.Vector3(), s=new THREE.Vector3(), c=new THREE.Color();
  const show=mesh=>{ mesh.castShadow=mesh.receiveShadow=true; scene.add(mesh); const cu=registerCull(mesh,f.x,f.z,f.r+4); cleanup.push(()=>{ unregisterCull(cu); scene.remove(mesh); mesh.dispose?.(); }); };
  const set=(mesh,i,x,y,z,rx,ry,rz,sx,sy,sz)=>mesh.setMatrixAt(i,m.compose(v.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz)),s.set(sx,sy,sz)));
  if(f.kind==='stones'){
    const n=8, mesh=new THREE.InstancedMesh(findRockGeo,findRockMat,n+1), turn=rr(0,6.28);
    for(let i=0;i<n;i++){ const a=turn+i/n*6.2832, x=f.x+Math.sin(a)*6.4, z=f.z+Math.cos(a)*6.4, fallen=i===5, w=rr(0.75,1.05), h=fallen?0.55:rr(1.7,2.6);
      set(mesh,i,x,H(x,z)+(fallen?0.25:h*0.72),z,fallen?0:rr(-0.08,0.08),a,fallen?0:rr(-0.08,0.08),fallen?2.1:w,h,w*0.6); mesh.setColorAt(i,c.setHSL(0.07,0.1,rr(0.44,0.56)));
      const k=addCol(x,z,fallen?1.1:w*0.85,fallen), g=addSight(x,z,w,h*1.6,1); cleanup.push(()=>{ removeCol(k); removeSight(g); }); }
    set(mesh,n,f.x,H(f.x,f.z)+0.08,f.z,0,turn,0,1.7,0.4,1.3); mesh.setColorAt(n,c.setHSL(0.07,0.09,0.6)); show(mesh);
  } else {
    const n=13, bones=new THREE.InstancedMesh(findBoneGeo,findBoneMat,n);
    for(let i=0;i<n;i++){ const a=rr(0,6.28), d=Math.sqrt(r())*7.5, x=f.x+Math.sin(a)*d, z=f.z+Math.cos(a)*d, k=rr(1.5,2.9); set(bones,i,x,H(x,z)-0.03,z,0,rr(0,6.28),0,k,k,k); }
    show(bones);
    const t=8, tusks=new THREE.InstancedMesh(tuskGeo,tuskMat,t);
    for(let i=0;i<t;i++){ const pair=i>>1, a=pair/4*6.2832+f.seed%6, side=i%2?1:-1, x=f.x+Math.sin(a)*4.6+Math.cos(a)*side*0.75, z=f.z+Math.cos(a)*4.6-Math.sin(a)*side*0.75, k=rr(1.3,1.7);
      set(tusks,i,x,H(x,z)-0.15,z,0,a+(side>0?0:Math.PI),0,k,k,k); }
    show(tusks);
  }
  chunk.content.push({inUse:()=>false,drop:()=>{ for(const fn of cleanup) fn(); }});
}

/* ---------- Entdecken ---------- */
/** Gast im Online-Spiel: Funde liegen in der Welt des Gastgebers und kommen nicht in den eigenen Spielstand */
const guestFinds={};
const known=()=>NET_GUEST?guestFinds:S.finds||(S.finds={});
const findKey=f=>REG_ID+':'+f.key;
const isKnown=f=>!!known()[findKey(f)];
let findT=0;
function updateFinds(dt){
  findT-=dt; if(findT>0) return; findT=0.5;
  for(const p of players){ if(p.dead) continue;
    for(const f of findsAround(p.x,p.z,f0R)){ if(isKnown(f)||Math.hypot(f.x-p.x,f.z-p.z)>f.r+6) continue;
      const xp=Math.round(xpNeed(p.L.lvl)*0.25), I=FIND_INFO[f.kind]; known()[findKey(f)]=[f.kind,Math.round(f.x),Math.round(f.z)]; save();
      snd.level(); floatText(I.n+'! +'+xp+' EP',p.x,p.y+2*pScale(p.L),p.z,'#ffd27a'); tell(p,I.t,'#ffd27a'); gainXp(xp,p); } }
}
const f0R=20;
/** Nächster unbekannter Fund in Reichweite des „?“ auf der Spürkarte, sonst null */
function findHint(p){ let b=null, bd=FIND_HINT; for(const f of findsAround(p.x,p.z,FIND_HINT)){ if(isKnown(f)) continue; const d=Math.hypot(f.x-p.x,f.z-p.z); if(d<bd){ bd=d; b=f; } } return b; }
/** Bekannte Funde dieses Gebiets für die Karten: {kind,x,z,n} */
function knownFinds(){ return Object.entries(known()).filter(([k,v])=>k.startsWith(REG_ID+':')&&Array.isArray(v)).map(([,v])=>({kind:v[0],x:v[1],z:v[2],n:FIND_INFO[v[0]]?.n||'Fund'})); }

export { fillFinds, findHint, knownFinds, updateFinds };
