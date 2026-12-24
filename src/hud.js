// LeoLife – Anzeige: Entdeckungswarnung, Kamera, Fadenkreuz, Statusleisten, Ziel, Spürkarte.
import { nearestTree, pounceRun } from './actions.js';
import { animals } from './animals.js';
import { snd } from './audio.js';
import { esc } from './carcass.js';
import { SPECIES } from './data.js';
import { clockStr, dayF } from './daynight.js';
import { camera, windMulDir, windU } from './engine.js';
import { CUB_HOME, FOOD_MAX, context, cub, seekT } from './family.js';
import { denQuest, eldersAlive, oldDens } from './dens.js';
import { findHint, knownFinds } from './finds.js';
import { padUI } from './gamepad.js';
import { renderGoals } from './goals.js';
import { tapLearned, touchUI } from './input.js';
import { canMate, fam, kidMode } from './kin.js';
import { hudExp, xb } from './menu.js';
import { P, players } from './player.js';
import { D, DIE_AT, S, baseSpeed, has, maxHp, maxSt, oldF, pScale, tf, xpNeed } from './save.js';
import { G } from './state.js';
import { H, PONDS, riverMarks, streamedPonds } from './terrain.js';
import { $ } from './util.js';
import { patches, thornAt, trees } from './vegetation.js';
import { W } from './weather.js';
import { hEl, nameOf, reviveHint, viewMin } from './coop.js';
import { mateContextInfo } from './kinship.js';
import { tutActive } from './tutorial.js';
import { LEARN_AT, SWITCH_AT, denFull, followerOf, followers, kidOf, learnText } from './cubfollow.js';

const rc=$('rc').getContext('2d');   // Spürkarte
const waPool=[]; let beatT=0;
/**
 * Warnpfeile rund ums Fadenkreuz von Spieler p: zeigen Raubtiere, die ihn bemerken oder jagen.
 * ring: Element in der Bildmitte des Spielers, pool: wiederverwendete Pfeile, R: Abstand der Pfeile in Pixeln.
 * @param {import('./player.js').Player} p
 * @returns {{top:any, maxSus:number}} das dringendste Tier und der höchste Verdacht
 */
/** Farben der Spieler 1–4 (wie Namen in der Anzeige) */
const PCOL=['#f2b84b','#7fc8f2','#9be07f','#e88fd0'];
/**
 * Warnpfeile rund ums Fadenkreuz von Spieler p: zeigen Raubtiere, die ihn bemerken oder jagen.
 * ring: Element in der Bildmitte des Spielers, pool: wiederverwendete Pfeile, R: Abstand der Pfeile in Pixeln.
 * @param {import('./player.js').Player} p
 * @returns {{top:any, maxSus:number}} das dringendste Tier und der höchste Verdacht
 */
function warnArrows(p,ring,pool,R){
  const s=Math.sin(p.cam.yaw), c=Math.cos(p.cam.yaw);
  let n=0, top=null, topV=-1, maxSus=0;
  if(!p.dead)
  for(const a of animals){
    if(a.dead||(!a.sp.fight&&!(a.sp.guard&&a.state==='chase'))) continue;
    if(players.length>1&&a.tgt&&a.tgt!==p) continue;   // jedes Tier achtet auf einen Spieler (ai.js targetOf)
    const chase=a.state==='chase'||a.state==='lunge';
    let v; if(chase) v=2; else if(a.state==='wander'&&a.sus>0) v=a.sus; else if(a.state==='wander'&&a.near) v=0; else if(a.state==='scav'&&a.sp.hunt&&p.L.lvl<a.sp.hunt&&Math.hypot(a.x-p.x,a.z-p.z)<90) v=0.3; else if(a.state==='lurk'&&a.near&&!a.hidden) v=0; else if(a.state==='warn') v=0.7; else continue;
    const dx=a.x-p.x, dz=a.z-p.z, d=Math.hypot(dx,dz); if(chase&&d>80) continue;
    const ang=Math.atan2(dx*c-dz*s,-(dx*s+dz*c));
    let el=pool[n]; if(!el){ el=document.createElement('div'); el.className='wa'; ring.appendChild(el); pool.push(el); } n++;
    el.style.display='block';
    el.style.borderBottomColor=chase?'#ff4a30':'hsl('+(48-34*v)+',92%,'+(60-6*v)+'%)';
    el.classList.toggle('ch',chase);
    el.style.transform='rotate('+ang+'rad) translateY('+(-R)+'px) scale('+(chase?1.25:0.75+0.5*v)+')';
    const pr=v+(1-Math.min(d,100)/1000);
    if(pr>topV){ topV=pr; top=a; top._v=v; top._d=d; }
    if(!chase&&v>maxSus) maxSus=v;
  }
  for(let i=n;i<pool.length;i++) pool[i].style.display='none';
  return {top,maxSus};
}
/** Warnung für Spieler p: Pfeile, Hinweiszeile oben, Herzschlag (nur Spieler 1). @param {import('./player.js').Player} [p] */
function updateWarn(dt,p=P){
  const h=id=>hEl(p,id), me=p===P;
  const {top,maxSus}=warnArrows(p,h('warnRing'),me?waPool:(p.waPool||(p.waPool=[])),viewMin(p)*0.33);
  const w=h('warn');
  if(top){
    const v=top._v, nm=top.sp.n, m=Math.round(top._d)+' m';
    w.style.display='block'; h('warnBar').style.display=(v>0&&v<2)?'block':'none';
    if(v>=2){ h('warnTxt').textContent=nm+' jagt dich! ('+m+')'; w.style.color='#ff6a50'; }
    else if(v>0){ h('warnTxt').textContent=nm+' wird misstrauisch – zieh dich zurück! ('+m+')'; w.style.color='#ffb04a'; h('bW').style.width=(v*100)+'%'; }
    else { h('warnTxt').textContent=nm+' in der Nähe – noch unbemerkt ('+m+')'; w.style.color='#f2d04b'; }
  } else w.style.display='none';
  if(!me) return;
  beatT-=dt; if(maxSus>0&&beatT<=0){ beatT=0.95-0.6*maxSus; snd.beat(maxSus); }
}
/** Setzt die Kamera cam hinter Spieler p (Abstand, Neigung, Jagd-Ansicht, Wackeln). Beim Splitscreen hat jeder Spieler seine. */
/** @param {import('./player.js').Player} p */
function updateCamera(p,cam){
  p.cam.huntF+=(((p.sneak&&p.tree==null&&!p.dead&&!G.paused)?1:0)-p.cam.huntF)*0.06;
  const sc=pScale(p.L), dist=(5+sc*6.5)*p.cam.zoom*(1-0.3*p.cam.huntF), ty=p.camY+sc*1.1+dist*0.16;
  const fov=60-8*p.cam.huntF; if(Math.abs(cam.fov-fov)>0.05){ cam.fov=fov; cam.updateProjectionMatrix(); }
  const cp=Math.cos(p.cam.pitch);
  let cx=p.x+Math.sin(p.cam.yaw)*dist*cp, cz=p.z+Math.cos(p.cam.yaw)*dist*cp, cy=ty+Math.sin(p.cam.pitch)*dist;
  const rm=p.tree!=null&&p.climbT>=0.5?trees[p.tree]?.room:null;
  if(rm){   // im Höhlenraum: Kamera nah am Leoparden, unter der Decke und innerhalb der Wand
    const d2=Math.min(dist,2.6+sc*1.6), pit=Math.min(p.cam.pitch,0.55), ty2=p.camY+sc*0.7;
    cx=p.x+Math.sin(p.cam.yaw)*d2*Math.cos(pit); cz=p.z+Math.cos(p.cam.yaw)*d2*Math.cos(pit); cy=ty2+Math.sin(pit)*d2;
    let dx=cx-rm.x, dz=cz-rm.z; const d=Math.hypot(dx,dz), lim=rm.r-0.7; if(d>lim){ dx*=lim/d; dz*=lim/d; } cx=rm.x+dx; cz=rm.z+dz;
    const dd=Math.min(lim,Math.hypot(dx,dz)); cy=Math.max(rm.y+0.6,Math.min(cy,rm.y+rm.h*Math.sqrt(Math.max(0.05,1-(dd*dd)/(rm.r*rm.r)))-0.4));
    cam.position.set(cx,cy,cz); cam.lookAt(p.x,ty2,p.z); if(p===P) denFade(p); return;
  }
  cy=Math.max(cy,H(cx,cz)+0.6);
  if(p.cam.shake>0){ cx+=(Math.random()-0.5)*p.cam.shake; cy+=(Math.random()-0.5)*p.cam.shake; cz+=(Math.random()-0.5)*p.cam.shake; p.cam.shake=Math.max(0,p.cam.shake*0.86-0.005); }
  cam.position.set(cx,cy,cz); cam.lookAt(p.x,ty,p.z);
  if(p===P) denFade(p);
}
/** Beim Gang in den Höhlenraum und hinaus kurz abblenden (der Weg führt durch den Fels) */
let fadeOut=0, wasIn=false;
function denFade(p){
  const t=p.tree!=null?trees[p.tree]:null, inRoom=!!(t&&t.room);
  if(wasIn&&!inRoom) fadeOut=1;
  wasIn=inRoom;
  const o=inRoom&&p.climbT<1?Math.sin(Math.PI*Math.min(1,p.climbT)):fadeOut;
  fadeOut=Math.max(0,fadeOut-0.06);
  const el=$('denFade'); const v=String(Math.round(o*100)/100); if(el.style.opacity!==v) el.style.opacity=v;
}
/** Fadenkreuz und Ausdauerring von Spieler p @param {import('./player.js').Player} [p] */
function updateCross(p=P){
  const h=id=>hEl(p,id);
  // Fadenkreuz leuchtet, wenn ein Tier in Sprungrichtung und -reichweite ist
  const run=pounceRun(p), fx=run?Math.sin(p.rot):-Math.sin(p.cam.yaw), fz=run?Math.cos(p.rot):-Math.cos(p.cam.yaw), sc=pScale(p.L);
  const range=(19+3*p.L.b.jmp+baseSpeed(p.L)*0.5)*(0.38+0.04*p.L.b.jmp);
  let on=false;
  for(const a of animals){ if(a.dead||a.sp.friend||!a.g.visible) continue; const dx=a.x-p.x, dz=a.z-p.z, along=dx*fx+dz*fz;
    if(along<0||along>range+a.rad) continue; const side=Math.abs(dx*fz-dz*fx);
    if(side<a.rad+0.5+sc*0.8){ on=true; break; } }
  const low=p.st<15, cr=h('cross'), ring=h('stRing'), fr=Math.max(0,Math.min(1,p.st/maxSt(p.L)));
  cr.classList.toggle('on',on&&p.pcd<=0&&!low); cr.classList.toggle('no',low); cr.classList.toggle('run',run);
  h('stArc').style.strokeDashoffset=169.65*(1-fr);
  ring.classList.toggle('low',low);
  ring.style.opacity=low?1:Math.max(0,Math.min(1,(0.5-fr)/0.2))*0.9;
}
/**
 * Ringanzeige k (Hp, St, Hu, Th) auf den Anteil fr (0…1) setzen. Ohne always erscheint sie erst unter 75 %
 * und verschwindet wieder ab 78 % (damit sie an der Grenze nicht flackert). Unter 25 % färbt sie sich rot und pulsiert.
 */
function gauge(h,k,fr,always,txt){
  fr=Math.max(0,Math.min(1,fr||0));
  const el=h('g'+k), on=always||fr<(el.classList.contains('off')?0.75:0.78);
  el.classList.toggle('off',!on); el.classList.toggle('low',fr<0.25);
  h('a'+k).style.strokeDashoffset=String(106.81*(1-fr)); h('t'+k).textContent=txt;
}
/**
 * Anzeige von Spieler p auffrischen: Stufe, Leisten, Status, Familie, Aufträge, Punkte, Fähigkeitenleiste, Ziel.
 * Mitspieler haben dieselbe Anzeige als Kopie (coop.js hEl).
 * @param {import('./player.js').Player} [p]
 */
function updateUI(p=P){
  const h=id=>hEl(p,id), me=p===P;
  h('lvl').textContent=(me?'':nameOf(p)+' · ')+'Stufe '+p.L.lvl+(S.gen>1?' · Gen. '+S.gen:'');
  if(me) renderGoals(); else { h('goalBox').innerHTML=$('goalBox').innerHTML; h('goalBox').style.display=tutActive(p)?'none':'block'; }
  h('size').textContent=(W.rain>0.3?(W.storm?'Gewitter · ':'Regen · '):dayF>0.5?'Tag · ':'Nacht · ')+clockStr()+' · '+(p.L.lvl<4?'Jungtier':p.L.lvl<8?'Halbstark':oldF(p.L)>0?'Alt':p.L.lvl<12?'Ausgewachsen':'Alpha')+(p.L.lvl>=8?' · noch '+Math.max(1,Math.ceil((DIE_AT(p.L)-p.L.age)/60))+' min':'');
  const mh=maxHp(p.L), ms=maxSt(p.L), xn=xpNeed(p.L.lvl), th=p.L.thirst??100;
  gauge(h,'Hp',p.hp/mh,true,Math.max(0,Math.ceil(p.hp))+'/'+mh);
  gauge(h,'St',p.st/ms,false,Math.floor(p.st)+'/'+ms);
  gauge(h,'Hu',p.L.hunger/100,false,Math.round(p.L.hunger)+' %');
  gauge(h,'Th',th/100,p.drinking,p.drinking?'trinkt':Math.round(th)+' %');
  h('bXp').style.width=(p.L.xp/xn*100)+'%'; h('tXp').textContent=p.L.xp+' / '+xn+' EP';
  const stEl=h('status');
  let nt=p.tree==null?nearestTree(p):-1; if(nt>=0&&p.L.b.climb<1&&!trees[nt].cave&&!trees[nt].kopje?.small) nt=-1;   // in eine Höhle und auf kleine Felsen geht es auch ohne Klettern
  const sm=(!me||players.length>1||touchUI()||padUI()||window.innerWidth<=820||window.innerHeight<=520)&&!hudExp;
  // Statuszeile nur für Einsteiger (erste Generation, Jungtier): erfahrene Spieler brauchen sie nicht
  const newbie=(S.gen||1)<=1&&p.L.lvl<4; stEl.style.display=newbie?'':'none';
  const setSt=(long,short,col)=>{ if(!newbie) return; stEl.textContent='● '+(sm?short:long); stEl.style.color=col; };
  const ctx=me?context():mateContextInfo(p);
  if(ctx) setSt('F: '+ctx.label,ctx.label+' möglich','#ff9ad0');
  else if(p.tree!=null){ const t=trees[p.tree];
    if(t&&t.cave) setSt(p.safe?'Versteckt in der Höhle – E: hinaus':'Geht in die Höhle …',p.safe?'In der Höhle':'In die Höhle …','var(--green)');
    else if(p.safe){ const on=t&&t.kopje?(t.kopje.termite?'dem Termitenhügel':'dem Felsen'):'dem Baum'; setSt('Sicher auf '+on+' – E: runter · Leertaste: Sprung von oben','Sicher auf '+on,'var(--green)'); } else setSt('Klettert …','Klettert …','var(--green)'); }
  else if(nt>=0){ const t=trees[nt]; if(t.cave) setSt('Höhle – E zum Hineingehen','Höhle: hinein','var(--green)'); else if(t.kopje){ if(t.kopje.termite) setSt('Termitenhügel in Reichweite – E zum Hinaufspringen','Termitenhügel: hinauf','var(--green)'); else setSt('Felsen in Reichweite – E zum Klettern','Felsen: klettern','var(--green)'); } else setSt('Baum in Reichweite – E zum Klettern','Baum: klettern','var(--green)'); }
  else if(p.grass&&(p.sneak||p.L.lvl<4)){ const w=thornAt(p.x,p.z)?'im Dorngestrüpp':'im hohen Gras'; setSt(p.sneak?'Versteckt '+w:'Versteckt '+w+' – als Jungtier auch ohne Schleichen','Versteckt','var(--green)'); }
  else if(p.grass) setSt('Im Gras – schleiche (C), um dich zu verstecken','Im Gras – schleichen!','var(--mut)');
  else if(p.sneak) setSt('Schleicht','Schleicht','var(--gold)');
  else setSt('Sichtbar','Sichtbar','var(--mut)');
  // Familie
  const cb=h('cubBox'), cu=S.cub;
  const kid=kidMode();
  if(cu||S.preg>0||(canMate()&&seekT<15)||kid){
    const ki=kidOf(p)||{full:denFull(),hp:1,grow:cu?cu.grow:0}, own=!!kidOf(p), kg=ki.grow;   // eigenes Junges dieses Spielers (sonst die Geschwister im Bau)
    cb.style.display='block'; h('cubBars').style.display=cu&&kg<1?'block':'none'; let msg='';
    if(cu&&kg<1){
      h('cubT').textContent=(own?'Dein Junges':'Geschwister')+' · satt '+Math.round(ki.full)+' % · groß '+Math.round(kg*100)+' %'+(kg<LEARN_AT?' · Lehrzeit ab 25 %':kg<SWITCH_AT?' · Wechsel ab 50 %':' · halbstark'); h('foodT').textContent=S.food>0?'Vorrat '+S.food:'';
      h('bCf').style.width=ki.full+'%'; h('bCg').style.width=(kg*100)+'%';
      msg=G.raider?(G.raider.found?'Dein Junges wird angegriffen!':'Räuber sucht dein Junges!'):ki.full<=0?'Dein Junges verhungert!':ki.hp<1?'Leben des Jungen: '+Math.max(0,Math.round(ki.hp*100))+' %':ki.full<25?'Dein Junges hat Hunger':kg>=LEARN_AT?(followerOf(p)?(followerOf(p).wait?'Wartet auf dich · ':'Kommt mit · ')+learnText(p):'Am Bau abholen und mit auf die Jagd nehmen'):'';
    } else if(cu&&own){ h('cubT').textContent='Dein Junges ist ausgewachsen'; h('foodT').textContent=followerOf(p)?'bei dir: Aktionstaste zum Übernehmen':'am Bau übernehmen'; }
    else if(cu){ h('cubT').textContent='Geschwister am Bau'; h('foodT').textContent=''; }
    else if(S.preg>0){ h('cubT').textContent='Junges kommt bald im Bau zur Welt'; h('foodT').textContent=''; }
    else if(canMate()){ h('cubT').textContent=S.partner?'Dein Partner wartet':'Partner suchen'; h('foodT').textContent='rosa Punkt auf der Spürkarte'; }
    else { h('cubT').textContent='Eltern: '+((S.p1?1:0)+(S.p2?1:0)); h('foodT').textContent='bringen Futter'; }
    h('cubMsg').textContent=msg;
  } else cb.style.display='none';
  if(me&&touchUI()){ const fb=$('tbF'); fb.style.display=ctx?'block':'none'; if(ctx) fb.textContent=ctx.label; }
  const ch=h('ctxHint'), rv=reviveHint(p), key=(!me||padUI())?xb('Ⓧ'):'F';
  if(rv){   // Mitspieler am Boden: Hinweis mit Fortschritt beim Halten
    ch.style.display='block';
    ch.innerHTML=rv.close?key+' halten: '+esc(rv.name)+' wiederbeleben'+(rv.progress>0?' · noch '+rv.left.toFixed(1)+' s':'')+'<div class="bar" style="margin-top:4px;height:6px"><i style="width:'+Math.round(rv.progress*100)+'%;background:#8fe07a"></i></div>'
      :esc(rv.name)+' liegt am Boden – geh hin und halte '+key;
  } else { ch.style.display=ctx?'block':'none'; if(ctx) ch.innerHTML=(!me||padUI())?xb('Ⓧ')+' – '+esc(ctx.label):touchUI()?'Aktionsknopf: '+esc(ctx.label):'F – '+esc(ctx.label); }
  if(me) $('tapHelp').style.display=(touchUI()&&G.started&&!G.paused&&tapLearned<2)?'block':'none';
  const pe=h('pts'); if(p.L.pts>0){ pe.style.display='block'; pe.textContent='+'+p.L.pts+(sm?' Pkt':' Punkt'+(p.L.pts===1?'':'e')+' · Tab'); } else pe.style.display='none';
  h('cdP').style.width=(1-p.pcd/1.3)*100+'%';
  h('cdRbox').style.opacity=p.L.b.roar?1:0.35; h('cdR').style.width=p.L.b.roar?(1-p.rcd/(22-3*p.L.b.roar))*100+'%':'0%';
  h('cdEbox').style.opacity=p.L.b.climb?1:0.35; h('cdE').style.width=(p.tree!=null?p.climbT*100:nt>=0?100:0)+'%';
  if(me&&touchUI()){
    // Knopf sagt, was er gerade tut: in die Höhle bzw. hinaus, auf den Felsen, klettern, herunter; ohne Ziel blass
    const tt=p.tree!=null?trees[p.tree]:nt>=0?trees[nt]:null, lab=p.tree!=null?(tt&&tt.cave?'Hinaus':'Runter'):tt&&tt.cave?'Höhle':tt&&tt.kopje?(tt.kopje.termite?'Hügel':'Felsen'):'Klettern';
    if($('tbE').textContent!==lab) $('tbE').textContent=lab;
    $('tbE').style.opacity=p.L.b.climb||p.tree!=null||nt>=0?1:0.35; $('tbE').classList.toggle('on',p.tree!=null); $('tbC').classList.toggle('on',p.sneak); $('tbR').style.opacity=p.L.b.roar?1:0.35;
    const rf=p.L.b.roar?1-p.rcd/(22-3*p.L.b.roar):0, tr=$('tbR'); tr.style.setProperty('--cd',rf.toFixed(3)); tr.classList.toggle('ready',rf>=1&&p.L.b.roar>0); }
  // Ziel
  let best=null, bd=28;
  if(G.lastHitT>0&&G.lastHit&&!G.lastHit.dead) best=G.lastHit;
  else for(const a of animals){ if(a.dead||!a.g.visible) continue; const d=Math.hypot(a.x-p.x,a.z-p.z); if(d<bd){ bd=d; best=a; } }
  const te=h('target');
  if(best){ te.style.display='block'; h('tName').textContent=(best.fur&&best.fur.albino?'Albino-':'')+best.sp.n; h('bT').style.width=Math.max(0,best.hp/best.sp.hp*100)+'%';
    const tg=h('tTag'); const hostile=best.sp.hunt&&p.L.lvl<best.sp.hunt;
    if(best.sp.friend){ const fi=fam.indexOf(best); tg.textContent=fi===0?'· dein Partner':fi<3?'· dein Elterntier':'· Artgenosse'; tg.style.color='#ff9ad0'; }
    else if(best.sp.human){ tg.textContent='· schießt – vertreib ihn!'; tg.style.color='var(--red)'; }
    else if(hostile){ tg.textContent='· Gefahr – jagt dich!'; tg.style.color='var(--red)'; }
    else if(best.sp.fight){ tg.textContent='· wehrt sich'; tg.style.color='var(--gold)'; }
    else { tg.textContent='· Beute'; tg.style.color='var(--green)'; }
  } else te.style.display='none';
}
/* Spürkarte: geladene Gras- und Wasserflächen sowie Tiere in Reichweite jeder Ansicht. */
 const RADAR_COL=['#ff7ab8','#ff5a3c','#f2b84b','#9be07f'];
/**
 * Spürkarte von Spieler p auf die Zeichenfläche cv (Kontext ctx): Gelände, Tiere, Kadaver, Junges, Mitspieler, Wahrnehmungskreis, Wind.
 * Ohne Angaben: die große Spürkarte von Spieler 1.
 * @param {import('./player.js').Player} [p]
 */
function drawRadar(p=P,cv=/** @type {HTMLCanvasElement} */(hEl(p,'rc')),ctx=p===P?rc:cv.getContext('2d')){
  const rc=ctx, css=cv.clientWidth||140, want=Math.round(css*Math.min(window.devicePixelRatio||1,2));
  const cvA=/** @type {any} */(cv); if(want>0&&want!==cvA._px){ cvA._px=want; cv.width=cv.height=want; }
  const W=cv.width||280, R=45+22*p.L.b.nose+25*tf('nase',p.L), k=W/2/R, sc=W/280;
  rc.setTransform(1,0,0,1,0,0); rc.clearRect(0,0,W,W); rc.fillStyle='rgba(30,50,25,.55)'; rc.fillRect(0,0,W,W);
  rc.save(); rc.translate(W/2,W/2); rc.rotate(p.cam.yaw);
  function drawAreas(areas,color){
    rc.fillStyle=color;
    rc.beginPath();
    for(const area of areas){
      if(area.burnt) continue;
      const dx=area.x-p.x, dz=area.z-p.z;
      if(Math.hypot(dx,dz)>R+area.r) continue;
      rc.moveTo((dx+area.r)*k,dz*k); rc.arc(dx*k,dz*k,area.r*k,0,Math.PI*2);
    }
    rc.fill();
  }
  drawAreas(patches,'rgba(120,190,90,.35)');
  drawAreas([...PONDS,...streamedPonds,...riverMarks(p.x,p.z,R)],'rgba(90,160,200,.55)');
  // Zuhause: Haus-Zeichen am Bau, außerhalb der Reichweite am Rand der Spürkarte
  { let dx=CUB_HOME.x-p.x, dz=CUB_HOME.z-p.z; const d=Math.hypot(dx,dz), rim=R*0.8; if(d>rim){ dx*=rim/d; dz*=rim/d; }
    rc.save(); rc.translate(dx*k,dz*k); rc.rotate(-p.cam.yaw); const u=11*sc;
    rc.fillStyle='rgba(20,16,10,.75)'; rc.beginPath(); rc.arc(0,0,u*1.55,0,6.283); rc.fill();
    rc.fillStyle='#f2b84b'; rc.beginPath(); rc.moveTo(-u,-0.1*u); rc.lineTo(0,-u); rc.lineTo(u,-0.1*u); rc.closePath(); rc.fill();
    rc.fillRect(-0.7*u,-0.1*u,1.4*u,0.95*u); rc.fillStyle='rgba(20,16,10,.9)'; rc.fillRect(-0.2*u,0.3*u,0.4*u,0.55*u); rc.restore(); }
  // Weitere Zeichen: verlassene Baue (kleines Haus mit Generation), nächste Höhle für einen eigenen Bau, Funde.
  // Außerhalb der Reichweite stehen sie am Rand – von den alten Bauen nur die zwei nächsten, damit es übersichtlich bleibt
  { const mark=(x,z,u,rim,fn)=>{ let dx=x-p.x, dz=z-p.z; const d=Math.hypot(dx,dz), m=R*0.8; if(d>m){ if(!rim) return; dx*=m/d; dz*=m/d; }
      rc.save(); rc.translate(dx*k,dz*k); rc.rotate(-p.cam.yaw); rc.fillStyle='rgba(20,16,10,.7)'; rc.beginPath(); rc.arc(0,0,u*1.5,0,6.283); rc.fill(); fn(u); rc.restore(); };
    const txt=(t,u,col,y=0.08)=>{ rc.fillStyle=col; rc.font='bold '+Math.round(u*1.7)+'px sans-serif'; rc.textAlign='center'; rc.textBaseline='middle'; rc.fillText(t,0,u*y); };
    const far=d=>Math.hypot(d.x-p.x,d.z-p.z);
    oldDens().sort((a,b)=>far(a)-far(b)).forEach((d,i)=>mark(d.x,d.z,8*sc,i<2,u=>{ rc.fillStyle=eldersAlive(d)?'#ff9ad0':'#b9b7a6'; rc.beginPath(); rc.moveTo(-u*1.1,-0.1*u); rc.lineTo(0,-u*1.1); rc.lineTo(u*1.1,-0.1*u); rc.lineTo(u*0.8,-0.1*u); rc.lineTo(u*0.8,u); rc.lineTo(-u*0.8,u); rc.lineTo(-u*0.8,-0.1*u); rc.closePath(); rc.fill();
      rc.fillStyle='#1a140c'; rc.font='bold '+Math.round(u*1.1)+'px sans-serif'; rc.textAlign='center'; rc.textBaseline='middle'; rc.fillText(String(d.g0),0,u*0.42); }));
    const q=p===P||p.L.lvl>=8?denQuest():null; if(q) mark(q.x,q.z,8.5*sc,true,u=>{ rc.fillStyle='#8ad4ef'; rc.beginPath(); rc.arc(0,u*0.75,u*0.95,Math.PI,0); rc.closePath(); rc.fill(); rc.fillStyle='#14100c'; rc.beginPath(); rc.arc(0,u*0.75,u*0.45,Math.PI,0); rc.closePath(); rc.fill(); });
    for(const f of knownFinds()) mark(f.x,f.z,6*sc,false,u=>txt('★',u,'#ffd27a'));
    const fh=findHint(p); if(fh) mark(fh.x,fh.z,7.5*sc,true,u=>txt('?',u,'#ffd27a')); }
  { const f=followerOf(p); if(f){ let dx=f.x-p.x, dz=f.z-p.z, d=Math.hypot(dx,dz), u=5.5*sc;
    if(d<=R){ rc.fillStyle='#ff7ab8'; rc.beginPath(); rc.arc(dx*k,dz*k,4.5*sc,0,6.283); rc.fill(); }
    else { const r=R*0.8; dx=dx/d*r; dz=dz/d*r; rc.save(); rc.translate(dx*k,dz*k); rc.rotate(Math.atan2(dz,dx));
      rc.fillStyle='rgba(20,16,10,.85)'; rc.beginPath(); rc.arc(0,0,u*1.7,0,6.283); rc.fill();
      rc.fillStyle='#ff7ab8'; rc.beginPath(); rc.moveTo(u*1.5,0); rc.lineTo(-u,-u); rc.lineTo(-u,u); rc.closePath(); rc.fill(); rc.restore(); }
  } }
  for(let g=0;g<4;g++){
    rc.fillStyle=RADAR_COL[g]; rc.beginPath(); let any=false;
    for(let i=0;i<animals.length;i++){ const a=animals[i]; if(a.dead||a.hidden||(a.sp.friend&&!a.g.visible)) continue; if(a.state==='lurk'&&Math.abs(a.x-p.x)+Math.abs(a.z-p.z)>18) continue;
      const hostile=a.sp.hunt&&p.L.lvl<a.sp.hunt, grp=a.sp.friend?0:hostile?1:a.sp.fight?2:3; if(grp!==g) continue;
      const dx=a.x-p.x, dz=a.z-p.z; if(dx*dx+dz*dz>R*R) continue;
      const r=Math.max(4,a.sp.size*6)*sc; rc.moveTo(dx*k+r,dz*k); rc.arc(dx*k,dz*k,r,0,6.283); any=true; }
    if(any) rc.fill();
  }
  // Mitspieler als Punkte in ihrer Farbe (am Boden: blinkend)
  for(const q of players){ if(q===p) continue; const dx=q.x-p.x, dz=q.z-p.z; if(dx*dx+dz*dz>R*R||(q.dead&&Math.floor(performance.now()/300)%2)) continue;
    rc.fillStyle=PCOL[(q.num||1)-1]; rc.strokeStyle='#000'; rc.lineWidth=2*sc; rc.beginPath(); rc.arc(dx*k,dz*k,7*sc,0,6.283); rc.fill(); rc.stroke(); }
  rc.fillStyle='#b07040'; for(const a of animals){ if(!a.carc) continue; const dx=a.x-p.x, dz=a.z-p.z; if(dx*dx+dz*dz<R*R) rc.fillRect(dx*k-4*sc,dz*k-4*sc,8*sc,8*sc); }
  rc.restore();
  // Wahrnehmungskreis: ab hier bemerken dich Raubtiere (rot) bzw. Beute (grün); schrumpft beim Schleichen und im Gras
  let sense=0; for(const sp of SPECIES){ if(sp.hunt&&p.L.lvl<sp.hunt&&sp.sense>sense) sense=sp.sense; }
  const danger=sense>0; if(!danger) sense=24;
  const base=sense*p.hidden*D().sense;
  rc.save(); rc.translate(W/2,W/2); rc.rotate(p.cam.yaw);
  if(base*k>3){ rc.strokeStyle=danger?'rgba(255,110,80,.9)':'rgba(155,224,127,.9)'; rc.lineWidth=3*sc; rc.setLineDash([9*sc,7*sc]); rc.beginPath();
    for(let i=0;i<=48;i++){ const t=i/48*6.283, ux=Math.cos(t), uz=Math.sin(t), r=Math.min(base*windMulDir(ux,uz),R)*k; if(i) rc.lineTo(ux*r,uz*r); else rc.moveTo(ux*r,uz*r); }
    rc.stroke(); rc.setLineDash([]); }
  // Windpfeil am Rand: zeigt, wohin der Wind weht
  { const wx=windU.value.x, wz=windU.value.y, rr=W*0.4, bx=-wx*rr, bz=-wz*rr, px=-wz, pz=wx, L=14*sc;
    rc.fillStyle='rgba(150,205,255,.95)'; rc.beginPath(); rc.moveTo(bx+wx*L,bz+wz*L); rc.lineTo(bx+px*L*0.55,bz+pz*L*0.55); rc.lineTo(bx-px*L*0.55,bz-pz*L*0.55); rc.fill(); }
  // Norden (−z in der Welt) am Rand: N in einem dunklen Kreis, immer aufrecht
  { const ny=-W*0.42, u=10*sc; rc.save(); rc.translate(0,ny); rc.rotate(-p.cam.yaw);
    rc.fillStyle='rgba(20,16,10,.75)'; rc.beginPath(); rc.arc(0,0,u*1.25,0,6.283); rc.fill();
    rc.fillStyle='#fff'; rc.font='bold '+Math.round(u*1.6)+'px sans-serif'; rc.textAlign='center'; rc.textBaseline='middle'; rc.fillText('N',0,u*0.08); rc.restore(); }
  rc.restore();
  rc.fillStyle='#fff'; rc.beginPath(); rc.moveTo(W/2,W/2-11*sc); rc.lineTo(W/2+7*sc,W/2+8*sc); rc.lineTo(W/2-7*sc,W/2+8*sc); rc.fill();
}

export { PCOL, drawRadar, updateCamera, updateCross, updateUI, updateWarn, warnArrows };
