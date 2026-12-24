// LeoLife – Auszug und Elternbaue: Ausgewachsene Leoparden können weit weg einen eigenen Bau gründen (freiwillig, mit Belohnung).
// Ihre Eltern bleiben am alten Bau zurück. Verlassene Baue merkt sich S.dens; dort leben die Eltern noch zwei Generationen lang:
// Wer sie besucht, ist sicher und bekommt einmal am Tag Futter. Alle Baue stehen auf der Spürkarte und der Ahnen-Karte.
import { animals } from './animals.js';
import { snd } from './audio.js';
import { tell } from './coop.js';
import { denCount } from './cubfollow.js';
import { puff } from './effects.js';
import { scene } from './engine.js';
import { CUB_HOME, OLD_DEN, homeDen } from './family.js';
import { ensureKin } from './kinship.js';
import { worldKopje } from './kopjesites.js';
import { animLegs, buildQuad } from './models.js';
import { JAG, P, dropModel, players } from './player.js';
import { NET_GUEST, REG_ID, S, maxHp, save } from './save.js';
import { H, collide } from './terrain.js';
import { rnd } from './util.js';

/** Mindestabstand eines eigenen Baus zu allen früheren (m) und ab welcher Stufe man ausziehen kann */
const DEN_FAR=300, DEN_LVL=8;
/** Erfahrung in der Nähe des selbst gegründeten Baus: Faktor und Umkreis (m) */
const DEN_XP=1.15, DEN_XP_R=150;
/** Umkreis des Elternbaus, in dem Besucher sicher sind (m) */
const ELDER_R=16;
/**
 * Verlassener Bau. reg: Gebiet, g0: Generation, die ihn gegründet hat (1 = Startbau), g: Generation, die ausgezogen ist,
 * p: Felle der zurückgelassenen Eltern (null = keins), start: der Bau im Startgebiet, gift: Tag des letzten Futters
 * @typedef {{x:number,z:number,ox:number,oz:number,reg:string,g0:number,g:number,p:any[],start?:boolean,gift?:number}} OldDen
 */
/** Verlassene Baue im aktuellen Gebiet @returns {OldDen[]} */
const oldDens=()=>NET_GUEST?[]:(S.dens||[]).filter(d=>d.reg===REG_ID);
/** Verlassener Bau an der Stelle x,z, sonst null */
const oldDenAt=(x,z)=>oldDens().find(d=>Math.hypot(d.x-x,d.z-z)<4)||null;
/** Leben die Eltern an diesem Bau noch? (die Generation, die ausgezogen ist, und ihre Jungen treffen sie noch an) */
const eldersAlive=d=>(S.gen||1)<=d.g+1&&d.p.some(f=>f);
/** Abstand der Stelle zum nächsten bekannten Bau (aktueller, verlassene, Startbau) */
function denGap(x,z){ let m=Math.hypot(CUB_HOME.x-x,CUB_HOME.z-z); if(REG_ID==='savanne'||!S.den) m=Math.min(m,Math.hypot(OLD_DEN.x-x,OLD_DEN.z-z)); for(const d of oldDens()) m=Math.min(m,Math.hypot(d.x-x,d.z-z)); return m; }
/** Liegt die Stelle so weit vom aktuellen Bau weg, dass die Eltern dort zurückbleiben? */
const isFarMove=(x,z)=>Math.hypot(CUB_HOME.x-x,CUB_HOME.z-z)>=DEN_FAR;
/** Hat Leopard L schon einmal selbst einen Bau gegründet? */
const hasFounded=L=>!!L.id&&(S.founders||[]).indexOf(L.id)>=0;
/** Den aktuellen Bau als Elternbau zurücklassen (vor dem Umzug aufrufen) */
function leaveOldDen(){
  const h=homeDen(), ff=S.famFur||[], cp=f=>f?Object.assign({},f):{albino:false,melan:false,l:1,s:1,sn:1,ss:1};
  const d={x:CUB_HOME.x,z:CUB_HOME.z,ox:h?.ox??Math.sin(2.5),oz:h?.oz??Math.cos(2.5),reg:REG_ID,g0:h?.g0||1,g:S.gen||1,p:[S.p1?cp(ff[1]):null,S.p2?cp(ff[2]):null]};
  if(!h) Object.assign(d,{start:true,ox:-0.857,oz:-0.514});   // öffnet sich zum Startplatz (kopjesites.js)
  S.dens=(S.dens||[]).concat(d).slice(-24); S.p1=S.p2=false; questAt=-1e9; return d;
}
/** Neu gegründeter Bau: jeder anwesende Leopard bekommt beim ersten Mal einen Punkt. Gibt die Kennungen der Gründer zurück. */
function foundDen(){
  const ids=players.map(p=>ensureKin(p.L).id);
  for(const p of players) if(!hasFounded(p.L)){ p.L.pts=(p.L.pts||0)+1; S.founders=(S.founders||[]).concat(p.L.id).slice(-24); }
  return ids;
}
/** Faktor auf die Erfahrung von Spieler p: am selbst gegründeten Bau etwas mehr */
function denXp(p){ const h=homeDen(); return h&&h.by&&p.L.id&&h.by.indexOf(p.L.id)>=0&&Math.hypot(p.x-h.x,p.z-h.z)<DEN_XP_R?DEN_XP:1; }

/* ---------- Wegweiser zur nächsten passenden Höhle ---------- */
let questAt=-1e9, questV=null;
/** Kann Spieler 1 gerade einen eigenen Bau suchen? */
const mayFound=()=>!NET_GUEST&&S.lvl>=DEN_LVL&&!hasFounded(S)&&denCount()===0;
/** Nächste Höhle, die als eigener Bau zählt: {x,z,d} oder null (höchstens zweimal je Sekunde neu gesucht) */
function denQuest(){
  if(!mayFound()) return null;
  const now=performance.now(); if(now-questAt<500) return questV; questAt=now; questV=null;
  const cx=Math.floor(P.x/64), cz=Math.floor(P.z/64); let bd=1e9;
  for(let i=cx-9;i<=cx+9;i++) for(let j=cz-9;j<=cz+9;j++){ const k=worldKopje(i,j); if(!k||k.small) continue;
    const x=k.x+Math.sin(k.cave)*(k.R*0.97+2.2), z=k.z+Math.cos(k.cave)*(k.R*0.97+2.2), d=Math.hypot(x-P.x,z-P.z); if(d<bd&&denGap(x,z)>=DEN_FAR){ bd=d; questV={x,z,d}; } }
  return questV;
}

/* ---------- Eltern am alten Bau ---------- */
/** Modelle der Eltern am gerade besuchten Bau */
const elders=[]; let eldersOf=null, shooT=0;
function clearElders(){ for(const e of elders) dropModel(e.g); elders.length=0; eldersOf=null; }
function showElders(d){
  if(eldersOf===d) return; clearElders(); eldersOf=d;
  d.p.forEach((fur,i)=>{ if(!fur) return; const g=buildQuad(JAG,fur), a=Math.atan2(d.ox,d.oz)+(i?0.7:-0.7); scene.add(g);
    const e={g,x:d.x+Math.sin(a)*4,z:d.z+Math.cos(a)*4,tx:0,tz:0,t:0,idle:rnd(1,4),ph:Math.random()*6}; e.tx=e.x; e.tz=e.z; elders.push(e); });
}
function updateElders(dt){
  for(const p of players) p.guest=false;   // Gast bei den Eltern: sicher (hurtPlayer)
  if(NET_GUEST) return;
  let best=null, bd=130;
  for(const d of oldDens()){ if(!eldersAlive(d)) continue; for(const p of players){ const q=Math.hypot(p.x-d.x,p.z-d.z); if(q<bd){ bd=q; best=d; } } }
  if(!best){ if(eldersOf) clearElders(); return; }
  showElders(best);
  const face=Math.atan2(best.ox,best.oz);
  for(const e of elders){
    // Läuft auf dem Vorplatz umher, bleibt öfter stehen und begrüßt Besucher
    const v=players.find(p=>!p.dead&&Math.hypot(p.x-e.x,p.z-e.z)<9), dx=e.tx-e.x, dz=e.tz-e.z, d=Math.hypot(dx,dz);
    if(e.idle>0||d<0.4){ e.idle-=dt; if(e.idle<=0){ const a=face+rnd(-1.1,1.1), r=rnd(2.5,9); e.tx=best.x+Math.sin(a)*r; e.tz=best.z+Math.cos(a)*r; e.idle=0; if(Math.hypot(e.tx-e.x,e.tz-e.z)<0.5) e.idle=1; }
      if(e.idle<=0&&d<0.4&&Math.hypot(e.tx-e.x,e.tz-e.z)<0.4) e.idle=1;
      if(v){ const w=Math.atan2(v.x-e.x,v.z-e.z); let df=w-e.g.rotation.y; while(df>Math.PI) df-=6.283; while(df<-Math.PI) df+=6.283; e.g.rotation.y+=df*Math.min(1,dt*4); }
      animLegs(e.g,e.ph,0.03); }
    else { const s=1.5*dt/d, c=collide(e.x+dx*s,e.z+dz*s,0.5,false), moved=Math.hypot(c.x-e.x,c.z-e.z); e.x=c.x; e.z=c.z; e.g.rotation.y=Math.atan2(dx,dz); e.ph+=dt*8; animLegs(e.g,e.ph,0.32);
      if(moved<0.2*dt||Math.hypot(e.tx-e.x,e.tz-e.z)<0.4) e.idle=rnd(2,7); }
    e.g.position.set(e.x,H(e.x,e.z),e.z);
  }
  const inside=players.filter(p=>!p.dead&&Math.hypot(p.x-best.x,p.z-best.z)<ELDER_R);
  if(!inside.length) return;
  for(const p of inside) p.guest=true;
  // Raubtiere trauen sich nicht heran
  shooT-=dt; if(shooT<=0){ shooT=0.4;
    for(const a of animals){ if(a.dead||a.held||a.ev||!a.sp.pred||a.sp.croc||a.sp.friend||a.sp.snake||a.state==='flee') continue; if(Math.hypot(a.x-best.x,a.z-best.z)<ELDER_R+12){ a.state='flee'; a.fleeT=0; a.fleeFrom=null; a.aggro=0; a.sus=0; a.scared=6; } } }
  if(best.gift!==(S.day||0)){ best.gift=S.day||0;
    const who=(S.gen||1)>best.g?'Deine Großeltern':'Deine Eltern';
    for(const p of inside){ p.hp=maxHp(p.L); p.L.hunger=Math.min(100,p.L.hunger+50); p.L.thirst=Math.min(100,(p.L.thirst??100)+30); puff(p.x,p.y+1,p.z,0xff7ab8,8,0.4);
      tell(p,who+' freuen sich über deinen Besuch und teilen ihre Beute mit dir. Hier bist du sicher.','#ff9ad0'); }
    snd.purr(); save(); }
}

export { DEN_FAR, DEN_LVL, denGap, denQuest, denXp, elders, eldersAlive, foundDen, hasFounded, isFarMove, leaveOldDen, oldDenAt, oldDens, updateElders };
