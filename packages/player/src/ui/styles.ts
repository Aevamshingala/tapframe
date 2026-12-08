// Shadow-DOM styles. Hooks: --tapframe-frame-color (in the frame SVG), --tapframe-accent,
// --tapframe-controls-bg, --tapframe-font; parts frame, controls, poster.
export const STYLES = `
:host{display:block;width:100%;max-width:380px;position:relative;
  font-family:var(--tapframe-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);
  --tf-accent:var(--tapframe-accent,#2563eb);--tf-fg:#18181b;--tf-btn:#fff;--tf-line:rgba(0,0,0,.15)}
:host([theme=dark]){--tf-fg:#f4f4f5;--tf-btn:#27272a;--tf-line:rgba(255,255,255,.2)}
@media (prefers-color-scheme:dark){:host(:not([theme=light])){--tf-fg:#f4f4f5;--tf-btn:#27272a;--tf-line:rgba(255,255,255,.2)}}
:host([hidden]){display:none}
*{box-sizing:border-box}
button{font:inherit}
.box{position:relative;overflow:hidden}
.scaler{position:absolute;left:0;top:0;transform-origin:top left}
.stage{position:relative}
.stage.shaking,.oscreen.shaking{animation:tf-shake 50ms linear 4}
@keyframes tf-shake{25%{transform:translateX(3px)}75%{transform:translateX(-3px)}}
.frame{position:absolute;left:0;top:0;line-height:0;transform-origin:top left}
.screen{position:absolute;overflow:hidden;background:#000;color:#000}
.status{position:absolute;left:0;right:0;top:0;display:flex;align-items:center;justify-content:space-between;
  padding:0 18px;font:600 13px/1 system-ui,sans-serif;background:#fff;z-index:1}
.ios .status{padding:12px 30px 0;font-size:15px}
.ios.compact .status{padding:0 16px}
.status .icons{display:flex;gap:4px;align-items:center}
.status svg{width:14px;height:14px;fill:currentColor;display:block}
.status .loc,.status .vib{display:none}
.status .loc.on,.status .vib.on{display:block}
.viewport{position:absolute;background:#fff}
.viewport iframe{border:0;width:100%;height:100%;display:block;background:#fff}
.bottom{position:absolute;left:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;background:#fff;z-index:1}
.pill{width:34%;max-width:134px;height:5px;border-radius:3px;background:currentColor;opacity:.55}
.android .pill{width:28%;height:4px}
.rotated .status{display:none}
.rotated .bottom{left:auto;top:0;right:0;bottom:0}
.rotated .pill{width:5px;height:30%}
.nav{display:none;width:100%;height:100%;justify-content:space-around;align-items:center}
.nav3 .pill{display:none}
.nav3 .nav{display:flex}
.rotated .nav{flex-direction:column}
.nb{width:44px;height:40px;border:0;padding:0;background:transparent;color:inherit;display:grid;place-items:center;cursor:pointer;opacity:.7}
.nb svg{width:18px;height:18px;fill:currentColor}
.nb[aria-disabled=true]{cursor:default}
.nb:focus-visible{outline:2px solid var(--tf-accent);outline-offset:-2px}
.layer{position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:2;color:#111}
.layer>*{pointer-events:auto}
.poster{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  background:linear-gradient(160deg,#334155,#0f172a);color:#fff;z-index:3;text-align:center;padding:24px}
.poster img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.poster img:not([src]){display:none}
.poster .name{position:relative;font-size:17px;font-weight:600}
.play,.card button,.sheet button,.dialog button{cursor:pointer}
.play{position:relative;width:72px;height:72px;border-radius:50%;border:0;background:var(--tf-accent);color:#fff;display:grid;place-items:center}
.play svg{width:30px;height:30px;fill:currentColor;margin-left:4px}
.play:focus-visible,.controls button:focus-visible{outline:3px solid var(--tf-accent);outline-offset:2px}
.poster.loading .play{display:none}
.ring{position:relative;width:72px;height:72px;display:none}
.poster.loading .ring{display:block}
.ring circle{fill:none;stroke-width:6}
.ring .track{stroke:rgba(255,255,255,.25)}
.ring .bar{stroke:#fff;stroke-linecap:round;transform:rotate(-90deg);transform-origin:center;transition:stroke-dashoffset .2s}
.ring.indeterminate{animation:tf-spin 1s linear infinite}
@keyframes tf-spin{to{transform:rotate(360deg)}}
.card{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  padding:28px;text-align:center;background:rgba(15,23,42,.94);color:#fff;font-size:16px;z-index:4}
.card[hidden],.poster[hidden]{display:none}
.card button{border:0;border-radius:20px;padding:10px 20px;background:var(--tf-accent);color:#fff;font-weight:600}
.controls{display:flex;gap:8px;justify-content:center;align-items:center;padding:10px 0;background:var(--tapframe-controls-bg,transparent);position:relative}
.controls[hidden]{display:none}
.controls button{width:38px;height:38px;border-radius:50%;border:1px solid var(--tf-line);background:var(--tf-btn);color:var(--tf-fg);display:grid;place-items:center;cursor:pointer}
.controls svg{width:18px;height:18px;fill:currentColor}
.menu{position:absolute;bottom:52px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;min-width:160px;
  background:var(--tf-btn);color:var(--tf-fg);border:1px solid var(--tf-line);border-radius:12px;padding:6px;z-index:5;box-shadow:0 8px 24px rgba(0,0,0,.2)}
.menu[hidden]{display:none}
.menu button{width:auto;height:auto;border:0;border-radius:8px;padding:8px 12px;text-align:left;background:transparent;color:inherit;display:block}
.menu button[aria-checked=true]{font-weight:700}
.banner{position:absolute;left:8px;right:8px;display:flex;gap:10px;align-items:flex-start;padding:12px 14px;border-radius:16px;
  background:#fff;box-shadow:0 6px 20px rgba(0,0,0,.25);transform:translateY(-160%);transition:transform .25s ease-out;cursor:pointer;font-size:14px}
.ios .banner{border-radius:22px;background:rgba(242,242,247,.97)}
.banner.in{transform:none}
.banner img{width:36px;height:36px;border-radius:8px;flex:none}
.banner b{display:block;margin-bottom:2px}
.toast{position:absolute;left:50%;transform:translateX(-50%);max-width:80%;padding:10px 16px;border-radius:20px;background:#323232;color:#fff;font-size:14px;text-align:center}
.scrim{position:absolute;inset:0;background:rgba(0,0,0,.4);display:flex;align-items:flex-end;justify-content:center}
.scrim.center{align-items:center}
.sheet{width:100%;background:#fff;border-radius:18px 18px 0 0;padding:18px 18px 22px;display:flex;flex-direction:column;gap:10px;font-size:15px}
.sheet .title{font-weight:600;font-size:17px}
.sheet .price{font-size:22px;font-weight:700}
.sheet button,.dialog button{border:0;border-radius:12px;padding:12px;font-weight:600;background:#eef2ff;color:#1e3a8a}
.sheet button.primary{background:var(--tf-accent);color:#fff;display:flex;justify-content:center;align-items:center;gap:8px;min-height:44px}
.sheet button.primary svg{width:22px;height:22px;fill:currentColor}
.spinner{width:20px;height:20px;border:3px solid rgba(255,255,255,.4);border-top-color:#fff;border-radius:50%;animation:tf-spin .8s linear infinite}
.dialog{width:78%;background:#fff;border-radius:22px;padding:22px;display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center;font-size:15px}
.dialog .bio{width:64px;height:64px;border-radius:50%;border:0;background:#eef2ff;color:var(--tf-accent);display:grid;place-items:center}
.dialog .bio svg{width:40px;height:40px;fill:currentColor}
.dialog .cancel{background:transparent;color:#555}
.flash{position:absolute;inset:0;background:#fff;opacity:1;transition:opacity 150ms}
.box[hidden],.mcard[hidden],.open[hidden]{display:none}
.controls.off{display:none}
.mcard{position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
  min-height:220px;padding:24px;border-radius:16px;background:linear-gradient(160deg,#334155,#0f172a);color:#fff;text-align:center}
.mcard img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.mcard img:not([src]){display:none}
.mcard .name{position:relative;font-size:17px;font-weight:600;line-height:1.3;min-height:1.3em}
.open{position:relative;min-height:44px;border:0;border-radius:22px;padding:12px 22px;background:var(--tf-accent);color:#fff;font-weight:600;cursor:pointer}
.overlay{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;
  background:#000;color:#000;overflow:hidden;overscroll-behavior:contain}
.overlay::backdrop{background:#000}
.oscreen{position:absolute;inset:0;overflow:hidden}
.oscreen .viewport{inset:0}
.overlay .close{position:absolute;z-index:5;top:max(8px,env(safe-area-inset-top));right:max(8px,env(safe-area-inset-right));
  width:44px;height:44px;border-radius:50%;border:0;padding:0;background:rgba(0,0,0,.55);color:#fff;display:grid;place-items:center;cursor:pointer}
.overlay .close svg{width:22px;height:22px;fill:currentColor}
.open:focus-visible,.overlay .close:focus-visible{outline:3px solid var(--tf-accent);outline-offset:2px}
@media (prefers-reduced-motion:reduce){.banner,.ring .bar{transition:none}.ring.indeterminate,.spinner{animation:none}}
`;
