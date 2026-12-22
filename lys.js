/* 💡 Lys-siden: rum, automatik og "vi er væk". Eget interface oven på Fnug (vanilla JS).
   Bruger call(), esc(), toast(), rtLoad(), rtSave(), editRoutine(), connect() fra index.html og GUIDES fra sider.js.
   Alt kan gøres ved at trække – og alt kan også gøres med almindelige tryk. */
(() => {
"use strict";
const CSS = `
@font-face{font-family:Saira;src:url(saira.woff2) format("woff2");font-weight:100 900;font-display:swap}
.ly{--n0:#0D1530;--n1:#17224492;--n2:#22305C;--ink:#EEF2FF;--dim:#A3B0D6;--glow:#FFC56E;--pale:#FFE9C4;--mint:#7FD6C2;--line:#3A4A7E66;
  position:fixed;inset:0;z-index:9;display:flex;flex-direction:column;max-width:560px;margin:0 auto;color:var(--ink);font:500 16px/1.35 Saira,system-ui,sans-serif;
  background:linear-gradient(180deg,#0A1026 0,#111B3A 46%,#1A2650 100%);overflow:hidden;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;color-scheme:dark}
.ly[hidden]{display:none}.ly.in{animation:lyin .28s cubic-bezier(.2,.8,.2,1)}@keyframes lyin{from{transform:translateY(5%);opacity:0}}
.ly button,.ly input{font:inherit;color:inherit}.ly button{background:none;border:0;padding:0;cursor:pointer;touch-action:manipulation}
.ly :focus-visible{outline:2px solid var(--mint);outline-offset:3px}
.ly svg.i{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;display:block}
.ly-top{display:flex;align-items:center;gap:6px;padding:calc(10px + env(safe-area-inset-top)) 12px 10px}
.ly-top .rb{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;flex:0 0 auto}.ly-top .rb:active{background:#ffffff14}
.ly-top h2{flex:1;margin:0;min-width:0;font-weight:600;font-size:22px;line-height:1.1}.ly-top h2 small{display:block;font-weight:450;font-size:14px;color:var(--dim);margin-top:3px}
.ly-main{flex:1;overflow-y:auto;overflow-x:hidden;padding:4px 14px 28px;overscroll-behavior:contain;scrollbar-width:none}.ly-main::-webkit-scrollbar{display:none}
.ly-pull{position:relative;height:0;z-index:6}.ly-pull .pull{background:#EEF2FF;color:#0D1530}.ly-tabs{position:relative;display:grid;grid-template-columns:repeat(3,1fr);margin:0 14px calc(12px + env(safe-area-inset-bottom));background:#0A102699;border-radius:20px;padding:5px}
.ly-tabs button{position:relative;z-index:1;height:50px;border-radius:15px;color:var(--dim);font-weight:600;font-size:15px;transition:color .2s}.ly-tabs button[aria-selected=true]{color:var(--ink)}
.ly-tabs i{position:absolute;top:5px;bottom:5px;left:5px;width:calc((100% - 10px)/3);border-radius:15px;background:var(--n2);transition:transform .28s cubic-bezier(.2,.8,.2,1)}
.ly h3{font-weight:600;font-size:18px;margin:26px 2px 4px}.ly h3:first-child{margin-top:6px}.ly .nt2{color:var(--dim);font-size:15px;margin:0 2px 12px;max-width:44ch}
.ly .lnk2{color:var(--mint);font-weight:600;min-height:44px;padding:0 4px}

.lytip{display:flex;align-items:center;gap:14px;margin-bottom:12px}.lytip .nt2{flex:1;margin:0 2px}
.lys-open .toast{top:calc(10px + env(safe-area-inset-top));bottom:auto;background:#EEF2FF;color:#0D1530;pointer-events:none;box-shadow:0 14px 40px #0009;opacity:1}
/* Rum = et vindue. Fyldet er lyset: træk hen over det for at dæmpe */
.rm{position:relative;border-radius:26px;margin-bottom:14px;background:var(--n1);transition:box-shadow .35s,background .35s;box-shadow:0 0 0 1px var(--line)}
.rm.lit{box-shadow:0 0 0 1px #FFC56E40,0 16px 44px -14px rgba(255,176,80,calc(.12 + var(--b)*.38))}
.rm.over,.day.over,.sock.over{box-shadow:0 0 0 2px var(--mint),0 0 30px #7FD6C255!important}
.rm-bar{position:relative;display:flex;align-items:center;gap:12px;height:72px;padding:0 6px 0 16px;border-radius:26px;overflow:hidden;touch-action:pan-y;cursor:pointer}
.rm-fill{position:absolute;inset:0 auto 0 0;width:calc(var(--b)*100%);background:linear-gradient(90deg,#FFB65A2E,#FFBE685C 70%,#FFD08C8C);transition:width .3s cubic-bezier(.2,.8,.2,1)}
.rm-fill::after{content:"";position:absolute;right:0;top:12px;bottom:12px;width:4px;border-radius:4px;background:var(--pale);box-shadow:0 0 16px 3px #FFC56ECC;opacity:0;transition:opacity .2s}
.rm.lit.dimmable .rm-fill::after{opacity:1}.rm.drag .rm-fill{transition:none}
.rm-ic{position:relative;color:var(--dim);transition:color .3s}.rm.lit .rm-ic{color:var(--glow)}
.rm-tx{position:relative;flex:1;min-width:0}.rm-tx b{display:block;font-weight:600;font-size:19px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rm-tx small{color:var(--dim);font-size:14px}.rm.lit .rm-tx small{color:var(--pale)}
.rm-pct{position:relative;font-weight:300;font-size:30px;font-variant-numeric:tabular-nums}.rm-pct{opacity:0;transition:opacity .15s;text-shadow:0 1px 10px #0009}.rm.drag .rm-pct{opacity:1}.rm-pct sup{font-size:.5em;font-weight:500;margin-left:2px;vertical-align:.7em}
.rm-more{position:relative;width:44px;height:60px;display:grid;place-items:center;color:var(--dim)}
.lamps{display:grid;grid-template-columns:repeat(4,1fr);gap:12px 4px;padding:8px 8px 14px}
.lamps:empty::after{content:"Træk en lampe herind";grid-column:1/-1;color:var(--dim);text-align:center;padding:14px;border:1.5px dashed var(--line);border-radius:16px;margin:0 6px;font-size:15px}
.lp{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;min-width:0;touch-action:pan-y}
.lp i{position:relative;width:54px;height:54px;border-radius:50%;display:grid;place-items:center;color:var(--dim);background:#0D153099;box-shadow:inset 0 0 0 1.5px var(--line);transition:background .3s,box-shadow .3s,color .3s,transform .16s}
.lp.on i{color:#3B2408;background:radial-gradient(circle at 50% 42%,#E9A24B,#C97F33);box-shadow:0 0 calc(10px + var(--l)*26px) rgba(255,190,100,calc(.25 + var(--l)*.55))}.lp i::before{content:"";position:absolute;inset:0;border-radius:50%;background:radial-gradient(circle at 50% 38%,#FFF6E4,#FFCB7A 62%,#F5AE4E);opacity:0;transition:opacity .3s}.lp.on i::before{opacity:var(--l)}.lp i .i{position:relative}
.lp:active i{transform:scale(.93)}.lp span{max-width:100%;font-size:13px;letter-spacing:-.012em;line-height:1.2;text-align:center;color:var(--dim);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}.lp.on span{color:var(--ink)}
.lp.gone i{box-shadow:inset 0 0 0 1.5px #E88A8A88;opacity:.6}.lp.gone span::after{content:" svarer ikke";color:#F0A3A3}.lp.home i{box-shadow:inset 0 0 0 1.5px var(--line)}.lp.home span{-webkit-line-clamp:3;white-space:pre-line}.lp.home span::after{content:"\\Akun hjemme";color:var(--dim)}.lp.busy i{animation:lyb 1s infinite alternate}@keyframes lyb{to{opacity:.55}}
.lp.lift i,.rm.lift{opacity:.25}
.ghost{position:fixed;left:0;top:0;z-index:30;pointer-events:none;will-change:transform}.ghost .lp i{width:66px;height:66px;box-shadow:0 14px 34px #0009,0 0 26px #7FD6C277}.ghost .rm{width:300px;box-shadow:0 20px 44px #000A,0 0 0 2px var(--mint);background:#1B2850}.ghost .chip2{box-shadow:0 14px 34px #0009,0 0 0 2px var(--mint);background:#22305C!important}
.offl{margin:16px 0 14px;border-radius:26px;background:#0A102677;box-shadow:0 0 0 1px var(--line);padding:0 16px}.offl summary{display:flex;align-items:center;gap:12px;min-height:66px;cursor:pointer;list-style:none}.offl summary::-webkit-details-marker{display:none}.offl summary span{flex:1}.offl b{display:block;font-weight:600}.offl small{color:var(--dim);font-size:14px}.offl summary .i{color:var(--dim);transition:transform .2s}.offl[open] summary small{display:none}.offl[open] summary .i{transform:rotate(180deg)}
.offl>button:not(.big2){display:flex;align-items:center;gap:14px;width:100%;min-height:56px;text-align:left;border-top:1px solid var(--line);color:var(--dim)}.offl>button b{color:var(--ink)}.offl .nt2{margin:14px 0}.offl .big2{margin-bottom:16px}.chip2.mute{opacity:.5}
.drops{position:absolute;left:14px;right:14px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:12;display:grid;grid-template-columns:1fr 1fr;gap:10px;transform:translateY(140%);transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.drops.show{transform:none}.drops div{height:66px;border-radius:20px;display:flex;align-items:center;justify-content:center;gap:8px;font-weight:600;background:#1B2850;border:1.5px dashed #7FD6C299}.drops div.over{background:#2C6D62;border-style:solid}
.big2{width:100%;min-height:54px;border-radius:20px!important;font-weight:600!important;background:var(--n2)!important}.big2.go{background:var(--mint)!important;color:#0C2A25!important}.big2.warm{background:linear-gradient(90deg,#FFB65A,#FFD699)!important;color:#38230A!important}
.chips2{display:flex;flex-wrap:wrap;gap:8px}.chips2.row{flex-wrap:nowrap;overflow-x:auto;margin:0 -14px;padding:2px 14px 10px;scrollbar-width:none}.chips2.row::-webkit-scrollbar{display:none}
.chip2{display:inline-flex!important;align-items:center;gap:8px;min-height:46px;padding:0 15px 0 12px!important;border-radius:23px!important;background:#22305CB0!important;box-shadow:inset 0 0 0 1px var(--line);font-weight:550!important;white-space:nowrap;flex:0 0 auto}
.chip2 .i{width:21px!important;height:21px!important}.chip2[aria-pressed=true],.chip2.sel{background:#FFC56E!important;color:#38230A!important}.chip2.m[aria-pressed=true]{background:var(--mint)!important;color:#0C2A25!important}
.sw2{position:relative;width:56px;height:34px;border-radius:17px!important;background:#0A1026!important;box-shadow:inset 0 0 0 1.5px var(--line);flex:0 0 auto;transition:background .2s!important}.sw2::after{content:"";position:absolute;left:4px;top:4px;width:26px;height:26px;border-radius:50%;background:var(--dim);transition:transform .22s cubic-bezier(.2,.8,.2,1),background .2s}
.sw2[aria-checked=true]{background:var(--mint)!important}.sw2[aria-checked=true]::after{transform:translateX(22px);background:#0C2A25}
.lnr{display:flex;align-items:center;gap:14px;min-height:62px;padding:8px 2px;border-bottom:1px solid var(--line)}.lnr>div{flex:1;min-width:0}.lnr b{font-weight:600;display:block}.lnr small{color:var(--dim);font-size:14px}

/* Skyder */
.sl{position:relative;height:58px;border-radius:20px;background:#0A1026AA;box-shadow:inset 0 0 0 1px var(--line);overflow:hidden;touch-action:pan-y;margin:6px 0 4px}.sl i{position:absolute;inset:0 auto 0 0;width:calc(var(--v)*100%);background:linear-gradient(90deg,#FFB65A33,#FFC56EAA)}.sl.cool i{background:linear-gradient(90deg,#7FD6C222,#7FD6C288)}
.sl i::after{content:"";position:absolute;right:0;top:11px;bottom:11px;width:4px;border-radius:4px;background:#FFF6E6}.sl span{position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between;padding:0 18px;font-weight:600;pointer-events:none}.sl span em{font-style:normal;font-variant-numeric:tabular-nums}

/* Døgnet: fra middag til middag, så natten ligger i midten */
.day{position:relative;border-radius:26px;overflow:hidden;box-shadow:0 0 0 1px var(--line);background:#0A102688;padding-bottom:10px;transition:box-shadow .2s}
.sky{position:relative;height:74px}.sky b{position:absolute;bottom:6px;transform:translateX(-50%);font-weight:500;font-size:13px;color:#fff;font-variant-numeric:tabular-nums;text-shadow:0 1px 4px #0008}.sky b:first-of-type{transform:none;left:10px!important}.sky b:last-of-type{transform:none;left:auto!important;right:10px}
.sky u{position:absolute;top:8px;transform:translateX(-50%);text-decoration:none;color:#FFE1B0;display:grid;justify-items:center;font-size:12px;font-weight:550}.sky u .i{width:20px!important;height:20px!important}
.lynow{position:absolute;top:0;bottom:10px;z-index:0;width:2px;background:#7FD6C288;pointer-events:none}.lynow::before{content:"";position:absolute;top:0;left:-4px;width:10px;height:10px;border-radius:50%;background:var(--mint)}
.pl{position:relative;z-index:1;padding:12px 0 2px}.pl-t{position:relative;height:44px;background:repeating-linear-gradient(90deg,var(--line) 0 1px,transparent 1px 12.5%)}
.pl-b{position:absolute;top:0;bottom:0;border-radius:15px;background:linear-gradient(90deg,#FFB65A,#FFD699);color:#38230A;display:flex;align-items:center;justify-content:center;min-width:26px;touch-action:none;box-shadow:0 0 22px -4px #FFC56E99;overflow:visible;cursor:grab;font-weight:600;font-size:14px;white-space:nowrap}
.pl.off .pl-b{background:#3A4A7E;color:var(--ink);box-shadow:none}.pl-b span{overflow:hidden;text-overflow:ellipsis;padding:0 13px}.pl-b s{position:absolute;top:-6px;bottom:-6px;width:30px;text-decoration:none;touch-action:none;cursor:ew-resize}.pl-b s::after{content:"";position:absolute;top:18px;bottom:18px;width:3px;border-radius:3px;background:#38230A99}.pl.off s::after{background:#EEF2FF99!important}
.pl-b s.a{left:-12px}.pl-b s.a::after{left:18px}.pl-b s.b{right:-12px}.pl-b s.b::after{right:18px}
.pl small{display:block;padding:5px 14px 4px;color:var(--dim);font-size:14px}.pl small b{color:var(--ink);font-weight:600;margin-right:4px}.bub{position:absolute;top:-34px;padding:4px 11px;border-radius:12px;background:var(--ink);color:#0D1530;font-weight:650;font-size:15px;transform:translateX(-50%);z-index:5;pointer-events:none;white-space:nowrap}

/* Regler klikkes sammen */
.rl{display:flex;align-items:center;gap:10px;padding:12px 12px 12px 14px;border-radius:22px;background:var(--n1);box-shadow:0 0 0 1px var(--line);margin-bottom:10px}.rl.off{opacity:.55}.rl>button.t{flex:1;min-width:0;text-align:left;display:grid;gap:3px;min-height:46px}.rl b{font-weight:600}.rl small{color:var(--dim);font-size:15px;overflow-wrap:anywhere}
.sock{border-radius:22px;padding:12px;background:#0A102677;box-shadow:inset 0 0 0 1.5px var(--line);min-height:74px;margin:6px 0 4px;transition:box-shadow .2s}.sock.emp2{box-shadow:none;border:1.5px dashed #7FD6C288;display:grid;place-items:center;color:var(--dim);text-align:center}
.tok{display:flex;align-items:center;gap:10px;min-height:50px}.tok+.tok{border-top:1px solid var(--line);margin-top:8px;padding-top:8px}.tok b{flex:1;font-weight:600;min-width:0}.link{width:3px;height:22px;margin:0 auto;background:linear-gradient(var(--mint),var(--glow));border-radius:3px}
.x2{width:44px;height:44px;display:grid!important;place-items:center;color:var(--dim)!important}

/* Vi er væk: huset set udefra */
.hse{position:relative;margin:0 -14px;overflow:hidden}.hse svg.hus{display:block;width:100%;height:auto}.hse .tm{position:absolute;left:18px;top:10px;font-weight:250;font-size:46px;line-height:1;color:#fff;font-variant-numeric:tabular-nums;text-shadow:0 1px 14px #0007}.hse .cap{position:absolute;left:20px;top:58px;font-size:15px;color:#fff;text-shadow:0 1px 8px #000A;max-width:60%}
.hse .play{position:absolute;right:16px;top:14px;width:52px;height:52px;border-radius:50%;background:#EEF2FF!important;color:#0D1530!important;display:grid;place-items:center}
.hus .w{transition:fill-opacity .35s}
.scr{position:relative;padding:12px 0 4px;touch-action:pan-y;cursor:ew-resize}.la{position:relative;height:26px;display:flex;align-items:center}.la span{width:96px;flex:0 0 auto;font-size:14px;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:8px}.la div{position:relative;flex:1;height:10px;border-radius:5px;background:#0A1026AA}.la div i{position:absolute;top:0;bottom:0;border-radius:5px;background:var(--glow)}
.lycur{position:absolute;top:4px;bottom:20px;width:3px;margin-left:-1.5px;border-radius:3px;background:#fff;box-shadow:0 0 12px #fff9;z-index:3;pointer-events:none}.lycur::before{content:"";position:absolute;top:-8px;left:-9px;width:21px;height:21px;border-radius:50%;background:#fff}
.axis{display:flex;justify-content:space-between;margin-left:96px;color:var(--dim);font-size:13px;font-variant-numeric:tabular-nums;padding-top:4px}
.seg3{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;background:#0A102699;border-radius:18px;padding:4px;margin:6px 0}.seg3 button{min-height:46px;border-radius:14px;font-weight:600;color:var(--dim)}.seg3 button[aria-pressed=true]{background:var(--n2);color:var(--ink)}
.st8{border-radius:26px;padding:16px;margin:14px 0 6px;background:var(--n1);box-shadow:0 0 0 1px var(--line)}.st8.on{background:linear-gradient(135deg,#1F5A50,#1A3F4E);box-shadow:0 0 0 1px #7FD6C266,0 14px 40px -16px #7FD6C299}.st8 b{font-weight:600;font-size:19px;display:block}.st8 p{margin:2px 0 14px;color:var(--dim);font-size:15px}.st8.on p{color:#CDEFE7}

/* Panel */
.pn-bg{position:absolute;inset:0;z-index:20;background:#060A1AA8;display:flex;align-items:flex-end;opacity:0;pointer-events:none;transition:opacity .22s}.pn-bg.show{opacity:1;pointer-events:auto}
.pn{width:100%;max-height:88%;overflow-y:auto;background:#15204A;border-radius:28px 28px 0 0;padding:20px 18px calc(22px + env(safe-area-inset-bottom));transform:translateY(100%);transition:transform .3s cubic-bezier(.2,.8,.2,1);scrollbar-width:none}.pn-bg.show .pn{transform:none}
.pn h4{margin:0 50px 12px 0;font-weight:600;font-size:22px;line-height:1.2}.pn>.x2{position:absolute;right:14px;top:auto;margin-top:-6px}.pn label{display:block;color:var(--dim);margin:18px 0 8px;font-size:15px}
.pn input[type=text]{width:100%;height:54px;border-radius:18px;border:0;background:#0A1026AA;box-shadow:inset 0 0 0 1.5px var(--line);padding:0 16px;font-size:18px;outline:none}.pn input[type=text]:focus{box-shadow:inset 0 0 0 2px var(--mint)}
.step{display:flex;align-items:center;gap:6px}.step b{flex:1;text-align:center;font-weight:400;font-size:26px;font-variant-numeric:tabular-nums}.step button{width:52px;height:52px;border-radius:18px;background:var(--n2);display:grid;place-items:center}.dys{display:grid;grid-template-columns:repeat(7,1fr);gap:6px}.dys .chip2{padding:0!important;justify-content:center}.mo{border-top:1px solid var(--line)}.mo summary{display:flex;align-items:center;gap:12px;min-height:66px;cursor:pointer;list-style:none}.mo summary::-webkit-details-marker{display:none}.mo summary span{flex:1}.mo b{display:block;font-weight:600}.mo small{color:var(--dim);font-size:14px}.mo .i{color:var(--dim);transition:transform .2s}.mo[open] summary .i{transform:rotate(180deg)}.mo .big2{margin-bottom:16px!important}.mo:first-of-type{margin-top:16px}.wr{display:flex;gap:10px;align-items:center;margin-bottom:10px}.wr input{flex:1;min-width:0}.fil{display:grid!important;place-items:center;color:var(--ink)!important;margin:0!important;font-size:16px!important;cursor:pointer}.fil input{position:absolute;opacity:0;width:1px;height:1px}.fil:focus-within{outline:2px solid var(--mint);outline-offset:3px}.act2{display:grid;grid-template-columns:auto 1fr;gap:10px;margin-top:22px}.pn>.act2:last-child{position:sticky;bottom:0;margin:22px -18px calc(-22px - env(safe-area-inset-bottom));padding:14px 18px calc(18px + env(safe-area-inset-bottom));background:linear-gradient(#15204A00,#15204A 22%);z-index:2}.act2 .big2{padding:0 20px}
@media (min-width:480px){.lamps{grid-template-columns:repeat(5,1fr)}}
@media (prefers-reduced-motion:reduce){.ly *,.ly{animation:none!important;transition:none!important}}
`;

/* ---- Ikoner (én streg, samme hånd) ---- */
const P = {
  back: "M15 5l-7 7 7 7", off: "M12 3v8M6.5 6.8a8 8 0 1 0 11 0", more: "M5 12h.01M12 12h.01M19 12h.01", plus: "M12 5v14M5 12h14", x: "M6 6l12 12M18 6L6 18", minus: "M5 12h14",
  set: "M4 18h16M7 14a5 5 0 0 1 10 0M12 3v5M9.5 5.8L12 8.3l2.5-2.5M3 14h1M20 14h1", rise: "M4 18h16M7 14a5 5 0 0 1 10 0M12 8V3M9.5 5.3L12 2.8l2.5 2.5M3 14h1M20 14h1", moon: "M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.8 10.6c.7.6 1 1.3 1 2.1V16h5.6v-.3c0-.8.3-1.5 1-2.1A6 6 0 0 0 12 3z", plug: "M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4",
  stue: "M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3 13a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v5H3zM6 18v2M18 18v2", koekken: "M5 10h14v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM3 10h18M9 6c0-1 1-1 1-2M14 6c0-1 1-1 1-2",
  sove: "M3 19v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6M3 16h18M6 11V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3", boern: "M12 21a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM6.5 9A2.6 2.6 0 1 1 9 6.6M17.5 9A2.6 2.6 0 1 0 15 6.6M9.8 13h.01M14.2 13h.01M10 16.4c1.2 1 2.8 1 4 0",
  bad: "M4 12h16v2a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM7 12V6a2 2 0 0 1 4 0M8 19l-1 2M16 19l1 2", gang: "M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3 21h18M14 12h.01", kontor: "M4 5h16v10H4zM9 20h6M12 15v5",
  ude: "M12 21v-6M12 15c-4 0-6-2.4-6-5.4C6 6 9 3 12 3s6 3 6 6.6c0 3-2 5.4-6 5.4zM8 21h8", andet: "M4 11l8-7 8 7v9H4zM10 20v-5h4v5",
  home_enter: "M4 11l8-7 8 7v9H4zM9 14l2.2 2.2L15.5 12", home_leave: "M10 4H5v16h5M14 8l4 4-4 4M18 12H9", cam: "M4 8h11v8H4zM15 11l5-3v8l-5-3", rain: "M7 15a4 4 0 0 1 .5-8A5 5 0 0 1 17 8.5 3.3 3.3 0 0 1 17 15zM8 18l-1 2M12 18l-1 2M16 18l-1 2", cheap: "M13 3L6 13h5l-1 8 7-10h-5z", time: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  down: "M6 9l6 6 6-6", scene: "M12 4l1.8 4.7L18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.3zM18 16l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z", play: "M8 5l11 7-11 7z", pause: "M8 5v14M16 5v14", gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z",
};
const ic = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n] || P.bulb}"/></svg>`;
const TYPES = [["stue", "Stue"], ["koekken", "Køkken"], ["sove", "Soveværelse"], ["boern", "Børn"], ["bad", "Bad"], ["gang", "Entré"], ["kontor", "Kontor"], ["ude", "Ude"], ["andet", "Andet"]];
const WHEN = [["home_enter", "Jeg kommer hjem"], ["home_leave", "Jeg tager hjemmefra"], ["set", "Solen går ned", "sunset"], ["rise", "Solen står op", "sunrise"], ["cam", "Kameraet ser noget"], ["rain", "Det begynder at regne"], ["cheap", "Strømmen er billigst"], ["time", "Et klokkeslæt"]];
const evOf = (k) => (WHEN.find((w) => w[0] === k) || [])[2] || k, icOfEv = (ev) => (WHEN.find((w) => (w[2] || w[0]) === ev) || ["scene"])[0], lblOfEv = (ev) => (WHEN.find((w) => (w[2] || w[0]) === ev) || [0, "Noget sker"])[1];
const DAYS = [[1, "Ma"], [2, "Ti"], [3, "On"], [4, "To"], [5, "Fr"], [6, "Lø"], [0, "Sø"]];

/* ---- Tilstand ---- */
let S = { items: [], groups: [], plans: [], tryg: { lights: [], bed: "22:45", liv: 1, morgen: true }, sims: [], clock: { min: 0, sun: { rise: "08:00", set: "17:00" } }, scenes: [], errors: [], stats: {} };
let root, main, tab = "rum", loading = true, night = 0, scrub = null, playing = 0, openedHist = false, rules = [], held = false, brand = {};
const $1 = (s, r = root) => r.querySelector(s), $$1 = (s, r = root) => [...r.querySelectorAll(s)];
const buzz = (n) => { try { navigator.vibrate && navigator.vibrate(n); } catch {} };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hm = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
const mins = (t) => { const [h, m] = String(t).split(":").map(Number); return h * 60 + m; };
const cacheGet = () => { try { return JSON.parse(localStorage.getItem("fnug.lys") || "null"); } catch { return null; } };
const cachePut = () => { try { localStorage.setItem("fnug.lys", JSON.stringify({ items: S.items, groups: S.groups, plans: S.plans, tryg: S.tryg, sims: S.sims, clock: S.clock, scenes: S.scenes })); } catch {} };
const byKey = (k) => S.items.find((d) => d.key === k);
const lampsOf = (g) => g.members.map(byKey).filter(Boolean), live = (l) => l.filter((d) => d.online !== false); // de tavse bor for sig selv nederst
const lampIc = (d) => ((d.plug || d.kind === "aqara") && !/light|lys|lamp|pære|bulb|\bled\b/i.test(d.name) ? "plug" : "bulb");
const level = (d) => (d.on ? (d.dim ? clamp((d.bri || 100) / 100, .02, 1) : 1) : 0);
const roomLevel = (list) => { const on = list.filter((d) => d.on); return on.length ? on.reduce((a, d) => a + level(d), 0) / on.length : 0; };
const err = (e) => toast(e && e.message ? e.message : "Det lykkedes ikke. Prøv igen.");

/* ---- Hent og gem ---- */
const merge = (old, fresh, k) => (fresh || []).map((n) => { const o = old.find((x) => x[k] === n[k]); if (!o) return n; for (const q in o) if (!(q in n)) delete o[q]; return Object.assign(o, n); });
async function load(quiet) {
  loading = true;
  const a = call("/lys", {}).then((r) => { if (!gT) S.groups = merge(S.groups, r.groups, "id"); if (!pT) S.plans = merge(S.plans, r.plans, "id"); if (!tT) S.tryg = r.tryg; Object.assign(S, { sims: r.sims, clock: r.clock, hasCam: r.hasCam, home: r.home }); render(); });
  const b = call("/devices", {}).then((r) => { S.items = merge(S.items, r.items, "key"); wizMerge(); S.scenes = r.scenes || []; S.errors = r.errors || []; S.hidden = r.hidden || []; S.stats = r.stats || {}; loading = false; render(); if (S.stats.wizOn) return wizScan().then(() => render()); });
  const c = rtLoad().then((r) => { rules = r.list || []; if (tab === "auto") render(); });
  const res = await Promise.allSettled([a, b, c]);
  loading = false;
  const bad = res.slice(0, 2).find((x) => x.status === "rejected"); if (bad && !quiet) err(bad.reason);
  cachePut(); render();
}
let gT = 0; const saveGroupsSoon = () => { cachePut(); clearTimeout(gT); const t = (gT = setTimeout(async () => { try { await call("/devices/groups", { groups: S.groups }); } catch (e) { err(e); } if (gT === t) gT = 0; }, 500)); };
let pT = 0; const savePlansSoon = () => { cachePut(); clearTimeout(pT); const t = (pT = setTimeout(async () => { try { await call("/lys/plans", { plans: S.plans }); } catch (e) { err(e); } if (pT === t) pT = 0; }, 450)); };
let tT = 0, tPatch = {}; const saveTryg = (patch, now) => { Object.assign(S.tryg, patch); Object.assign(tPatch, patch); clearTimeout(tT); const my = (tT = setTimeout(async () => { const p = tPatch; tPatch = {}; try { const r = await call("/tryg/set", p); const { sims, ...t } = r; S.tryg = { ...t, ...tPatch }; if (sims) S.sims = sims; cachePut(); if (tab === "vaek" && !held) render(); } catch (e) { err(e); } if (tT === my) tT = 0; }, now ? 0 : 350)); };

/* ---- WiZ på husets eget wi-fi (kun i Fnug-appen på Android) ---- */
let wz = {}; // pære → { ip, on, bri, need } fra seneste søgning
const wizNative = () => { const C = window.Capacitor; return C ? (C.Plugins && C.Plugins.WizLan) || (C.registerPlugin ? C.registerPlugin("WizLan") : null) : null; };
async function wizScan(ms = 1800) { // null = ikke i appen, eller appen er for gammel
  const N = wizNative(); if (!N) return null;
  let r; try { r = await N.scan({ ms }); } catch { return null; }
  const old = wz; wz = {}; for (const l of r.lamps || []) if (l.known) wz[l.id] = { ...l, need: old[l.id] && old[l.id].need };
  wizMerge(); return r.lamps || [];
}
function wizMerge() { for (const d of S.items) { const l = d.kind === "wiz" && wz[d.id]; if (l && !d.busy) Object.assign(d, { on: l.on, bri: l.bri || d.bri, online: true }); } }
async function wizSend(d, patch) {
  const l = wz[d.id], p = patch.bri ? { on: true, ...(d.dim ? { bri: Math.max(10, patch.bri) } : {}) } : { on: !!patch.on }, N = wizNative();
  const plain = () => JSON.stringify({ method: "setPilot", params: { state: p.on, ...(p.bri ? { dimming: p.bri } : {}) } }), signed = async () => (await call("/wiz/sign", p)).msg;
  let r = await N.send({ ip: l.ip, msg: l.need ? await signed() : plain() });
  if (!r.ok && r.why === "sign" && !l.need) { l.need = true; r = await N.send({ ip: l.ip, msg: await signed() }); } // nyere pærer kræver hjemmets nøgle
  if (!r.ok) { if (r.why === "silent") delete wz[d.id]; throw Object.assign(new Error(r.why === "silent" ? `${d.name} svarer ikke` : r.why === "key" ? "WiZ-nøglen passer ikke. Hent den igen under WiZ." : `${d.name} sagde nej`), { silent: r.why === "silent" }); }
  Object.assign(l, { on: p.on, ...(p.bri ? { bri: p.bri } : {}) });
}
/** Til enheds-kortet i chatten: true = klaret på wi-fi'et */
async function wizDirect(d, patch) { if (!wz[d.id]) await wizScan(1200); if (!wz[d.id]) return false; await wizSend(d, patch); return true; }

/* ---- Tænd og dæmp ---- */
async function setLamps(list, patch, label) {
  const wanted = list; list = list.filter((d) => d.online !== false); if (!list.length) return toast(wanted.length && wanted.every((d) => d.local) ? "WiZ kan kun styres på jeres wi-fi, til der er en hjemme-boks" : "Lamperne svarer ikke lige nu");
  const before = new Map(list.map((d) => [d, { on: d.on, bri: d.bri }])), undo = (d) => Object.assign(d, before.get(d));
  for (const d of list) { if (patch.on !== undefined) d.on = patch.on; if (patch.bri) { d.on = true; if (d.dim) d.bri = patch.bri; } d.busy = true; }
  paint();
  const slim = (d) => ({ kind: d.kind, id: d.id, sku: d.sku, res: d.res, name: d.name, dim: !!d.dim }), near = list.filter((d) => d.kind === "wiz" && wz[d.id]), far = list.filter((d) => !near.includes(d)), says = new Set();
  const cloud = async (l) => {
    if (!l.length) return; const one = l.length === 1, p = patch.bri && l.some((d) => !before.get(d).on) ? { on: true, bri: patch.bri } : patch;
    try {
      if (one && !(p.on && p.bri)) await call("/devices/set", { ...slim(l[0]), ...(patch.bri && !l[0].dim ? { on: true } : patch) });
      else for (let i = 0; i < l.length; i += 40) { const r = await call("/devices/many", { items: l.slice(i, i + 40).map(slim), ...p, label: label || l[0].name }); if (r && r.fail && r.fail.length) { says.add("Svarer ikke: " + r.fail.join(", ")); l.forEach((d) => r.fail.includes(d.name) && undo(d)); } }
    } catch (e) { l.forEach(undo); says.add(/offline/i.test(e.message) ? `${label || l[0].name} er offline. Tjek strøm og wi-fi.` : e.message); }
  };
  await Promise.all([cloud(far), ...near.map((d) => wizSend(d, patch).catch(async (e) => { if (e.silent && S.stats.wizBox) return cloud([d]); undo(d); if (e.silent) d.online = false; says.add(e.message); }))]);
  if (says.size) toast([...says].join(". "));
  list.forEach((d) => delete d.busy); cachePut(); paint();
}
const toggleRoom = (list, name) => setLamps(list, { on: !list.some((d) => d.on) }, name);

/* ---- Visning ---- */
const TABS = [["rum", "Rum"], ["auto", "Automatik"], ["vaek", "Vi er væk"]];
function status() {
  const l = live(S.items), on = l.filter((d) => d.on).length;
  if (loading && !S.items.length) return "Finder dine lamper…";
  if (!S.items.length) return "Ingen lamper endnu";
  return on ? `${on} af ${l.length} tændt` : l.length ? "Alt er slukket" : "Ingen lamper svarer";
}
function render() {
  if (!root || root.hidden || held) return;
  $1(".ly-top small").textContent = S.tryg.on ? "Huset passer sig selv" : status();
  $1(".ly-tabs i").style.transform = `translateX(${TABS.findIndex((t) => t[0] === tab) * 100}%)`;
  $$1(".ly-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.t === tab)));
  const y = main.scrollTop;
  main.innerHTML = tab === "rum" ? roomsHtml() : tab === "auto" ? autoHtml() : awayHtml();
  main.scrollTop = y; if (tab === "vaek") paintHouse();
}
const lampHtml = (d) => `<button class="lp${d.on ? " on" : ""}${d.online === false ? (d.local ? " gone home" : " gone") : ""}${d.busy ? " busy" : ""}" data-l="${esc(d.key)}" style="--l:${level(d)}" aria-pressed="${!!d.on}" aria-label="${esc(d.name)}${d.on ? ", tændt" : ", slukket"}"><i>${ic(lampIc(d))}</i><span>${esc(d.name)}</span></button>`;
function roomBar(g, list, mute) {
  const b = roomLevel(list), n = list.filter((d) => d.on).length, dim = list.some((d) => d.dim);
  return `<div class="rm-bar" role="slider" tabindex="0" aria-label="Lys i ${esc(g.name)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(b * 100)}"><i class="rm-fill"></i><span class="rm-ic">${ic(g.type || "andet")}</span>
    <span class="rm-tx"><b>${esc(g.name)}</b><small>${mute ? "Lamperne svarer ikke lige nu" : roomText(list, n)}</small></span><span class="rm-pct">${dim && n ? Math.round(b * 100) + "<sup>%</sup>" : ""}</span><button class="rm-more" data-room="${esc(g.id)}" aria-label="Ret ${esc(g.name)}">${ic("more")}</button></div>`;
}
const roomText = (list, n) => (!list.length ? "Tomt rum" : !n ? "Slukket" : (n === list.length ? "Alt er tændt" : `${n} af ${list.length} tændt`) + (list.some((d) => d.dim) ? `, ${Math.round(roomLevel(list) * 100)} %` : ""));
const BRANDS = { govee: "Govee", aqara: "Aqara", tuya: "Smart Life", ewe: "eWeLink", wiz: "WiZ" }; let offOpen = false;
function roomsHtml() {
  const used = new Set(S.groups.flatMap((g) => g.members)), rest = live(S.items).filter((d) => !used.has(d.key)), gone = S.items.filter((d) => d.online === false).sort((a, b) => a.name.localeCompare(b.name, "da", { numeric: true }));
  let h = "";
  if (!S.items.length && !loading) return `<h3>Forbind dine lamper</h3><p class="nt2">Når et mærke er forbundet, dukker lamperne op her af sig selv.</p>${(S.errors || []).map((e) => `<p class="nt2">${esc(e)}</p>`).join("")}<button class="big2 go" data-do="brands">Vælg mærke</button>`;
  const plan = S.groups.length ? new Map() : roomPlan();
  if (!S.groups.length && S.items.length) h += `<div class="st8"><b>Skal jeg lave rum for dig?</b><p>${plan.size ? `Jeg foreslår ${[...plan.keys()].join(", ").replace(/, ([^,]*)$/, " og $1")}. ` : ""}Du kan altid flytte rundt bagefter.</p><button class="big2 warm" data-do="guess">Lav rum</button></div>`;
  else if (!localStorage.getItem("fnug.lys.tip") && S.items.length) h += `<div class="lytip"><p class="nt2">Træk hen over et rum for at dæmpe. Hold på en lampe for at flytte den.</p><button class="lnk2" data-do="tip">Forstået</button></div>`;
  for (const g of S.groups) { const every = lampsOf(g), l = live(every), mute = every.length && !l.length; h += `<section class="rm${l.some((d) => d.on) ? " lit" : ""}${l.some((d) => d.dim) ? " dimmable" : ""}" data-g="${esc(g.id)}" style="--b:${roomLevel(l)}">${roomBar(g, l, mute)}${mute ? "" : `<div class="lamps">${l.map(lampHtml).join("")}</div>`}</section>`; }
  if (rest.length) h += `<h3>${S.groups.length ? "Uden rum" : "Dine lamper"}</h3>${S.groups.length ? `<p class="nt2">Hold på en lampe, og træk den op i et rum.</p>` : ""}<section class="rm" data-g=""><div class="lamps" style="padding-top:16px">${rest.map(lampHtml).join("")}</div></section>`;
  if (gone.length) h += `<details class="offl"${offOpen ? " open" : ""}><summary><span><b>${gone.length} svarer ikke</b><small>Tryk for at se dem</small></span>${ic("down")}</summary>${gone.map((d) => { const g = S.groups.find((x) => x.members.includes(d.key)); return `<button data-off="${esc(d.key)}">${ic(lampIc(d))}<span><b>${esc(d.name)}</b><small>${[d.local ? "Kun på wi-fi hjemme" : BRANDS[d.kind] || "", g ? g.name : d.room || ""].filter(Boolean).map(esc).join(", ")}</small></span></button>`; }).join("")}<p class="nt2">Tjek, om de har strøm og wi-fi. De flytter selv op igen, når de svarer.</p><button class="big2" data-do="again">Prøv igen</button></details>`;
  if (S.scenes.length) h += `<h3>Scener</h3><div class="chips2">${S.scenes.map((s, i) => `<button class="chip2" data-scene="${i}">${ic("scene")}${esc(s.name)}</button>`).join("")}</div>`;
  if (S.items.length) h += `<button class="big2" data-do="newroom" style="margin-top:18px">Nyt rum</button>`;
  return h;
}
function paint() { // kun tal og lys – elementerne bliver stående, så fingeren ikke taber dem
  if (!root || root.hidden) return;
  if (!S.tryg.on) $1(".ly-top small").textContent = status();
  if (tab !== "rum") return;
  $$1(".lp", main).forEach((el) => { const d = byKey(el.dataset.l); if (!d) return; el.classList.toggle("on", !!d.on); el.classList.toggle("busy", !!d.busy); el.style.setProperty("--l", level(d)); el.setAttribute("aria-pressed", String(!!d.on)); });
  $$1(".rm[data-g]", main).forEach((el) => { const g = S.groups.find((x) => x.id === el.dataset.g); if (!g) return; const l = live(lampsOf(g)); if (!l.length) return; const n = l.filter((d) => d.on).length, b = roomLevel(l), dim = l.some((d) => d.dim);
    el.classList.toggle("lit", n > 0); el.style.setProperty("--b", b); $1("small", el).textContent = roomText(l, n); $1(".rm-pct", el).innerHTML = dim && n ? Math.round(b * 100) + "<sup>%</sup>" : ""; $1(".rm-bar", el).setAttribute("aria-valuenow", Math.round(b * 100)); });
}

/* ---- Automatik: døgnet ---- */
const sun = () => ({ set: mins(S.clock.sun.set), rise: mins(S.clock.sun.rise) });
const SUNRE = /^(set|rise)([+-]\d+)?$/;
const tMin = (t) => { const m = SUNRE.exec(t); return m ? sun()[m[1]] + Number(m[2] || 0) : mins(t); };
const tTxt = (t) => { const m = SUNRE.exec(t); if (!m) return t; const o = Number(m[2] || 0), n = m[1] === "set" ? "solnedgang" : "solopgang"; return o ? `${Math.abs(o)} min ${o < 0 ? "før" : "efter"} ${n}` : n; };
const X = (m) => ((((m - 720) % 1440) + 1440) % 1440) / 1440; // middag → middag
const planName = (p) => (p.g ? (S.groups.find((g) => g.id === p.g) || { name: "Rum findes ikke" }).name : (byKey(p.d) || { name: p.name || "Lampe" }).name);
const daysTxt = (d) => (!d || !d.length || d.length === 7 ? "hver dag" : d.length === 5 && [1, 2, 3, 4, 5].every((x) => d.includes(x)) ? "hverdage" : d.length === 2 && d.includes(0) && d.includes(6) ? "weekend" : DAYS.filter(([n]) => d.includes(n)).map(([, l]) => l).join(" "));
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const planTxt = (p) => cap1(`${tTxt(p.from)} til ${tTxt(p.to)}, ${daysTxt(p.days)}${p.bri ? `, ${p.bri} %` : ""}`);
const planLine = (p) => `<b>${esc(planName(p))}</b> ${esc(planTxt(p))}`;
function skyCss() { const { set, rise } = sun(), at = (m, c) => `${c} ${(X(m) * 100).toFixed(1)}%`; return `linear-gradient(90deg,#8DBBE8 0,${at(set - 70, "#8DBBE8")},${at(set - 10, "#F2A06C")},${at(set + 25, "#7A4C7E")},${at(set + 80, "#16224E")},${at(rise - 80, "#16224E")},${at(rise - 25, "#7A5C93")},${at(rise + 10, "#F5B482")},${at(rise + 60, "#8DBBE8")},#8DBBE8)`; }
function barHtml(p) { let a = X(tMin(p.from)), b = X(tMin(p.to)); if (b === 0) b = 1; const wrap = b <= a, end = wrap ? 1 : b; return `<div class="pl-b" data-bar style="left:${a * 100}%;width:${Math.max(3, (end - a) * 100)}%"><s class="a" data-h="a"></s><span>${(end - a) > .2 ? esc(planName(p)) : ""}</span><s class="b" data-h="b"></s></div>${wrap ? `<div class="pl-b" style="left:0;width:${b * 100}%"></div>` : ""}`; }
function autoHtml() {
  const { set, rise } = sun(), chips = S.groups.map((g) => `<button class="chip2" data-new="${esc(g.id)}">${ic(g.type)}${esc(g.name)}</button>`).join("");
  const mine = rules.map((r, i) => [r, i]).filter(([r]) => r.steps.some((x) => ["lights_off", "group", "scene"].includes(x.t)));
  return `<h3>Lys på faste tider</h3><p class="nt2">${S.groups.length ? "Træk et rum ned på døgnet, eller tryk på det. Træk i enderne for at ændre tiden." : "Lav et rum først. Så kan du trække det ned på døgnet."}</p><div class="chips2 row">${chips}</div>
  <div class="day" data-day><div class="sky" style="background:${skyCss()}"><u style="left:${X(set) * 100}%">${ic("set")}${hm(set)}</u><u style="left:${X(rise) * 100}%">${ic("rise")}${hm(rise)}</u>${[0, 25, 50, 75, 100].map((x, i) => `<b style="left:${x}%">${["12", "18", "00", "06", "12"][i]}</b>`).join("")}</div>
    <i class="lynow" style="left:${X(S.clock.min) * 100}%"></i>${S.plans.map((p) => `<div class="pl${p.on ? "" : " off"}" data-p="${esc(p.id)}"><div class="pl-t">${barHtml(p)}</div><small>${planLine(p)}</small></div>`).join("") || `<p class="nt2" style="padding:22px 16px 10px;margin:0;text-align:center;max-width:none">Ingen faste tider endnu</p>`}</div>
  ${S.clock.tz && S.clock.tz !== Intl.DateTimeFormat().resolvedOptions().timeZone ? `<p class="nt2" style="margin-top:10px">Tiderne er husets egen tid. Klokken er ${hm(S.clock.min)} derhjemme.</p>` : ""}
  ${S.stats.wizOn && !S.stats.wizBox ? `<p class="nt2" style="margin-top:10px">WiZ-lamper følger først de faste tider, når der er en hjemme-boks. <button class="lnk2" data-do="wiz">Se hvordan</button></p>` : ""}
  <h3>Når noget sker</h3><p class="nt2">Klik to dele sammen: hvad der sker, og hvad lyset gør.</p>
  ${mine.map(([r, i]) => `<div class="rl${r.on ? "" : " off"}"><button class="t" data-rule="${i}"><b>${esc(r.when && r.when.type === "event" ? lblOfEv(r.when.event) : r.when && r.when.type === "time" ? "Klokken " + r.when.at : r.name)}</b><small>${esc(r.steps.map(stepTxt).join(", "))}</small></button><button class="sw2" role="switch" aria-checked="${!!r.on}" data-rsw="${i}" aria-label="${esc(r.name)}"></button></div>`).join("")}
  <button class="big2 go" data-do="newrule">Ny regel</button>`;
}
const stepTxt = (x) => (x.t === "lights_off" ? "sluk alt lys" : x.t === "group" ? `${x.on ? "tænd" : "sluk"} ${x.group}${x.on && x.bri ? ` på ${x.bri} %` : ""}` : x.t === "scene" ? `kør ${x.name || "scene"}` : typeof rtStepText === "function" ? rtStepText(x).replace(/^\S+\s/, "").toLowerCase() : x.t);
function addPlan(gid, at) {
  const p = { id: "p" + Date.now().toString(36), on: true, g: gid, name: "", from: at == null ? "set" : snap(at), to: at == null ? "22:30" : hm(tMin(snap(at)) + 180), days: [], bri: null };
  S.plans.push(p); savePlansSoon(); buzz(14); render();
  const el = $1(`[data-p="${p.id}"]`, main); if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" }); toast(`${planName(p)}: ${planTxt(p)}`);
}
function snap(m) { m = ((m % 1440) + 1440) % 1440; const s = sun(); for (const k of ["set", "rise"]) if (Math.abs(m - s[k]) <= 13) return k; return hm(Math.round(m / 15) * 15); }

/* ---- Vi er væk ---- */
const NIGHTN = (d, i) => (i === 0 ? "I aften" : i === 1 ? "I morgen" : cap1(new Date(d + "T12:00").toLocaleDateString("da-DK", { weekday: "long" })));
function range() { const s = S.sims[night]; let a = 1500, b = 0; for (const l of (s && s.lanes) || []) for (const x of l.segs) if (x[0] >= 840) { a = Math.min(a, x[0]); b = Math.max(b, x[1]); } if (!b) return [960, 1440]; return [Math.floor((a - 20) / 60) * 60, Math.ceil((b + 10) / 60) * 60]; }
function awayHtml() {
  const t = S.tryg, s = S.sims[night], lanes = (s && s.lanes) || [], [a, b] = range(); if (scrub == null || scrub < a || scrub > b) scrub = clamp(a + (b - a) * .42, a, b);
  const chosen = new Set(t.lights.map((l) => l.key || [l.kind, l.id, l.res || ""].join(":"))), pc = (m) => ((clamp(m, a, b) - a) / (b - a)) * 100;
  const mor = lanes.flatMap((l) => l.segs.filter((x) => x[0] < 720).map((x) => [l.name, x])).sort((p, q) => p[1][0] - q[1][0]);
  const since = t.since ? new Date(t.since).toLocaleString("da-DK", { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";
  const ticks = []; for (let m = a; m <= b; m += Math.max(60, Math.ceil((b - a) / 60 / 5) * 60)) ticks.push(hm(m));
  return `<div class="hse">${HOUSE}<div class="tm"></div><div class="cap"></div>${lanes.length ? `<button class="play" data-do="play" aria-label="Afspil aftenen">${ic("play")}</button>` : ""}</div>
  ${lanes.length ? `<div class="scr" data-scr role="slider" tabindex="0" aria-label="Tidspunkt på aftenen" aria-valuemin="${a}" aria-valuemax="${b}" aria-valuenow="${Math.round(scrub)}">${lanes.map((l) => `<div class="la"><span>${esc(l.name)}</span><div>${l.segs.filter((x) => x[0] >= 840).map((x) => `<i style="left:${pc(x[0])}%;width:${Math.max(1.2, pc(x[1]) - pc(x[0]))}%;opacity:${x[2] ? .35 + x[2] / 155 : .95}"></i>`).join("")}</div></div>`).join("")}<div class="axis">${ticks.map((x) => `<span>${x}</span>`).join("")}</div><i class="lycur"></i></div>
    <div class="seg3">${S.sims.map((x, i) => `<button data-night="${i}" aria-pressed="${i === night}">${NIGHTN(x.day, i)}</button>`).join("")}</div>${mor.length ? `<p class="nt2" style="margin-top:8px">Om morgenen er der lys fra ${hm(mor[0][1][0])} til ${hm(Math.max(...mor.map((x) => x[1][1])))}.</p>` : ""}` : `<p class="nt2" style="margin:14px 2px">Vælg de lamper, der skal være med. Så laver Fnug en ny, naturlig aften hver dag.</p><button class="big2 warm" data-do="suggest">Vælg for mig</button>`}
  ${lanes.length || t.on ? `<div class="st8${t.on ? " on" : ""}"><b>${t.on ? "Huset ser beboet ud" : "Klar, når I tager afsted"}</b><p>${t.on ? `Slået til ${esc(since)}. ${S.hasCam ? "Du får besked med det samme, hvis kameraet ser noget." : "Kameraet er ikke forbundet, så der kommer ingen alarmer."}` : "De valgte lamper følger aftenen herover. Resten kører videre på deres faste tider."}</p><button class="big2 ${t.on ? "" : "go"}" data-do="away">${t.on ? "Vi er hjemme igen" : "Vi tager afsted"}</button></div>` : ""}
  <div class="lnr"><div><b>Slå til af sig selv</b><small>${S.home ? "Når min telefon forlader huset, og fra igen når jeg er hjemme" : "Kræver, at du sætter Mit hjem under Rutiner"}</small></div><button class="sw2" role="switch" aria-checked="${!!t.auto}" data-tg="auto" aria-label="Slå til af sig selv"></button></div>
  <div class="lnr"><div><b>Lys om morgenen</b><small>Kun mens det er mørkt</small></div><button class="sw2" role="switch" aria-checked="${!!t.morgen}" data-tg="morgen" aria-label="Lys om morgenen"></button></div>
  <h3>Sengetid</h3><div class="sl cool" data-sl="bed" style="--v:${bedV(t.bed)}" role="slider" tabindex="0" aria-label="Sengetid" aria-valuetext="${t.bed}"><i></i><span>Omkring<em>${t.bed}</em></span></div><p class="nt2">Tiden skifter lidt hver aften og bliver senere fredag og lørdag.</p>
  <h3>Liv i huset</h3><div class="seg3">${["Roligt", "Normalt", "Livligt"].map((x, i) => `<button data-liv="${i}" aria-pressed="${t.liv === i}">${x}</button>`).join("")}</div>
  <h3>Lamper, der er med</h3><p class="nt2">Vælg højst 12. Lyset ude og i stuen gør mest.</p><div class="chips2">${S.items.filter((d) => d.online !== false || chosen.has(d.key)).map((d) => `<button class="chip2 m" data-in="${esc(d.key)}" aria-pressed="${chosen.has(d.key)}">${ic(lampIc(d))}${esc(d.name)}</button>`).join("") || `<p class="nt2">Ingen lamper fundet endnu.</p>`}</div>
  ${lanes.length ? `<button class="big2" data-do="try" style="margin-top:20px">Prøv på de rigtige lamper</button>` : ""}`;
}
const BED0 = 21 * 60, BED1 = 24 * 60 + 30, bedV = (t) => { let m = mins(t); if (m < 720) m += 1440; return clamp((m - BED0) / (BED1 - BED0), 0, 1); };
const trygLamp = (d) => ({ kind: d.kind, id: d.id, sku: d.sku, res: d.res, name: d.name, dim: !!d.dim });
// Huset: ét vindue pr. slags rum. Det er præcis det, man ser fra vejen.
const WIN = { sove: [212, 92, 30, 24], bad: [170, 94, 18, 20], boern: [112, 92, 34, 24], koekken: [82, 142, 40, 30], gang: [136, 138, 24, 48], stue: [176, 140, 62, 34], kontor: [250, 142, 28, 30], andet: [250, 94, 18, 18] };
const HOUSE = `<svg class="hus" viewBox="0 0 360 236" aria-hidden="true"><defs><linearGradient id="hsk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="k1"/><stop offset=".72" class="k2"/><stop offset="1" class="k3"/></linearGradient><radialGradient id="hgl"><stop offset="0" stop-color="#FFC977" stop-opacity=".75"/><stop offset="1" stop-color="#FFB65A" stop-opacity="0"/></radialGradient><linearGradient id="hfl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFF1D2"/><stop offset="1" stop-color="#FFBF66"/></linearGradient></defs>
<rect width="360" height="236" fill="url(#hsk)"/><g class="stars" fill="#fff">${[[30, 88], [52, 128], [336, 40], [300, 18], [276, 22], [214, 12], [322, 96], [20, 150], [342, 140], [196, 44], [150, 20], [284, 62]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? .9 : 1.4}"/>`).join("")}</g><circle class="moon" cx="246" cy="30" r="9" fill="#FFF4DA"/>
<path class="hill" d="M0 186c60-14 110-10 180-6s130-10 180-2v58H0z"/><path class="tree" d="M322 190v-26M322 172c-13 0-18-9-18-20 0-13 8-22 18-22s18 9 18 22c0 11-5 20-18 20z"/>
<path class="hw" d="M66 132h230v56H66z"/><path class="hr" d="M50 134l34-56h190l38 56z"/><path class="hr" d="M238 58h16v24h-16z"/>
${Object.entries(WIN).map(([r, [x, y, w, h]]) => `<g data-w="${r}"><ellipse class="w g" cx="${x + w / 2}" cy="${y + h / 2}" rx="${w * 1.25}" ry="${h * 1.3}" fill="url(#hgl)" fill-opacity="0"/><rect class="pane" x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5"/><rect class="w f" x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5" fill="url(#hfl)" fill-opacity="0"/><path class="bar" d="${r === "gang" ? `M${x + w - 6} ${y + h / 2}h.1` : `M${x + w / 2} ${y}v${h}${h > 22 ? `M${x} ${y + h / 2.4}h${w}` : ""}`}"/></g>`).join("")}
<g data-w="ude"><circle class="w g" cx="168" cy="152" r="26" fill="url(#hgl)" fill-opacity="0"/><circle class="w f" cx="168" cy="152" r="3.4" fill="#FFF1D2" fill-opacity="0"/><circle cx="168" cy="152" r="3.4" fill="none" class="bar"/></g>
<path class="ground" d="M0 188h360v48H0z"/>${["koekken", "gang", "stue", "kontor"].map((r) => { const [x, , w] = WIN[r]; return `<path class="w spill" data-s="${r}" d="M${x} 188h${w}l${w * .45} 34h-${w * 1.9}z" fill="#FFC56E" fill-opacity="0"/>`; }).join("")}</svg>`;
const mix = (a, b, t) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
function paintHouse() {
  const h = $1(".hse", main); if (!h) return;
  const m = scrub, d = m - sun().set, lanes = ((S.sims[night] || {}).lanes) || [];
  const t1 = clamp((d + 50) / 60, 0, 1), t2 = clamp((d - 10) / 80, 0, 1), c = (day, dusk, nat) => mix(mix(day, dusk, t1), nat, t2);
  const css = { ".k1": c("#7FB2E4", "#3B4A86", "#070C20"), ".k2": c("#CFE2F2", "#E58A6B", "#17224A"), ".k3": c("#E9F1F6", "#FFC18E", "#26345F") };
  for (const k in css) $1(k, h).style.stopColor = css[k];
  const st = (q, o) => $$1(q, h).forEach((e) => Object.assign(e.style, o));
  st(".stars", { opacity: t2 * .85 }); st(".moon", { opacity: t2 }); st(".hill", { fill: c("#7FA07E", "#4B4560", "#0C1430") }); st(".ground", { fill: c("#6F9270", "#3A3650", "#080E22") });
  st(".tree", { fill: c("#5E8A66", "#3A3853", "#0A1129"), stroke: c("#6B5A4B", "#3A3853", "#0A1129"), strokeWidth: 3 }); st(".hw", { fill: c("#F3EDE4", "#8A6E86", "#2A3866") }); st(".hr", { fill: c("#B8604E", "#5D3E5C", "#1B2750") });
  st(".pane", { fill: c("#5C7690", "#2F3357", "#0A1128") }); st(".bar", { stroke: c("#FFFFFF", "#6E5F86", "#1C284F"), strokeWidth: 2, strokeLinecap: "round" });
  const lv = {}, names = [];
  for (const l of lanes) { const x = l.segs.find((q) => m >= q[0] && m < q[1]); if (x) { lv[l.role] = Math.max(lv[l.role] || 0, x[2] ? .4 + x[2] / 167 : 1); names.push(l.name); } }
  $$1("[data-w]", h).forEach((g) => { const v = lv[g.dataset.w] || 0; $1(".f", g).style.fillOpacity = v; $1(".g", g).style.fillOpacity = v * (.35 + t2 * .65); });
  $$1("[data-s]", h).forEach((e) => (e.style.fillOpacity = (lv[e.dataset.s] || 0) * .16 * t2));
  $1(".tm", h).textContent = hm(m); $1(".cap", h).textContent = !lanes.length ? "Sådan ser et tomt hus ud" : names.length ? (names.length > 3 ? `${names.length} lamper er tændt` : names.join(", ")) : "Alt er slukket";
  const scr = $1("[data-scr]", main); if (scr) { const [a, b] = range(), w = scr.clientWidth - 96; $1(".lycur", scr).style.left = 96 + ((m - a) / (b - a)) * w + "px"; scr.setAttribute("aria-valuenow", Math.round(m)); scr.setAttribute("aria-valuetext", hm(m)); }
}
function play(on = !playing) {
  cancelAnimationFrame(playing); playing = 0; const btn = $1(".play", main);
  if (on) { const [a, b] = range(); let last = 0; if (scrub >= b - 5) scrub = a; const step = (t) => { if (!root || root.hidden || tab !== "vaek") { playing = 0; return; } if (last) scrub += ((t - last) / 14000) * (b - a); last = t; if (scrub >= b) { scrub = b; paintHouse(); return play(false); } paintHouse(); playing = requestAnimationFrame(step); }; playing = requestAnimationFrame(step); }
  if (btn) { btn.innerHTML = ic(on ? "pause" : "play"); btn.setAttribute("aria-label", on ? "Stop" : "Afspil aftenen"); }
}
async function tryReal() {
  const l = S.tryg.lights.map((x) => byKey([x.kind, x.id, x.res || ""].join(":"))).filter((d) => d && d.online !== false);
  if (!l.length) return toast("Ingen af lamperne svarer lige nu");
  toast("Hver lampe skifter kort, én ad gangen");
  for (const d of l) { const was = d.on; await setLamps([d], { on: !was }); await new Promise((r) => setTimeout(r, 1400)); await setLamps([d], { on: was }); if (!root || root.hidden) return; }
  toast("Færdig. Alle lamper er som før.");
}

/* ---- Panel ---- */
let pnClose = null;
function panel(html, wire, { keep, onClose } = {}) {
  const bg = $1(".pn-bg"), pn = $1(".pn"), top = keep ? pn.scrollTop : 0, left = keep ? $$1(".chips2.row", pn).map((x) => x.scrollLeft) : []; pnClose && pnClose(); pnClose = onClose || null;
  pn.innerHTML = `<button class="x2" data-pnx aria-label="Luk">${ic("x")}</button>${html}`; pn.scrollTop = top; $$1(".chips2.row", pn).forEach((x, i) => (x.scrollLeft = left[i] || 0)); bg.classList.add("show"); $1("[data-pnx]", pn).onclick = closePanel; wire && wire(pn);
}
function closePanel() { const c = pnClose; pnClose = null; $1(".pn-bg").classList.remove("show"); c && c(); render(); }
const slider = (id, v, label, val, cls = "") => `<div class="sl ${cls}" data-sl="${id}" style="--v:${v}" role="slider" tabindex="0" aria-label="${label}" aria-valuetext="${val}"><i></i><span>${label}<em>${val}</em></span></div>`;
function wireSlider(el, { get, set, done, step = .01 }) {
  const put = (v, fin) => { v = clamp(v, 0, 1); el.style.setProperty("--v", v); const t = set(v); if (t != null) { $1("em", el).textContent = t; el.setAttribute("aria-valuetext", t); } fin && done && done(v); };
  el.onpointerdown = (e) => {
    const r = el.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, v0 = get(); let act = false;
    const mv = (q) => { const dx = q.clientX - x0; if (!act) { if (Math.abs(q.clientY - y0) > 10 && Math.abs(q.clientY - y0) > Math.abs(dx)) return up(); if (Math.abs(dx) < 5) return; act = held = true; try { el.setPointerCapture(e.pointerId); } catch {} } put(v0 + dx / r.width); };
    const up = (q) => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); held = false; if (!q) return; if (act) put(get(), true); else if (q.type === "pointerup") put((q.clientX - r.left) / r.width, true); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  };
  el.onkeydown = (e) => { const s = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step }[e.key]; if (s) { e.preventDefault(); put(get() + s * 5, true); } };
}
function lampPanel(d) {
  const inTryg = () => S.tryg.lights.some((l) => [l.kind, l.id, l.res || ""].join(":") === d.key), B = { govee: "Govee", aqara: "Aqara", tuya: "Tuya (Spectrum, LDV, Nedis)", ewe: "eWeLink", wiz: "WiZ" };
  panel(`<h4>${esc(d.name)}</h4>${d.dim ? slider("lp", (d.bri || 100) / 100, "Lysstyrke", (d.bri || 100) + " %") : `<button class="big2 ${d.on ? "" : "warm"}" data-x="tog">${d.on ? "Sluk" : "Tænd"}</button>`}
    <label>Rum</label><div class="chips2">${S.groups.map((g) => `<button class="chip2" data-rm="${esc(g.id)}" aria-pressed="${g.members.includes(d.key)}">${ic(g.type)}${esc(g.name)}</button>`).join("")}<button class="chip2" data-rm="+">${ic("plus")}Nyt rum</button></div>
    <label>Navn</label><input type="text" maxlength="40" id="lyNm" value="${esc(d.name)}" aria-label="Lampens navn">
    <div class="lnr" style="margin-top:14px;border:0"><div><b>Med, når vi er væk</b><small>${esc(B[d.kind] || d.kind)}</small></div><button class="sw2" role="switch" aria-checked="${inTryg()}" data-x="tryg" aria-label="Med, når vi er væk"></button></div>`, (pn) => {
    const sl = $1("[data-sl]", pn), nm = $1("#lyNm", pn); let v = (d.bri || 100) / 100;
    nm.onkeydown = (e) => { if (e.key === "Enter") nm.blur(); };
    nm.onchange = async () => { const n = nm.value.trim(); if (n === d.name) return; try { await call("/devices/name", { key: d.key, name: n }); d.name = n || d.orig || d.name; $1("h4", pn).textContent = d.name; cachePut(); toast(n ? "Navnet er gemt" : "Lampen har sit gamle navn igen"); } catch (e) { err(e); } };
    if (sl) wireSlider(sl, { get: () => v, set: (x) => { v = Math.max(.01, x); return Math.round(v * 100) + " %"; }, done: () => setLamps([d], { bri: Math.max(1, Math.round(v * 100)) }) });
    pn.onclick = (e) => {
      const rm = e.target.closest("[data-rm]"), x = e.target.closest("[data-x]");
      if (rm) { if (rm.dataset.rm === "+") { const g = newGroup([d.key]); return roomPanel(g, true); } const g = S.groups.find((q) => q.id === rm.dataset.rm), has = g.members.includes(d.key); g.members = has ? g.members.filter((k) => k !== d.key) : [...g.members, d.key]; rm.setAttribute("aria-pressed", String(!has)); saveGroupsSoon(); }
      if (x && x.dataset.x === "tog") { setLamps([d], { on: !d.on }); closePanel(); }
      if (x && x.dataset.x === "tryg") { toggleTryg(d); x.setAttribute("aria-checked", String(inTryg())); }
    };
  });
}
function toggleTryg(d) { const k = (l) => [l.kind, l.id, l.res || ""].join(":"), has = S.tryg.lights.some((l) => k(l) === d.key); if (!has && S.tryg.lights.length >= 12) return toast("Højst 12 lamper"); if (!has && d.kind === "wiz" && !S.stats.wizBox) return toast("WiZ kan først være med, når der er en hjemme-boks. Den sætter du op under WiZ."); saveTryg({ lights: has ? S.tryg.lights.filter((l) => k(l) !== d.key) : [...S.tryg.lights, trygLamp(d)] }); }
const newGroup = (members = [], name = "Nyt rum", type) => { const g = { id: "g" + Date.now().toString(36) + Math.floor(Math.random() * 99), name, members, type: type || "andet" }; S.groups.push(g); saveGroupsSoon(); return g; };
function roomPanel(g, fresh) {
  const rank = (d) => (g.members.includes(d.key) ? 0 : 1) + (S.groups.some((x) => x !== g && x.members.includes(d.key)) ? 2 : 0) + (d.online === false ? 4 : 0); // de ledige først
  panel(`<h4>${fresh ? "Nyt rum" : esc(g.name)}</h4><input type="text" maxlength="30" aria-label="Rummets navn" value="${fresh ? "" : esc(g.name)}" placeholder="Fx Stuen" id="lyName"><label>Hvilken slags rum er det?</label><div class="chips2">${TYPES.map(([k, l]) => `<button class="chip2" data-ty="${k}" aria-pressed="${g.type === k}">${ic(k)}${l}</button>`).join("")}</div>
    <label>Lamper</label><div class="chips2">${[...S.items].sort((a, b) => rank(a) - rank(b)).map((d) => `<button class="chip2 m${d.online === false ? " mute" : ""}" data-me="${esc(d.key)}" aria-pressed="${g.members.includes(d.key)}">${esc(d.name)}</button>`).join("")}</div>
    <div class="act2"><button class="big2" data-x="del">Slet rum</button><button class="big2 go" data-x="ok">Færdig</button></div>`, (pn) => {
    const inp = $1("#lyName", pn); let named = !fresh;
    inp.oninput = () => { named = true; g.name = inp.value.trim().slice(0, 30) || "Rum"; saveGroupsSoon(); };
    inp.onkeydown = (e) => { if (e.key === "Enter") closePanel(); };
    pn.onclick = (e) => {
      const ty = e.target.closest("[data-ty]"), me = e.target.closest("[data-me]"), x = e.target.closest("[data-x]");
      if (ty) { g.type = ty.dataset.ty; $$1("[data-ty]", pn).forEach((b) => b.setAttribute("aria-pressed", String(b === ty))); if (!named) { g.name = TYPES.find((q) => q[0] === g.type)[1]; inp.value = g.name; } saveGroupsSoon(); }
      if (me) { const k = me.dataset.me, has = g.members.includes(k); g.members = has ? g.members.filter((q) => q !== k) : [...g.members, k]; me.setAttribute("aria-pressed", String(!has)); saveGroupsSoon(); }
      if (x && x.dataset.x === "ok") closePanel();
      if (x && x.dataset.x === "del") { if (x.dataset.sure) { S.groups = S.groups.filter((q) => q !== g); S.plans = S.plans.filter((p) => p.g !== g.id); saveGroupsSoon(); savePlansSoon(); closePanel(); toast("Rummet er slettet. Lamperne er der stadig."); } else { x.dataset.sure = 1; x.textContent = "Tryk igen for at slette"; } }
    };
  });
}
function planPanel(p) {
  const T = (k) => `<div class="step" data-st="${k}"><button data-d="-5" aria-label="5 minutter tidligere">${ic("minus")}</button><b></b><button data-d="5" aria-label="5 minutter senere">${ic("plus")}</button></div><div class="chips2" style="justify-content:center;margin-top:8px"><button class="chip2" data-sun="${k}:set">${ic("set")}Solnedgang</button><button class="chip2" data-sun="${k}:rise">${ic("rise")}Solopgang</button></div>`;
  panel(`<h4>${esc(planName(p))}</h4><label>Tænder</label>${T("from")}<label>Slukker</label>${T("to")}<label>Styrke</label>${slider("pb", (p.bri || 100) / 100, "Lysstyrke", p.bri ? p.bri + " %" : "Som sidst")}
    <label>Dage</label><div class="dys">${DAYS.map(([n, l]) => `<button class="chip2" data-dy="${n}">${l}</button>`).join("")}</div>
    <div class="lnr" style="margin-top:12px;border:0"><div><b>Slået til</b></div><button class="sw2" role="switch" aria-checked="${!!p.on}" data-x="on" aria-label="Slået til"></button></div><div class="act2"><button class="big2" data-x="del">Slet</button><button class="big2 go" data-x="ok">Færdig</button></div>`, (pn) => {
    const draw = () => { for (const k of ["from", "to"]) $1(`[data-st=${k}] b`, pn).textContent = SUNRE.test(p[k]) ? cap1(tTxt(p[k])) : p[k]; for (const k of ["from", "to"]) $1(`[data-st=${k}] b`, pn).style.fontSize = SUNRE.test(p[k]) ? "18px" : ""; $$1("[data-sun]", pn).forEach((b) => { const [k, s] = b.dataset.sun.split(":"); b.setAttribute("aria-pressed", String(p[k].startsWith(s))); }); $$1("[data-dy]", pn).forEach((b) => b.setAttribute("aria-pressed", String(!p.days.length || p.days.includes(+b.dataset.dy)))); savePlansSoon(); };
    let v = (p.bri || 100) / 100; wireSlider($1("[data-sl]", pn), { get: () => v, set: (x) => { v = Math.max(.01, x); return Math.round(v * 100) + " %"; }, done: () => { p.bri = Math.round(v * 100); savePlansSoon(); } }); draw();
    pn.onclick = (e) => {
      const d = e.target.closest("[data-d]"), s = e.target.closest("[data-sun]"), dy = e.target.closest("[data-dy]"), x = e.target.closest("[data-x]");
      if (d) { const k = d.closest("[data-st]").dataset.st, m = SUNRE.exec(p[k]); p[k] = m ? (() => { const o = clamp(Number(m[2] || 0) + +d.dataset.d, -180, 180); return m[1] + (o ? (o > 0 ? "+" : "") + o : ""); })() : hm(mins(p[k]) + +d.dataset.d); draw(); }
      if (s) { const [k, w] = s.dataset.sun.split(":"); p[k] = p[k].startsWith(w) ? hm(Math.round(tMin(p[k]) / 5) * 5) : w; if (p.from === p.to) p.to = hm(tMin(p.from) + 180); draw(); }
      if (dy) { const n = +dy.dataset.dy; let l = p.days.length ? [...p.days] : DAYS.map((q) => q[0]); l = l.includes(n) ? l.filter((q) => q !== n) : [...l, n]; p.days = l.length === 7 || !l.length ? [] : l; draw(); }
      if (x && x.dataset.x === "on") { p.on = !p.on; x.setAttribute("aria-checked", String(p.on)); savePlansSoon(); }
      if (x && x.dataset.x === "ok") closePanel();
      if (x && x.dataset.x === "del") { S.plans = S.plans.filter((q) => q !== p); savePlansSoon(); closePanel(); toast("Tiden er slettet"); }
    };
  });
}

/* ---- Regel-bygger: to stikdåser, man klikker dele i ---- */
const SIMPLE = (r) => r.steps.every((x) => ["lights_off", "group", "scene"].includes(x.t)) && r.when && (r.when.type === "time" || (r.when.type === "event" && WHEN.some((w) => (w[2] || w[0]) === r.when.event)));
function rulePanel(idx) {
  const old = idx == null ? null : rules[idx], r = old ? JSON.parse(JSON.stringify(old)) : { icon: "💡", name: "", words: "", mode: "auto", on: true, when: null, steps: [] };
  const wTok = (w) => (w.type === "time" ? "time" : icOfEv(w.event)), wLbl = (w) => (w.type === "time" ? "Klokken " + w.at : lblOfEv(w.event));
  let shown = 0;
  const draw = () => panel(`<h4>${old ? "Ret regel" : "Ny regel"}</h4><div class="sock${r.when ? "" : " emp2"}" data-sock="when">${r.when ? `<div class="tok">${ic(wTok(r.when))}<b>${esc(wLbl(r.when))}</b>${r.when.type === "time" ? `<button class="x2" data-at="-15" aria-label="Tidligere">${ic("minus")}</button><button class="x2" data-at="15" aria-label="Senere">${ic("plus")}</button>` : ""}<button class="x2" data-rmw aria-label="Fjern">${ic("x")}</button></div>` : "Hvad skal sætte det i gang?"}</div><div class="link"></div>
    <div class="sock${r.steps.length ? "" : " emp2"}" data-sock="do">${r.steps.map((x, i) => `<div class="tok">${ic(x.t === "group" ? (S.groups.find((g) => g.name === x.group) || {}).type || "bulb" : x.t === "scene" ? "scene" : "off")}<b>${esc(cap1(stepTxt(x)))}</b>${x.t === "group" ? `<button class="sw2" role="switch" aria-checked="${!!x.on}" data-tog="${i}" aria-label="Tænd eller sluk ${esc(x.group)}"></button>` : ""}<button class="x2" data-rms="${i}" aria-label="Fjern">${ic("x")}</button></div>${x.t === "group" && x.on ? slider("s" + i, (x.bri || 100) / 100, "Lysstyrke", (x.bri || 100) + " %") : ""}`).join("") || "Hvad skal lyset gøre?"}</div>
    <label>Når det her sker</label><div class="chips2 row" style="margin:0 -18px;padding:2px 18px 6px">${WHEN.map(([k, l]) => `<button class="chip2" data-tw="${k}">${ic(k)}${l}</button>`).join("")}</div>
    <label>Så gør det her</label><div class="chips2 row" style="margin:0 -18px;padding:2px 18px 6px">${S.groups.map((g) => `<button class="chip2" data-td="g:${esc(g.id)}">${ic(g.type)}${esc(g.name)}</button>`).join("")}<button class="chip2" data-td="off">${ic("off")}Sluk alt lys</button>${S.scenes.map((s, i) => `<button class="chip2" data-td="s:${i}">${ic("scene")}${esc(s.name)}</button>`).join("")}</div>
    <div class="lnr" style="border:0;margin-top:6px"><div><b>Spørg mig først</b><small>Fnug sender en besked, du skal sige ja til</small></div><button class="sw2" role="switch" aria-checked="${r.mode === "ask"}" data-ask aria-label="Spørg mig først"></button></div>
    <div class="act2">${old ? `<button class="big2" data-x="del">Slet</button>` : `<button class="big2" data-x="no">Fortryd</button>`}<button class="big2 go" data-x="ok"${r.when && r.steps.length ? "" : " disabled style=opacity:.45"}>Gem regel</button></div>`, (pn) => {
    r.steps.forEach((x, i) => { const el = $1(`[data-sl=s${i}]`, pn); if (!el) return; let v = (x.bri || 100) / 100; wireSlider(el, { get: () => v, set: (q) => { v = Math.max(.01, q); return Math.round(v * 100) + " %"; }, done: () => { x.bri = Math.round(v * 100); draw(); } }); });
    const addW = (k) => { r.when = k === "time" ? { type: "time", at: "20:00", days: [] } : { type: "event", event: evOf(k), days: [] }; buzz(12); draw(); };
    const addD = (k) => { if (k === "off") { if (!r.steps.some((x) => x.t === "lights_off")) r.steps.push({ t: "lights_off" }); } else if (k[0] === "g") { const g = S.groups.find((q) => q.id === k.slice(2)); if (g && !r.steps.some((x) => x.group === g.name)) r.steps.push({ t: "group", group: g.name, on: true }); } else { const s = S.scenes[+k.slice(2)]; if (s && !r.steps.some((x) => x.id === s.id)) r.steps.push({ t: "scene", id: s.id, name: s.name }); } buzz(12); draw(); };
    pn.onclick = async (e) => {
      const q = (s) => e.target.closest(s); let b;
      if ((b = q("[data-tw]"))) return addW(b.dataset.tw); if ((b = q("[data-td]"))) return addD(b.dataset.td);
      if (q("[data-rmw]")) { r.when = null; return draw(); } if ((b = q("[data-rms]"))) { r.steps.splice(+b.dataset.rms, 1); return draw(); }
      if ((b = q("[data-tog]"))) { const x = r.steps[+b.dataset.tog]; x.on = !x.on; if (!x.on) delete x.bri; return draw(); }
      if ((b = q("[data-at]"))) { r.when.at = hm(mins(r.when.at) + +b.dataset.at); return draw(); }
      if (q("[data-ask]")) { r.mode = r.mode === "ask" ? "auto" : "ask"; return draw(); }
      if (!(b = q("[data-x]")) || b.disabled) return;
      if (b.dataset.x === "no") return closePanel();
      const list = b.dataset.x === "del" ? rules.filter((x) => x.id !== old.id) : (() => { if (!old || !r.name) r.name = `${wLbl(r.when)}: ${r.steps.map(stepTxt).join(", ")}`.slice(0, 40); return old ? rules.map((x) => (x.id === old.id ? r : x)) : [...rules, { ...r, id: "lys" + Date.now().toString(36) }]; })();
      b.disabled = true; try { rules = await rtSave(list); closePanel(); toast(b.dataset.x === "del" ? "Reglen er slettet" : /^home_/.test((r.when || {}).event) && !S.home ? "Gemt. Sæt Mit hjem under Rutiner, så virker den." : "Reglen er gemt"); } catch (x) { b.disabled = false; err(x); }
    };
    $$1("[data-tw],[data-td]", pn).forEach((c) => (c.onpointerdown = (e) => lift(e, c, { delay: 170, html: c.outerHTML, targets: "[data-sock]", drop: (t, moved) => { if (!moved) return c.dataset.tw ? addW(c.dataset.tw) : addD(c.dataset.td); if (!t) return; if (c.dataset.tw && t.dataset.sock === "when") addW(c.dataset.tw); else if (c.dataset.td && t.dataset.sock === "do") addD(c.dataset.td); else toast(c.dataset.tw ? "Den hører til i den øverste" : "Den hører til i den nederste"); } })));
  }, { keep: shown++ });
  draw();
}

/* ---- Mærker ---- */
async function brandsPanel() {
  const st = S.stats || {}, row = (n, t, on, k) => `<div class="lnr"><div><b>${n}</b><small data-bt="${k || ""}">${t}</small></div>${k ? `<button class="chip2" data-br="${k}">${on ? "Skift" : "Forbind"}</button>` : ""}</div>`, cnt = (k) => S.items.filter((d) => d.kind === k).length;
  panel(`<h4>Dine lysmærker</h4>${row("Govee", st.goveeOn ? `${cnt("govee")} lamper` : "Ikke forbundet")}${row("Aqara", st.aqaraOn ? `${cnt("aqara")} kontakter` : "Ikke forbundet", st.aqaraOn, "aqara")}${row("Spectrum, LDV og Nedis", st.tuyaOn ? `${cnt("tuya")} lys og stik` : "Forbindes gennem Smart Life", st.tuyaOn, "tuya")}${row("eWeLink", st.eweOn ? `${cnt("ewe")} lys og kontakter` : "Ikke forbundet", st.eweOn, "ewe")}${row("WiZ", st.wizOn ? `${cnt("wiz")} lys og stik${st.wizBox ? "" : ", kun på wi-fi hjemme"}` : "Styres direkte på jeres wi-fi", st.wizOn, "wiz")}
    ${(S.errors || []).map((e) => `<p class="nt2" style="margin-top:12px">${esc(e)}</p>`).join("")}${(S.hidden || []).length ? `<label>Vises ikke</label><p class="nt2">${S.hidden.map((x) => esc(x.name)).join(", ")}</p>` : ""}<button class="big2" data-x="re" style="margin-top:16px">Hent lamperne igen</button>`, (pn) => {
    pn.onclick = (e) => { const b = e.target.closest("[data-br]"), x = e.target.closest("[data-x]"); if (x) { closePanel(); load(); toast("Henter lamperne…"); } if (b) { closePanel(); brandLogin(b.dataset.br); } };
  });
}
function brandLogin(k) {
  if (k === "wiz") return wizPanel();
  if (k === "aqara") return openAqara();
  if (GUIDES[k]) return GUIDES[k]();
}

/** WiZ-appens fil fra "Local integrations": hjemmets nøgle og pærernes navne. Læses tolerant – filen er ikke beskrevet felt for felt. */
function wizExport(j) {
  let key = ""; const names = {}, hex = (v) => String(v).toLowerCase().replace(/[^0-9a-f]/g, "");
  const walk = (o) => {
    if (!o || typeof o !== "object") return; if (Array.isArray(o)) return o.forEach(walk);
    const e = Object.entries(o), k = e.find(([n, v]) => typeof v === "string" && /(sign\w*|security)_?key/i.test(n) && /^[0-9a-f]{32}$/i.test(v.trim())), m = e.find(([n, v]) => typeof v === "string" && /mac/i.test(n) && hex(v).length === 12), nm = o.name || o.displayName || o.display_name || o.label;
    if (k) key = k[1].trim(); if (m && typeof nm === "string") names[hex(m[1])] = nm.trim().slice(0, 40); e.forEach(([, v]) => walk(v));
  };
  walk(j); return { key, names };
}
async function wizPanel() {
  let st, found, box = null, names = {}, first = 0; const N = wizNative();
  try { st = await call("/wiz/status", {}); } catch (e) { return err(e); }
  st.lamps.forEach((l) => (names[l.id] = l.name));
  if (N) try { box = await N.box({}); } catch {}
  const all = () => { const m = new Map(st.lamps.map((l) => [l.id, l])); for (const l of found || []) m.set(l.id, { id: l.id, dim: !l.known || !!l.bri, live: true }); return [...m.values()]; };
  const ago = () => { const m = Math.max(0, Math.round((Date.now() - st.box.seen) / 60e3)); return m < 2 ? "lige nu" : `for ${m} min siden`; };
  const mo = {}, needKey = () => !st.key && Object.values(wz).some((x) => x.need || x.signed);
  const draw = () => { const l = all(); panel(`<h4>WiZ</h4>${found === undefined ? `<p class="nt2">Leder efter pærer på wi-fi'et…</p>` : found === null ? `<p class="nt2">Åbn Fnug-appen på telefonen derhjemme, og hent den nyeste version. Den kan finde pærerne på jeres wi-fi.</p>` : !found.length ? `<p class="nt2">Ingen pærer svarede. Er telefonen på samme wi-fi som pærerne? I WiZ-appen skal lokal styring være tilladt under Settings, Security.</p>` : `<p class="nt2">Tryk Blink for at se, hvilken pære det er, og giv den et navn.</p>`}
    ${l.map((x) => `<div class="wr"><input type="text" maxlength="40" data-wn="${x.id}" value="${esc(names[x.id] || "")}" placeholder="Fx Sofalampe" aria-label="Navn på pæren"><button class="chip2" data-bl="${x.id}"${x.live ? "" : " disabled style=opacity:.4"}>Blink</button></div>`).join("")}
    ${found && N ? `<div class="act2" style="margin-top:4px"><button class="big2" data-x="scan">Led igen</button><button class="big2 go" data-x="save"${l.length ? "" : " disabled style=opacity:.45"}>Gem pærer</button></div>` : ""}
    <details class="mo" data-mo="key"${mo.key ?? (needKey() ? true : false) ? " open" : ""}><summary><span><b>${needKey() ? "Dine pærer skal bruge en nøgle" : "Hent navne fra WiZ-appen"}</b><small>${st.key ? "Nøglen er gemt" : needKey() ? "Den ligger i WiZ-appen" : "Så slipper du for at skrive dem"}</small></span>${ic("down")}</summary><p class="nt2">1. Åbn WiZ-appen: Settings, Integrations, Local integrations.<br>2. Åbn linket i browseren. Så hentes en fil.<br>3. Vælg filen her.</p><label class="big2 fil">Vælg filen<input type="file" accept=".json,application/json"></label></details>
    <details class="mo" data-mo="box"${mo.box ? " open" : ""}><summary><span><b>Lys, når I er væk</b><small>${st.box ? (st.box.alive ? `Virker. Meldte sig ${ago()}` : "Telefonen derhjemme svarer ikke") : "Kræver en gammel Android-telefon"}</small></span>${ic("down")}</summary><p class="nt2">${st.box ? (st.box.alive ? "Alt er, som det skal være." : "Tjek, at den har strøm og wi-fi.") : "1. Læg telefonen i opladeren derhjemme.<br>2. Installér Fnug på den.<br>3. Åbn denne side på den, og tryk på knappen."}</p>
    ${box ? `<button class="big2" data-x="box">${box.on ? "Stop hjemme-boksen på denne telefon" : "Gør denne telefon til hjemme-boks"}</button>` : ""}</details>`, wire, { keep: first++ }); };
  const scan = async () => { found = undefined; draw(); found = await wizScan(2600); if ($1(".pn-bg").classList.contains("show")) draw(); };
  const save = () => call("/wiz/save", { lamps: all().map((x) => ({ id: x.id, name: names[x.id], dim: x.dim })) });
  const wire = (pn) => {
    $$1(".mo", pn).forEach((d) => (d.ontoggle = () => (mo[d.dataset.mo] = d.open)));
    $$1("[data-wn]", pn).forEach((i) => (i.oninput = () => (names[i.dataset.wn] = i.value)));
    $1("input[type=file]", pn).onchange = async (e) => {
      try {
        const x = wizExport(JSON.parse(await e.target.files[0].text())), n = Object.keys(x.names).length; if (!x.key && !n) return toast("Der var ingen WiZ-nøgle i filen");
        Object.assign(names, x.names); if (x.key) { await call("/creds/save", { service: "wiz", fields: { WIZ_KEY: x.key } }); st.key = true; }
        draw(); toast(x.key && n ? "Nøgle og navne er hentet" : x.key ? "Nøglen er gemt. Navnene skriver du selv." : "Navnene er hentet");
      } catch (er) { toast(er instanceof SyntaxError ? "Det er ikke filen fra WiZ" : er.message); }
    };
    pn.onclick = async (e) => {
      const b = e.target.closest("[data-bl]"), x = e.target.closest("[data-x]"); if ((b || x || {}).disabled) return;
      if (b) { const l = wz[b.dataset.bl], d = { id: b.dataset.bl, name: names[b.dataset.bl] || "Pæren", dim: false }; if (!l) return toast("Pæren svarer ikke"); b.disabled = true; const on = l.on; try { await wizSend(d, { on: !on }); await new Promise((r) => setTimeout(r, 900)); await wizSend(d, { on }); } catch (er) { toast(er.message); } b.disabled = false; return; }
      if (!x) return; const k = x.dataset.x;
      if (k === "scan") return scan();
      if (k === "save") { x.disabled = true; try { await save(); closePanel(); toast("Pærerne er gemt"); load(); } catch (er) { x.disabled = false; err(er); } return; }
      if (k === "box") {
        if (!box.on && !x.dataset.sure) { x.dataset.sure = 1; x.textContent = "Tryk igen, hvis telefonen altid bliver hjemme"; return; }
        try { if (!box.on && all().length) await save(); box = await N.box({ on: !box.on }); toast(box.on ? "Denne telefon passer nu WiZ-lyset" : "Hjemme-boksen er stoppet"); draw(); } catch (er) { err(er); }
      }
    };
  };
  scan();
}

/* ---- Træk og slip ---- */
let drag = null;
function lift(e, el, { delay = 260, html, targets, start, drop, tap, move, bottom }) {
  if (e.button > 0 || drag) return;
  const x0 = e.clientX, y0 = e.clientY; let x = x0, y = y0, up = false, over = null, raf = 0, ghost;
  const t = setTimeout(() => {
    up = held = true; drag = 1; buzz(16); el.classList.add("lift"); start && start();
    ghost = document.createElement("div"); ghost.className = "ghost"; ghost.innerHTML = html; root.appendChild(ghost); if (bottom) $1(".drops").classList.add("show"); place(); tick();
  }, delay);
  const place = () => { const r = ghost.getBoundingClientRect(); ghost.style.transform = `translate(${x - r.width / 2}px,${y - r.height * .62}px)`; const q = document.elementFromPoint(x, y), n = q && q.closest(targets); if (n !== over) { over && over.classList.remove("over"); over = n; if (n) { n.classList.add("over"); buzz(6); } } move && move(x, y, over); };
  const tick = () => { const r = main.getBoundingClientRect(); if (y < r.top + 70) main.scrollTop -= 9; else if (y > r.bottom - 60) main.scrollTop += 9; raf = requestAnimationFrame(tick); };
  const mv = (q) => { x = q.clientX; y = q.clientY; if (up) place(); else if (Math.hypot(x - x0, y - y0) > 9) end(); };
  const tm = (q) => { if (up && q.cancelable) q.preventDefault(); };
  const end = (q) => {
    clearTimeout(t); cancelAnimationFrame(raf); removeEventListener("pointermove", mv); removeEventListener("pointerup", end); removeEventListener("pointercancel", end); document.removeEventListener("touchmove", tm);
    el.classList.remove("lift"); ghost && ghost.remove(); over && over.classList.remove("over"); $1(".drops").classList.remove("show"); held = false; setTimeout(() => (drag = null), 0);
    if (!q) return; const moved = Math.hypot(x - x0, y - y0) > 14;
    if (up) { swallow(); if (q.type === "pointerup") drop(moved ? over : null, moved, x, y); render(); } else if (q.type === "pointerup" && tap) { swallow(); tap(); }
  };
  addEventListener("pointermove", mv); addEventListener("pointerup", end); addEventListener("pointercancel", end); document.addEventListener("touchmove", tm, { passive: false });
}
const swallow = () => { const f = (e) => { e.stopPropagation(); e.preventDefault(); }; addEventListener("click", f, { capture: true, once: true }); setTimeout(() => removeEventListener("click", f, true), 60); };
function lampDown(e, el) {
  const d = byKey(el.dataset.l), from = el.closest("[data-g]").dataset.g; if (!d) return;
  lift(e, el, { html: `<div class="lp on" style="--l:.8"><i>${ic(d.plug ? "plug" : "bulb")}</i><span>${esc(d.name)}</span></div>`, targets: ".rm[data-g],[data-drop]", bottom: true, tap: () => setLamps([d], { on: !d.on }),
    drop: (t, moved) => {
      if (!moved) return lampPanel(d); if (!t) return;
      const src = S.groups.find((g) => g.id === from), out = () => { if (src) src.members = src.members.filter((k) => k !== d.key); };
      if (t.dataset.drop === "new") { out(); const g = newGroup([d.key]); return roomPanel(g, true); }
      if (t.dataset.drop === "none" || t.dataset.g === "") { out(); saveGroupsSoon(); return; }
      if (t.dataset.g === from) return;
      out(); const g = S.groups.find((q) => q.id === t.dataset.g); if (g && !g.members.includes(d.key)) g.members.push(d.key); saveGroupsSoon(); buzz(20); toast(`${d.name} er flyttet til ${g.name}`);
    } });
}
function barDown(e, el) { // træk = dæmp · tryk = tænd/sluk · hold = flyt rummet
  const rm = el.closest(".rm"), g = S.groups.find((q) => q.id === rm.dataset.g), list = lampsOf(g).filter((d) => d.online !== false), dims = list.filter((d) => d.dim); if (e.button > 0) return;
  const x0 = e.clientX, y0 = e.clientY, w = el.clientWidth, v0 = roomLevel(dims.length ? dims : list); let mode = "", v = v0;
  const hold = setTimeout(() => { off(); mode = "hold"; reorder(e, rm, g); }, 330);
  const show = () => { rm.style.setProperty("--b", v); $1(".rm-pct", rm).innerHTML = Math.round(v * 100) + "<sup>%</sup>"; rm.classList.toggle("lit", v > 0); };
  const mv = (q) => { const dx = q.clientX - x0, dy = q.clientY - y0; if (!mode) { if (Math.abs(dy) > 9 && Math.abs(dy) > Math.abs(dx)) return off(); if (Math.abs(dx) < 7) return; clearTimeout(hold); if (!dims.length) return off(); mode = "dim"; held = true; rm.classList.add("drag"); try { el.setPointerCapture(e.pointerId); } catch {} } v = clamp(v0 + dx / w, 0, 1); show(); };
  const off = () => { clearTimeout(hold); removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); held = false; rm.classList.remove("drag"); };
  const up = (q) => { off(); if (mode === "dim") { swallow(); if (v < .02) setLamps(list, { on: false }, g.name); else { const on = dims.filter((d) => d.on); setLamps(on.length ? on : dims, { bri: Math.max(1, Math.round(v * 100)) }, g.name); } } else if (q.type === "pointerup") { swallow(); toggleRoom(list, g.name); } };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
}
function reorder(e, rm, g) {
  const c = { button: 0, clientX: e.clientX, clientY: e.clientY };
  lift(c, rm, { delay: 0, html: `<section class="rm" style="--b:0">${roomBar(g, lampsOf(g))}</section>`, targets: ".rm[data-g]:not([data-g=\"\"])", drop: (t, moved) => { if (!moved) return roomPanel(g); const ids = $$1(".rm[data-g]", main).map((q) => q.dataset.g).filter(Boolean); S.groups.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)); saveGroupsSoon(); },
    move: (x, y, over) => { if (!over || over === rm) return; const r = over.getBoundingClientRect(); y < r.top + r.height / 2 ? over.before(rm) : over.after(rm); } });
}
function planDown(e, el) {
  const row = el.closest("[data-p]"), p = S.plans.find((q) => q.id === row.dataset.p), h = e.target.closest("[data-h]"), k = h && h.dataset.h, tr = $1(".pl-t", row), w = tr.clientWidth, x0 = e.clientX, a0 = tMin(p.from), b0 = tMin(p.to), len = (((b0 - a0) % 1440) + 1440) % 1440; let act = false, bub;
  e.preventDefault(); held = true;
  const draw = () => { tr.innerHTML = barHtml(p); const m = tMin(k === "b" ? p.to : p.from); bub = document.createElement("div"); bub.className = "bub"; const t = k === "b" ? p.to : p.from; bub.textContent = k ? (SUNRE.test(t) ? cap1(tTxt(t)) : t) : `${hm(tMin(p.from))} til ${hm(tMin(p.to))}`; bub.style.left = clamp(X(m) * 100, 14, 86) + "%"; tr.appendChild(bub); $1("small", row).innerHTML = planLine(p); };
  let lastS = p.from + p.to;
  const mv = (q) => { const dx = q.clientX - x0; if (!act && Math.abs(dx) < 5) return; act = true; const dm = (dx / w) * 1440; if (k === "a") { const n = snap(clamp(dm, -1425 + len, len - 15) + a0); if (tMin(n) !== tMin(p.to)) p.from = n; } else if (k === "b") { const n = snap(b0 + clamp(dm, 15 - len, 1425 - len)); if (tMin(n) !== tMin(p.from)) p.to = n; } else { p.from = snap(a0 + dm); p.to = SUNRE.test(p.to) && Math.abs(dm) < 8 ? p.to : hm(Math.round((tMin(p.from) + len) / 5) * 5); } if (p.from + p.to !== lastS) { lastS = p.from + p.to; buzz(4); } draw(); };
  const up = (q) => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up); held = false; if (act) { swallow(); savePlansSoon(); render(); } else if (q.type === "pointerup") { swallow(); planPanel(p); } };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
}
function scrubDown(e, el) {
  play(false); const r = el.getBoundingClientRect(), [a, b] = range(), y0 = e.clientY, x0 = e.clientX; let act = false; const at = (x) => { scrub = clamp(a + ((x - r.left - 96) / (r.width - 96)) * (b - a), a, b); paintHouse(); };
  const mv = (q) => { if (!act) { if (Math.abs(q.clientY - y0) > 10 && Math.abs(q.clientY - y0) > Math.abs(q.clientX - x0)) return off(); if (Math.abs(q.clientX - x0) < 4) return; act = held = true; try { el.setPointerCapture(e.pointerId); } catch {} } at(q.clientX); };
  const off = (q) => { removeEventListener("pointermove", mv); removeEventListener("pointerup", off); removeEventListener("pointercancel", off); held = false; if (q && q.type === "pointerup" && !act) at(q.clientX); };
  addEventListener("pointermove", mv); addEventListener("pointerup", off); addEventListener("pointercancel", off);
}

/* ---- Tryk ---- */
// Steder, man kan gætte ud fra navnet – på dansk og engelsk, for mange lamper hedder "Driveway 1" fra fabrikken
const SPOTS = [[/driveway|indkørsel|garage|carport/i, "ude", "Indkørslen"], [/\bfront|facade|hoveddør|porch/i, "ude", "Foran huset"], [/\bude|\bhave|terrasse|altan|outdoor|garden|yard|patio|\btree|net light|ground|lawn|projector/i, "ude", "Haven"], [/køk|spise|kitchen|dining/i, "koekken", "Køkkenet"], [/sove|seng|bedroom/i, "sove", "Soveværelset"], [/børn|barn|kids|nursery/i, "boern", "Børneværelset"], [/\bbad|toilet|bath/i, "bad", "Badeværelset"], [/gang|entr|bryggers|hall|stair/i, "gang", "Entréen"], [/kontor|office|desk/i, "kontor", "Kontoret"], [/stue|sofa|\btv\b|living|lounge/i, "stue", "Stuen"]];
function roomPlan() { // navn → { t, m }: rum fra mærkets egen app først, ellers gæt
  const by = new Map(), spot = (s) => SPOTS.find(([r]) => r.test(s)), put = (n, t, d) => { if (!by.has(n)) by.set(n, { t, m: [] }); by.get(n).m.push(d.key); }, later = [];
  for (const d of S.items) { const s = spot(d.name) || (d.room && spot(d.room)); if (s) put(s[2], s[1], d); else later.push(d); }
  for (const d of later) if (d.room && !/default|standard|^(mit )?hjem$|^(my )?home$/i.test(d.room)) put(cap1(d.room), "andet", d);
  return by;
}
function guessRooms() {
  const by = roomPlan(); if (!by.size) { newGroup([], "Nyt rum"); toast("Navnene sagde mig ikke nok, så her er et tomt rum"); return render(); }
  for (const [n, x] of by) newGroup(x.m, n, x.t); main.scrollTop = 0; render(); toast(`${by.size} rum er klar`);
}
function suggest() { // én lampe pr. slags rum først – det ligner et hus med liv i
  const typeOf = (d) => (S.groups.find((g) => g.members.includes(d.key)) || {}).type || "andet", order = ["stue", "koekken", "sove", "ude", "bad", "gang", "boern", "kontor", "andet"], l = S.items.filter((d) => d.online !== false && !(d.kind === "wiz" && !S.stats.wizBox) && !(d.plug && /kaffe|tv|frys|køl|server|router/i.test(d.name))), out = [];
  for (let i = 0; i < 3 && out.length < 8; i++) for (const t of order) { const d = l.filter((q) => typeOf(q) === t)[i]; if (d && out.length < 8) out.push(d); }
  if (!out.length) return toast("Ingen lamper svarer lige nu"); saveTryg({ lights: out.map(trygLamp) }, true); toast(`${out.length} lamper er valgt`);
}
async function onClick(e) {
  const q = (s) => e.target.closest(s); let b;
  if ((b = q(".ly-tabs button"))) { play(false); tab = b.dataset.t; main.scrollTop = 0; return render(); }
  if (q("[data-back]")) return close();
  if ((b = q("[data-off]"))) { const d = byKey(b.dataset.off); return d && lampPanel(d); }
  if (b = q(".offl summary")) { offOpen = !b.parentNode.open; return; }
  if ((b = q("[data-room]"))) return roomPanel(S.groups.find((g) => g.id === b.dataset.room));
  if ((b = q("[data-l]")) && main.contains(b)) { if (e.detail === 0) { const d = byKey(b.dataset.l); d && setLamps([d], { on: !d.on }); } return; }
  if ((b = q(".rm-bar"))) { if (e.detail === 0) { const g = S.groups.find((x) => x.id === b.closest(".rm").dataset.g); toggleRoom(lampsOf(g), g.name); } return; }
  if ((b = q("[data-scene]"))) { const s = S.scenes[+b.dataset.scene]; try { await call("/aqara/scene", { id: s.id, name: s.name }); toast(s.name + " kører"); } catch (x) { err(x); } return; }
  if ((b = q("[data-new]"))) return e.detail === 0 ? addPlan(b.dataset.new) : undefined;
  if ((b = q("[data-rsw]"))) { const r = rules[+b.dataset.rsw]; r.on = !r.on; render(); try { rules = await rtSave(rules); } catch (x) { r.on = !r.on; err(x); } return render(); }
  if ((b = q("[data-rule]"))) { const i = +b.dataset.rule; return SIMPLE(rules[i]) ? rulePanel(i) : editRoutine(i); }
  if ((b = q("[data-bar]"))) { if (e.detail === 0) planPanel(S.plans.find((p) => p.id === b.closest("[data-p]").dataset.p)); return; }
  if ((b = q("[data-night]"))) { night = +b.dataset.night; play(false); return render(); }
  if ((b = q("[data-tg]"))) { if (b.dataset.tg === "auto" && !S.home && !S.tryg.auto) { toast("Sæt Mit hjem her først, så virker det"); return openRoutines(); } saveTryg({ [b.dataset.tg]: !S.tryg[b.dataset.tg] }); return render(); }
  if ((b = q("[data-liv]"))) { saveTryg({ liv: +b.dataset.liv }); return render(); }
  if ((b = q("[data-in]"))) { toggleTryg(byKey(b.dataset.in)); return render(); }
  if (!(b = q("[data-do]"))) return;
  const k = b.dataset.do;
  if (k === "alloff") { const on = S.items.filter((d) => d.on); return on.length ? setLamps(on, { on: false }, "Alt lys") : toast("Alt er allerede slukket"); }
  if (k === "again") { toast("Spørger lamperne igen…"); return load(); } if (k === "brands") return brandsPanel(); if (k === "wiz") return wizPanel(); if (k === "guess") return guessRooms(); if (k === "newroom") return roomPanel(newGroup(), true); if (k === "newrule") return rulePanel(null); if (k === "suggest") return suggest(); if (k === "play") return play(); if (k === "try") return tryReal();
  if (k === "tip") { try { localStorage.setItem("fnug.lys.tip", "1"); } catch {} return render(); }
  if (k === "away") { const on = !S.tryg.on; saveTryg({ on }, true); S.tryg.since = Date.now(); render(); toast(on ? "Fnug passer på huset. God tur!" : "Velkommen hjem"); if (typeof loadToday === "function") setTimeout(() => loadToday(true), 1500); }
}
function onDown(e) {
  const q = (s) => e.target.closest(s); let b;
  if (q("[data-room]")) return;
  if ((b = q(".lp[data-l]")) && main.contains(b)) return lampDown(e, b);
  if ((b = q(".rm-bar"))) return barDown(e, b);
  if ((b = q("[data-new]"))) return lift(e, b, { delay: 170, html: b.outerHTML, targets: "[data-day]", tap: () => addPlan(b.dataset.new), drop: (t, moved, x) => { if (!moved) return addPlan(b.dataset.new); if (!t) return; const r = t.getBoundingClientRect(); addPlan(b.dataset.new, 720 + ((x - r.left) / r.width) * 1440); } });
  if ((b = q("[data-bar]"))) return planDown(e, b);
  if ((b = q("[data-scr]"))) return scrubDown(e, b);
  if ((b = q("[data-sl=bed]")) && !b.onpointerdown) { let v = bedV(S.tryg.bed); wireSlider(b, { get: () => v, set: (x) => { v = x; return hm(Math.round((BED0 + v * (BED1 - BED0)) / 15) * 15); }, done: () => saveTryg({ bed: hm(Math.round((BED0 + v * (BED1 - BED0)) / 15) * 15) }), step: .0143 }); b.onpointerdown(e); }
}
function onKey(e) {
  if (e.key === "Escape") return $1(".pn-bg").classList.contains("show") ? closePanel() : close();
  const s = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key], b = e.target.closest(".rm-bar"), c = e.target.closest("[data-scr]");
  if (b && (s || e.key === "Enter" || e.key === " ")) { e.preventDefault(); const g = S.groups.find((x) => x.id === b.closest(".rm").dataset.g), l = lampsOf(g); if (!s) return toggleRoom(l, g.name); const d = l.filter((x) => x.dim); d.length && setLamps(d, { bri: clamp(Math.round(roomLevel(d) * 100) + s * 10, 1, 100) }, g.name); }
  if (c && s) { e.preventDefault(); const [a, z] = range(); scrub = clamp(scrub + s * 10, a, z); paintHouse(); }
}

/* ---- Åbn og luk ---- */
function build() {
  const st = document.createElement("style"); st.textContent = CSS; document.head.appendChild(st);
  root = document.createElement("div"); root.className = "ly"; root.hidden = true; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "Lys");
  root.innerHTML = `<div class="ly-top"><button class="rb" data-back aria-label="Tilbage">${ic("back")}</button><h2>Lys<small></small></h2><button class="rb" data-do="brands" aria-label="Lysmærker">${ic("gear")}</button><button class="rb" data-do="alloff" aria-label="Sluk alt lys">${ic("off")}</button></div><div class="ly-main"></div><div class="ly-tabs" role="tablist"><i></i>${TABS.map(([k, l]) => `<button role="tab" data-t="${k}">${l}</button>`).join("")}</div>
    <div class="drops"><div data-drop="none">Tag ud af rummet</div><div data-drop="new">${ic("plus")}Nyt rum</div></div><div class="pn-bg"><div class="pn" role="dialog"></div></div>`;
  document.body.appendChild(root); main = $1(".ly-main"); if (typeof pullRefresh === "function") { const h = document.createElement("div"); h.className = "ly-pull"; root.insertBefore(h, main); pullRefresh(main, h, () => load()); }
  root.addEventListener("click", onClick); root.addEventListener("pointerdown", onDown); root.addEventListener("keydown", onKey); root.addEventListener("contextmenu", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
  $1(".pn-bg").addEventListener("click", (e) => { if (e.target.classList.contains("pn-bg")) closePanel(); });
  addEventListener("popstate", () => { if (root.hidden || !openedHist) return; if (document.querySelector("#sheetBg.show")) { closeSheet(); history.pushState({ lys: 1 }, ""); return; } if ($1(".pn-bg").classList.contains("show")) { closePanel(); history.pushState({ lys: 1 }, ""); return; } openedHist = false; close(); });
}
function open(t) {
  if (!root) build(); const c = cacheGet(); if (c) Object.assign(S, c); if (TABS.some((x) => x[0] === t)) tab = t; else if (t === "maerker") { tab = "rum"; setTimeout(brandsPanel, 350); } scrub = null; night = 0;
  root.hidden = false; document.documentElement.classList.add("lys-open"); root.classList.add("in"); setTimeout(() => root.classList.remove("in"), 320); main.scrollTop = 0; if (!openedHist) { history.pushState({ lys: 1 }, ""); openedHist = true; }
  render(); load(); clearInterval(open.t); open.t = setInterval(() => { S.clock.min = (S.clock.min + 1) % 1440; }, 60e3);
}
function close() { if (!root || root.hidden) return; play(false); clearInterval(open.t); $1(".pn-bg").classList.remove("show"); pnClose = null; root.hidden = true; document.documentElement.classList.remove("lys-open"); if (openedHist) { openedHist = false; history.back(); } if (typeof renderHus === "function" && $1 && document.querySelector("#vHuset.on")) renderHus(); }
let fresh = 0; const warm = () => { if (!S.items.length) { const c = cacheGet(); if (c) Object.assign(S, c); } };
window.FnugLys = { open, close, wiz: wizDirect,
  /** Til "Huset": hvad er tændt, uden at spørge lamperne igen */
  peek: () => { warm(); const l = live(S.items); return { total: l.length, gone: S.items.length - l.length, on: l.filter((d) => d.on).length, rooms: S.groups.map((g) => ({ id: g.id, name: g.name, on: live(lampsOf(g)).some((d) => d.on) })) }; },
  /** Frisk status til "Huset", højst hvert 2. minut */
  stale: () => { fresh = 0; },
  refresh: async () => { warm(); if (Date.now() - fresh < 120e3 || (root && !root.hidden)) return false; fresh = Date.now(); try { await load(true); return true; } catch { return false; } },
  room: (id) => { warm(); const g = S.groups.find((x) => x.id === id); return g && toggleRoom(lampsOf(g), g.name); }, sync: () => { if (root && !root.hidden && typeof RT === "object" && RT) { rules = RT.list || rules; if (tab === "auto") render(); } }, reload: () => root && !root.hidden && load() };
})();
