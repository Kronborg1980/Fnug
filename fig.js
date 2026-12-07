/* Fnug-træning: øvelser og animerede figurer fra MadBasen (Lasses egen, originale grafik), i Fnugs farver */
(function(){
const J = ["h","n","p","eL","hL","eR","hR","kL","fL","kR","fR","tL","tR"];
const P = (o) => o;
const shift = (pose, dx, dy, only) => { const r = {}; for (const k in pose) r[k] = (!only || only.includes(k)) ? [pose[k][0] + dx, pose[k][1] + dy] : pose[k].slice(); return r; };
const merge = (a, b) => ({ ...a, ...b });

/* base poses (viewBox 0 0 200 200, floor at y = 178) */
const STAND_S = P({ h:[100,36], n:[100,54], p:[100,104], eL:[98,79], hL:[100,103], eR:[102,79], hR:[104,103], kL:[98,140], fL:[98,177], kR:[102,140], fR:[104,177] });
const STAND_HIPS = merge(STAND_S, { eL:[84,80], hL:[101,101], eR:[86,80], hR:[103,101] });
const STAND_F = P({ h:[100,36], n:[100,54], p:[100,104], eL:[86,78], hL:[82,102], eR:[114,78], hR:[118,102], kL:[93,140], fL:[91,177], kR:[107,140], fR:[109,177] });
const JJ_OPEN = P({ h:[100,32], n:[100,50], p:[100,100], eL:[80,34], hL:[70,14], eR:[120,34], hR:[130,14], kL:[85,136], fL:[72,175], kR:[115,136], fR:[128,175] });
const SQ_UP = merge(STAND_S, { eL:[122,58], hL:[146,60], eR:[124,58], hR:[148,60] });
const SQ_DOWN = P({ h:[108,70], n:[98,86], p:[76,130], eL:[120,90], hL:[144,92], eR:[122,88], hR:[146,90], kL:[108,140], fL:[100,177], kR:[112,138], fR:[104,177] });
const PU_UP = P({ h:[170,126], n:[154,134], p:[106,152], eL:[153,156], hL:[152,177], eR:[156,156], hR:[155,177], kL:[72,164], fL:[38,176], kR:[74,164], fR:[40,176], tL:[36,178], tR:[38,178] });
const PU_DOWN = P({ h:[172,152], n:[156,158], p:[108,166], eL:[134,172], hL:[152,177], eR:[136,170], hR:[155,177], kL:[73,171], fL:[38,176], kR:[75,171], fR:[40,176], tL:[36,178], tR:[38,178] });
const KP_UP = P({ h:[160,120], n:[146,128], p:[100,152], eL:[146,152], hL:[146,177], eR:[148,152], hR:[148,177], kL:[70,176], fL:[44,160], kR:[72,176], fR:[46,160], tL:[36,154], tR:[38,154] });
const KP_DOWN = merge(KP_UP, { h:[164,146], n:[150,152], p:[102,164], eL:[130,166], hL:[146,177], eR:[132,165], hR:[148,177] });
const CR_A = P({ h:[44,166], n:[60,170], p:[110,172], eL:[60,150], hL:[46,160], eR:[62,150], hR:[48,160], kL:[134,142], fL:[156,176], kR:[137,140], fR:[159,176] });
const CR_B = merge(CR_A, { h:[66,136], n:[76,150], eL:[78,128], hL:[64,134], eR:[80,128], hR:[66,134] });
const PL_A = P({ h:[170,146], n:[154,152], p:[106,160], eL:[150,176], hL:[176,177], eR:[152,176], hR:[178,177], kL:[72,168], fL:[38,176], kR:[74,168], fR:[40,176], tL:[36,178], tR:[38,178] });
const PL_B = merge(PL_A, { h:[170,144], n:[154,150], p:[106,157] });
const MC_1 = merge(PU_UP, { p:[106,146], kR:[132,150], fR:[114,170], tR:[122,174] });
const MC_2 = merge(PU_UP, { p:[106,146], kL:[130,150], fL:[112,170], tL:[120,174] });
const LU_DOWN = P({ h:[100,62], n:[100,80], p:[100,128], eL:[86,104], hL:[103,124], eR:[88,104], hR:[105,124], kL:[90,160], fL:[64,172], tL:[56,178], kR:[128,140], fR:[130,177] });
const GB_A = P({ h:[40,168], n:[56,172], p:[104,174], eL:[78,175], hL:[100,176], eR:[80,175], hR:[102,176], kL:[128,144], fL:[140,176], kR:[131,142], fR:[143,176] });
const GB_B = merge(GB_A, { p:[100,146], kL:[132,140], kR:[135,138] });
const HK_1 = merge(STAND_F, { h:[100,33], n:[100,51], p:[100,101], kL:[92,116], fL:[92,150], eR:[116,70], hR:[112,56], eL:[86,80], hL:[82,104] });
const HK_2 = merge(STAND_F, { h:[100,33], n:[100,51], p:[100,101], kR:[108,116], fR:[108,150], eL:[84,70], hL:[88,56], eR:[114,80], hR:[118,104] });
const LR_A = P({ h:[38,168], n:[54,172], p:[104,174], eL:[76,176], hL:[98,177], eR:[78,176], hR:[100,177], kL:[139,175], fL:[174,176], kR:[139,174], fR:[174,175], tL:[178,170], tR:[178,169] });
const LR_M = merge(LR_A, { kL:[129,149], fL:[153,124], kR:[130,148], fR:[154,123], tL:[160,120], tR:[161,119] });
const LR_B = merge(LR_A, { kL:[108,139], fL:[112,104], kR:[109,138], fR:[113,103], tL:[120,100], tR:[121,99] });
const SM_A = P({ h:[160,170], n:[146,174], p:[98,176], eL:[168,176], hL:[188,176], eR:[170,175], hR:[190,175], kL:[64,176], fL:[30,176], kR:[64,175], fR:[30,175], tL:[26,170], tR:[26,169] });
const SM_B = merge(SM_A, { h:[160,158], n:[146,166], eL:[166,156], hL:[184,146], eR:[168,155], hR:[186,145], kL:[64,170], fL:[32,160], kR:[64,169], fR:[32,159], tL:[26,154], tR:[26,153] });
const WS_A = P({ h:[80,74], n:[78,92], p:[78,140], eL:[92,114], hL:[108,134], eR:[94,114], hR:[110,134], kL:[110,140], fL:[110,177], kR:[113,140], fR:[113,177] });
const WS_B = merge(WS_A, { h:[80,75], n:[78,93] });
const CA_B = merge(shift(STAND_HIPS, 0, -9), { tL:[107,178], tR:[113,178] });
const BU_SQH = P({ h:[118,104], n:[108,116], p:[82,140], eL:[116,140], hL:[120,176], eR:[118,140], hR:[122,176], kL:[108,138], fL:[98,177], kR:[111,136], fR:[100,177] });
const JUMP = merge(shift(STAND_S, 0, -12), { eL:[114,26], hL:[126,8], eR:[116,26], hR:[128,8] });
const FL_A = merge(LR_A, { h:[44,160], n:[58,168], kL:[136,162], fL:[168,154], tL:[172,148], kR:[137,168], fR:[171,166], tR:[175,160] });
const FL_B = merge(FL_A, { kL:[137,168], fL:[171,166], tL:[175,160], kR:[136,162], fR:[168,154], tR:[172,148] });
const AC = (dy, dx) => merge(STAND_F, { eL:[79 - dx / 2, 54 + dy / 2], hL:[57 - dx, 54 + dy], eR:[121 + dx / 2, 54 + dy / 2], hR:[143 + dx, 54 + dy] });
const FF_A = P({ h:[132,160], n:[124,146], p:[98,104], eL:[122,160], hL:[116,176], eR:[124,160], hR:[118,176], kL:[99,140], fL:[99,177], kR:[101,140], fR:[101,177] });
const FF_B = merge(FF_A, { h:[134,164], n:[126,150], eL:[123,163], hL:[118,177], eR:[125,163], hR:[120,177] });
const CO_A = P({ h:[154,166], n:[140,170], p:[96,176], eL:[128,172], hL:[142,177], eR:[130,171], hR:[144,177], kL:[62,176], fL:[28,176], kR:[62,175], fR:[28,175], tL:[24,170], tR:[24,169] });
const CO_B = merge(CO_A, { h:[146,128], n:[136,142], eL:[140,160], hL:[142,177], eR:[142,159], hR:[144,177] });

/* the exercise library.  type: reps (count cycles) or time (seconds).  dur = ms per cycle */
const EX = {
  jj:      { n:"Sprællemand", v:"f", type:"time", dur:900, met:8, mus:"Hele kroppen · kondition", frames:[STAND_F, JJ_OPEN], steps:["Stå med samlede ben og armene ned langs siden.", "Hop benene ud og sving armene over hovedet.", "Hop tilbage til start – hold et jævnt tempo."] },
  squat:   { n:"Squat", v:"s", type:"reps", dur:2200, met:5, mus:"Lår · balder", frames:[SQ_UP, SQ_DOWN], steps:["Stå med fødderne i skulderbredde.", "Sæt numsen bagud, som om du sætter dig på en stol – hold ryggen lige.", "Gå ned til lårene er vandrette, og pres op gennem hælene."] },
  pushup:  { n:"Armstrækning", v:"s", type:"reps", dur:2200, met:8, mus:"Bryst · arme · core", frames:[PU_UP, PU_DOWN], steps:["Hænderne lidt bredere end skuldrene, kroppen i en lige linje.", "Sænk brystet mod gulvet med albuerne skråt bagud.", "Pres dig op igen – spænd maven hele vejen."] },
  kneepush:{ n:"Armstrækning på knæ", v:"s", type:"reps", dur:2000, met:4, mus:"Bryst · arme", frames:[KP_UP, KP_DOWN], steps:["Som almindelig armstrækning, men med knæene i gulvet.", "Hold en lige linje fra knæ til hoved.", "Perfekt til at bygge styrke op."] },
  crunch:  { n:"Mavebøjning", v:"s", type:"reps", dur:1900, met:3.8, mus:"Mave", frames:[CR_A, CR_B], steps:["Lig på ryggen med bøjede knæ og hænderne ved ørerne.", "Rul skuldrene op fra gulvet med mavemusklerne.", "Sænk langsomt ned – træk ikke i nakken."] },
  plank:   { n:"Planke", v:"s", type:"time", dur:3200, met:4, mus:"Core · skuldre", frames:[PL_A, PL_B], steps:["Albuerne under skuldrene, underarmene i gulvet.", "Løft kroppen så den er helt lige fra hoved til hæl.", "Spænd mave og balder – og husk at trække vejret."] },
  mclimb:  { n:"Bjergbestiger", v:"s", type:"time", dur:800, met:8, mus:"Core · kondition", frames:[MC_1, MC_2], steps:["Start i armstræk-position med strakte arme.", "Træk skiftevis knæene hurtigt op mod brystet.", "Hold hofterne lave og ryggen lige."] },
  lunge:   { n:"Udfaldsskridt", v:"s", type:"reps", dur:2400, met:5, mus:"Lår · balder · balance", frames:[STAND_HIPS, LU_DOWN], steps:["Tag et langt skridt frem.", "Sænk bagerste knæ mod gulvet – forreste knæ over anklen.", "Pres tilbage og skift ben hver gang."] },
  bridge:  { n:"Bækkenløft", v:"s", type:"reps", dur:2200, met:3.5, mus:"Balder · baglår · lænd", frames:[GB_A, GB_B], steps:["Lig på ryggen med bøjede knæ og fødderne i gulvet.", "Løft hoften op, til kroppen er lige fra knæ til skuldre.", "Klem numsen sammen i toppen og sænk roligt."] },
  hknees:  { n:"Høje knæløft", v:"f", type:"time", dur:650, met:8, mus:"Kondition · hoftebøjere", frames:[HK_1, HK_2], steps:["Løb på stedet.", "Løft knæene op til hoftehøjde.", "Brug armene aktivt – hold tempoet højt."] },
  legraise:{ n:"Benløft", v:"s", type:"reps", dur:2600, met:3.8, mus:"Nedre mave", frames:[LR_A, LR_M, LR_B, LR_M], steps:["Lig på ryggen med strakte ben og armene langs siden.", "Løft benene op til lodret med samlede ben.", "Sænk langsomt – lad ikke lænden slippe gulvet."] },
  superman:{ n:"Superman", v:"s", type:"reps", dur:2600, met:3.5, mus:"Lænd · balder · skuldre", frames:[SM_A, SM_B], steps:["Lig på maven med strakte arme foran dig.", "Løft arme, bryst og ben fra gulvet samtidig.", "Hold et øjeblik i toppen og sænk roligt."] },
  wallsit: { n:"Vægsiddning", v:"s", type:"time", dur:3200, met:4, mus:"Lår", wall:true, frames:[WS_A, WS_B], steps:["Stil dig med ryggen mod en væg.", "Glid ned til knæene er i 90 grader.", "Bliv siddende – ryggen helt ind mod væggen."] },
  calf:    { n:"Tåhævninger", v:"s", type:"reps", dur:1400, met:3, mus:"Lægge", frames:[STAND_HIPS, CA_B], steps:["Stå oprejst med hænderne i siden.", "Gå op på tæerne så højt du kan.", "Sænk langsomt hælene ned igen."] },
  burpee:  { n:"Burpees", v:"s", type:"reps", dur:3400, met:9, mus:"Hele kroppen · kondition", frames:[STAND_S, BU_SQH, PU_UP, BU_SQH, JUMP], steps:["Gå ned i squat og sæt hænderne i gulvet.", "Hop benene bagud til armstræk-position.", "Hop fødderne frem igen og spring op med armene over hovedet."] },
  sqjump:  { n:"Squat-hop", v:"s", type:"reps", dur:1700, met:8, mus:"Lår · balder · eksplosivitet", frames:[SQ_DOWN, JUMP], steps:["Gå ned i squat.", "Spring eksplosivt op og stræk armene.", "Land blødt og gå direkte ned i næste squat."] },
  flutter: { n:"Saksespark", v:"s", type:"time", dur:700, met:4, mus:"Nedre mave", frames:[FL_A, FL_B], steps:["Lig på ryggen, løft hovedet og benene lidt fra gulvet.", "Spark skiftevis benene op og ned i små bevægelser.", "Hold lænden presset mod gulvet."] },
  arms:    { n:"Armcirkler", v:"f", type:"time", dur:1400, met:2.5, mus:"Skuldre · opvarmning", frames:[AC(-8, 0), AC(0, 6), AC(8, 0), AC(0, -6)], steps:["Stræk armene ud til siden i skulderhøjde.", "Lav små cirkler fremad.", "Skift retning halvvejs."] },
  fold:    { n:"Fremadbøjning", v:"s", type:"time", dur:4200, met:2.3, mus:"Stræk · baglår · ryg", frames:[FF_A, FF_B], steps:["Stå med let bøjede knæ.", "Bøj langsomt forover og lad armene hænge mod gulvet.", "Træk vejret dybt og slap af i nakken."] },
  cobra:   { n:"Kobra", v:"s", type:"time", dur:4200, met:2.3, mus:"Stræk · mave · ryg", frames:[CO_A, CO_B], steps:["Lig på maven med hænderne under skuldrene.", "Pres overkroppen op med strakte arme – hofterne bliver i gulvet.", "Kig let op og træk vejret roligt."] }
};

/* ---------- drawing ---------- */
const ease = (t) => (1 - Math.cos(Math.PI * t)) / 2;
function poseAt(ex, ms){
  const fr = ex.frames, n = fr.length, cyc = ((ms % ex.dur) + ex.dur) % ex.dur / ex.dur * n;
  const i = Math.floor(cyc), t = ease(cyc - i), a = fr[i], b = fr[(i + 1) % n], out = {};
  for (const k of J) { const A = a[k] || toe(a, k, ex.v), B = b[k] || toe(b, k, ex.v); if (A && B) out[k] = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]; }
  return out;
}
function toe(pose, k, v){
  if (k === "tL" && pose.fL) return v === "f" ? [pose.fL[0] - 6, pose.fL[1] + 1] : [pose.fL[0] + 9, Math.min(178, pose.fL[1] + 1)];
  if (k === "tR" && pose.fR) return v === "f" ? [pose.fR[0] + 6, pose.fR[1] + 1] : [pose.fR[0] + 9, Math.min(178, pose.fR[1] + 1)];
  return null;
}
let figId = 0;
/* crop the empty sky above floor exercises (used in the big player view) */
function figBox(ex){
  let y = 200; ex.frames.forEach(f => Object.values(f).forEach(pt => { y = Math.min(y, pt[1]); }));
  const top = Math.max(0, Math.min(y - 26, 110));
  return `0 ${top} 200 ${200 - top}`;
}
function figSVG(exId, cls=""){
  const ex = EX[exId], id = "fg" + (++figId);
  return `<svg class="fig ${cls}" viewBox="${cls.includes("huge") ? figBox(ex) : "0 0 200 200"}" data-ex="${exId}" aria-label="Animation: ${ex.n}" role="img">
    <defs><linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="40" y1="20" x2="170" y2="180"><stop offset="0" stop-color="#FFC09A"/><stop offset="1" stop-color="#FF8F7A"/></linearGradient>
    <linearGradient id="${id}m" gradientUnits="userSpaceOnUse" x1="40" y1="20" x2="170" y2="180"><stop offset="0" stop-color="#8FE0CC"/><stop offset="1" stop-color="#4FB49C"/></linearGradient></defs>
    <rect x="6" y="178" width="188" height="16" rx="8" fill="#FFE6D3"/>
    ${ex.wall ? `<rect x="54" y="40" width="12" height="138" rx="6" fill="#F3DCCB"/>` : ""}
    <ellipse class="sh" cx="100" cy="180" rx="34" ry="4" fill="rgba(59,47,74,.12)"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <polyline class="lL" stroke="url(#${id}m)" stroke-width="10"/><polyline class="aL" stroke="url(#${id}m)" stroke-width="9"/>
      <line class="tor" stroke="url(#${id}g)" stroke-width="15"/>
      <polyline class="lR" stroke="url(#${id}g)" stroke-width="10.5"/><polyline class="aR" stroke="url(#${id}g)" stroke-width="9.5"/>
    </g>
    <g class="hd"><circle r="13" fill="url(#${id}g)"/><circle cx="-4.5" cy="-1" r="2" fill="#3B2F4A"/><circle cx="4.5" cy="-1" r="2" fill="#3B2F4A"/><circle cx="-8" cy="4" r="2.4" fill="#FF9AA8" opacity=".7"/><circle cx="8" cy="4" r="2.4" fill="#FF9AA8" opacity=".7"/>
      <path d="M-13 -5 Q0 -22 13 -5 Z" fill="#5BBFA8"/><circle cy="-16" r="2.6" fill="#FF9AA8"/></g></svg>`;
}
function drawFig(svg, pose){
  const q = (s) => svg.querySelector(s), pts = (...ks) => ks.filter(k => pose[k]).map(k => pose[k][0].toFixed(1) + "," + pose[k][1].toFixed(1)).join(" ");
  q(".lL").setAttribute("points", pts("p", "kL", "fL", "tL"));
  q(".aL").setAttribute("points", pts("n", "eL", "hL"));
  q(".lR").setAttribute("points", pts("p", "kR", "fR", "tR"));
  q(".aR").setAttribute("points", pts("n", "eR", "hR"));
  const t = q(".tor"); t.setAttribute("x1", pose.n[0]); t.setAttribute("y1", pose.n[1]); t.setAttribute("x2", pose.p[0]); t.setAttribute("y2", pose.p[1]);
  const ang = Math.atan2(pose.h[1] - pose.n[1], pose.h[0] - pose.n[0]) * 180 / Math.PI + 90;
  q(".hd").setAttribute("transform", `translate(${pose.h[0].toFixed(1)},${pose.h[1].toFixed(1)}) rotate(${ang.toFixed(1)})`);
  q(".sh").setAttribute("cx", pose.p[0]);
}
/* one animation loop for every figure on screen */
const FIGS = new Map(); let figRaf = 0;
function animateFigs(root){
  (root || document).querySelectorAll("svg.fig[data-ex]").forEach(s => { if (!FIGS.has(s)) FIGS.set(s, { t0:performance.now(), speed:1, clock:null }); });
  if (!figRaf) figRaf = requestAnimationFrame(figTick);
}
function figTick(now){
  figRaf = 0;
  for (const [svg, st] of FIGS) {
    if (!svg.isConnected) { FIGS.delete(svg); continue; }
    if (svg.closest("[hidden]") || svg.getClientRects().length === 0) continue;
    const ms = st.clock ? st.clock() : (now - st.t0) * st.speed;
    drawFig(svg, poseAt(EX[svg.dataset.ex], ms));
  }
  if (FIGS.size) figRaf = requestAnimationFrame(figTick);
}


window.FnugFig = { EX, figSVG, animateFigs, FIGS };
})();
