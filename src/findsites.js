// LeoLife – Funde: besondere Orte in der weiten Welt (Riesenakazie, Elefantenfriedhof, Steinkreis). Nur die Lage, ohne Grafik,
// damit Bäume, Büsche und Landschaftsobjekte ihnen beim Anlegen ausweichen können (Aufbau und Entdecken: finds.js).
import { seeded } from './noise.js';
import { WORLD_SEED } from './save.js';
import { WORLD, pondAt, riverEdge } from './terrain.js';
import { kopjeNear } from './kopjesites.js';

/** Ein Fund je Feld dieser Größe (7 Abschnitte zu 64 m), aber nicht in jedem Feld */
const FIND_CELL=448, FIND_CHANCE=0.85;
/** Platz, den jede Art braucht (Radius in m) */
const FIND_R={tree:4,bones:9,stones:8};
/** @typedef {{x:number,z:number,r:number,kind:'tree'|'bones'|'stones',key:string,seed:number}} FindSite */
/** @type {Map<string,FindSite|null>} */
const sites=new Map();
/** Fund im Feld (gx,gz) oder null (fest aus Weltsamen und Lage) @returns {FindSite|null} */
function findAt(gx,gz){
  const key=gx+','+gz; if(sites.has(key)) return sites.get(key)??null;
  const r=seeded((WORLD_SEED^Math.imul(gx,0x2f6b43a9)^Math.imul(gz,0x51d7348d)^0x46554e44)>>>0);
  /** @type {FindSite|null} */
  let site=null;
  if(r()<FIND_CHANCE){
    const roll=r(), kind=roll<0.36?'tree':roll<0.68?'bones':'stones', R=FIND_R[kind];
    for(let t=0;t<12&&!site;t++){
      // mit Abstand zum Rand des 64-m-Abschnitts, damit alles in einem Abschnitt liegt
      const cx=Math.floor(r()*7), cz=Math.floor(r()*7), x=gx*FIND_CELL+cx*64+R+2+r()*(60-2*R), z=gz*FIND_CELL+cz*64+R+2+r()*(60-2*R);
      if(Math.hypot(x,z)<WORLD+60||pondAt(x,z,1.6)||riverEdge(x,z)<R+12||kopjeNear(x,z,R+6)) continue;
      site={x,z,r:R,kind,key,seed:1+Math.floor(r()*2147483000)};
    }
  }
  sites.set(key,site); return site;
}
/** Fund, dessen Platz (plus Rand m) die Stelle x,z berührt, sonst null */
function findNear(x,z,m=0){ const f=findAt(Math.floor(x/FIND_CELL),Math.floor(z/FIND_CELL)); return f&&Math.hypot(f.x-x,f.z-z)<f.r+m?f:null; }
/** Alle Funde im Umkreis R (höchstens eine Feldgröße) um x,z */
function findsAround(x,z,R){
  const gx=Math.floor(x/FIND_CELL), gz=Math.floor(z/FIND_CELL), out=[];
  for(let i=gx-1;i<=gx+1;i++) for(let j=gz-1;j<=gz+1;j++){ const f=findAt(i,j); if(f&&Math.hypot(f.x-x,f.z-z)<=R) out.push(f); }
  return out;
}

export { FIND_CELL, findAt, findNear, findsAround };
