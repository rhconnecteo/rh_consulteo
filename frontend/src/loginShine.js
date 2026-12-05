export const SHINE_CSS = `
  .lg-root {
    grid-template-columns: minmax(0, 1fr) clamp(380px, 34vw, 560px);
  }
  .lg-left > * { flex-shrink: 0; }
  .lg-intro { grid-template-columns: minmax(0, 1fr); }
  .lg-intro-copy {
    display: grid;
    grid-template-columns: minmax(0, 1.05fr) minmax(0, .95fr);
    align-items: center;
    gap: clamp(14px, 2vw, 24px);
  }
  .lg-headline { font-size: clamp(28px, 2.7vw, 40px); }
  .lg-lead { font-size: clamp(14px, 1.15vw, 16px); line-height: 1.45; }
  .lg-announcements {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: stretch;
    gap: 16px;
  }

  .rh-card {
    position: relative;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto auto;
    gap: 12px;
    min-width: 0;
    min-height: 190px;
    padding: clamp(16px, 1.8vw, 22px);
    overflow: hidden;
    border-radius: 20px;
    color: #fff;
    background: linear-gradient(145deg, #055C5A 0%, #0A7D74 60%, #0FA89B 100%);
    box-shadow: 0 10px 24px rgba(5, 92, 90, .2);
  }
  .rh-sparkle-field { position: absolute; z-index: 0; inset: 0; overflow: hidden; pointer-events: none; }
  .rh-sparkle-field i { position: absolute; color: #FFE27A; font-size: 13px; font-style: normal; opacity: 0; text-shadow: 0 0 9px rgba(255,226,122,.9); animation: rh-scatter 3.2s ease-in-out infinite; }
  .rh-sparkle-field i::before { content: "✦"; }
  .rh-sparkle-field i:nth-child(1) { top: 12%; left: 9%; animation-delay: -.3s; }
  .rh-sparkle-field i:nth-child(2) { top: 25%; left: 31%; animation-delay: -1.7s; }
  .rh-sparkle-field i:nth-child(3) { top: 16%; left: 56%; animation-delay: -.9s; }
  .rh-sparkle-field i:nth-child(4) { top: 31%; left: 83%; animation-delay: -2.4s; }
  .rh-sparkle-field i:nth-child(5) { top: 49%; left: 18%; animation-delay: -2s; }
  .rh-sparkle-field i:nth-child(6) { top: 57%; left: 43%; animation-delay: -.5s; }
  .rh-sparkle-field i:nth-child(7) { top: 45%; left: 69%; animation-delay: -1.2s; }
  .rh-sparkle-field i:nth-child(8) { top: 67%; left: 92%; animation-delay: -2.8s; }
  .rh-sparkle-field i:nth-child(9) { top: 78%; left: 12%; animation-delay: -1.4s; }
  .rh-sparkle-field i:nth-child(10) { top: 84%; left: 36%; animation-delay: -2.2s; }
  .rh-sparkle-field i:nth-child(11) { top: 73%; left: 61%; animation-delay: -.7s; }
  .rh-sparkle-field i:nth-child(12) { top: 88%; left: 78%; animation-delay: -1.9s; }
  .rh-head, .rh-text, .rh-cta, .rh-error { position: relative; z-index: 1; }
  .rh-card::before {
    position: absolute;
    top: 0;
    right: 0;
    left: 0;
    height: 5px;
    background: linear-gradient(90deg, #F59E0B, #FBC95A, #F59E0B);
    content: "";
  }
  .rh-card.is-live { outline: 2px solid transparent; outline-offset: 2px; animation: rh-glow 2s ease-in-out infinite; }
  .rh-card.is-urgent {
    border: 2px solid #F79009;
    background: linear-gradient(145deg, #7A271A 0%, #B42318 60%, #D92D20 100%);
  }
  .rh-card.is-urgent::before { background: linear-gradient(90deg, #F79009, #FEE4E2, #F79009); }
  .rh-card.is-urgent.is-live { animation: rh-urgent-glow 2s ease-in-out infinite; }
  .rh-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
  .rh-icon { display: grid; place-items: center; width: 36px; height: 36px; flex: 0 0 36px; border-radius: 11px; background: rgba(255,255,255,.16); color: #FBC95A; }
  .rh-icon svg { width: 21px; height: 21px; }
  .rh-label { color: #fff; font-size: 11px; font-weight: 800; letter-spacing: .13em; }
  .rh-live { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; padding: 5px 11px; border: 1px solid #F87171; border-radius: 999px; background: linear-gradient(135deg, #FFF1F0, #FFDADA); color: #991B1B; box-shadow: 0 3px 12px rgba(185, 28, 28, .2); font-size: 11px; font-weight: 900; white-space: nowrap; }
  .rh-live > svg:first-child, .rh-priority > svg:first-child { width: 26px; height: 26px; flex: 0 0 26px; color: #E31B23; transform-origin: top center; animation: rh-bell .72s ease-in-out infinite; }
  .rh-live .rh-sparkle, .rh-priority .rh-sparkle { width: 13px; height: 13px; flex: 0 0 13px; color: #FBC95A; animation: rh-sparkle 1.6s ease-in-out infinite; }
  .rh-priority { display: inline-flex; align-items: center; gap: 5px; margin-left: auto; padding: 6px 9px; border-radius: 999px; background: #FEE4E2; color: #7A271A; font-size: 10px; font-weight: 900; letter-spacing: .04em; white-space: nowrap; }
  .rh-priority svg { width: 14px; height: 14px; flex: 0 0 14px; }
  .rh-text { max-height: 11.5em; margin: 0; overflow-y: auto; color: #fff; font-size: clamp(15px, 1.3vw, 18px); font-weight: 500; line-height: 1.55; overflow-wrap: anywhere; white-space: pre-wrap; }
  .rh-card.is-urgent .rh-text { font-weight: 650; }
  .rh-cta { display: inline-flex; align-items: center; justify-content: center; gap: 9px; justify-self: start; min-height: 44px; padding: 0 18px; border: 1px solid #FBC95A; border-radius: 12px; background: #FBC95A; color: #08403B !important; font-size: 13px; font-weight: 800; text-decoration: none !important; transition: transform .18s ease, box-shadow .18s ease, filter .18s ease; }
  .rh-cta:hover { transform: translateY(-2px); filter: brightness(1.04); box-shadow: 0 8px 18px rgba(0,0,0,.18); }
  .rh-error { color: #fff; font-size: 12px; overflow-wrap: anywhere; }
  @keyframes rh-glow {
    0%, 100% { outline-color: rgba(220, 38, 38, .12); box-shadow: 0 10px 24px rgba(5, 92, 90, .2), 0 0 0 0 rgba(220, 38, 38, 0); }
    50% { outline-color: rgba(220, 38, 38, .9); box-shadow: 0 12px 30px rgba(5, 92, 90, .28), 0 0 0 6px rgba(220, 38, 38, .2), 0 0 28px rgba(220, 38, 38, .3); }
  }
  @keyframes rh-urgent-glow {
    0%, 100% { outline-color: rgba(220, 38, 38, .2); box-shadow: 0 0 0 2px rgba(247, 144, 9, .18), 0 10px 24px rgba(122, 39, 26, .24); }
    50% { outline-color: rgba(220, 38, 38, .95); box-shadow: 0 0 0 6px rgba(220, 38, 38, .28), 0 12px 30px rgba(122, 39, 26, .32), 0 0 30px rgba(220, 38, 38, .35); }
  }
  @keyframes rh-dot { 50% { opacity: .45; transform: scale(.78); } }
  @keyframes rh-bell { 0%, 100% { opacity: 1; transform: rotate(0) scale(1); filter: drop-shadow(0 0 1px rgba(227,27,35,.4)); } 15%, 45%, 75% { opacity: .6; transform: rotate(18deg) scale(1.16); filter: drop-shadow(0 0 6px rgba(227,27,35,.9)); } 30%, 60% { opacity: 1; transform: rotate(-18deg) scale(1.08); filter: drop-shadow(0 0 4px rgba(227,27,35,.8)); } 90% { opacity: .8; transform: rotate(0) scale(1.12); } }
  @keyframes rh-sparkle { 0%, 100% { opacity: .55; transform: scale(.75) rotate(0); } 50% { opacity: 1; transform: scale(1.15) rotate(18deg); } }
  @keyframes rh-scatter { 0%, 100% { opacity: 0; transform: translate3d(-5px, 8px, 0) scale(.45) rotate(0); } 30%, 65% { opacity: .9; } 50% { opacity: 1; transform: translate3d(7px, -8px, 0) scale(1.15) rotate(35deg); } }

  .cb-card {
    display: grid;
    grid-template-columns: clamp(76px, 7vw, 104px) minmax(0, 1fr);
    align-items: center;
    gap: 12px clamp(12px, 1.6vw, 20px);
    min-width: 0;
    padding: 12px;
    border: 1.5px solid #E7B94F;
    border-left: 7px solid #F59E0B;
    border-radius: 20px;
    background: linear-gradient(145deg, #FFF3D1, #FFFBF0 65%, #F4FBF8);
    box-shadow: 0 10px 24px rgba(138, 75, 8, .12);
  }
  .cb-photo { height: clamp(100px, 10vw, 132px); overflow: hidden; border-radius: 14px; }
  .cb-photo img { display: block; width: 100%; height: 100%; object-fit: cover; object-position: center; }
  .cb-copy { display: grid; justify-items: start; gap: 7px; min-width: 0; color: #08403B; }
  .cb-copy .ss-banner-text { color: #08403B; font-family: var(--lg-display); font-size: clamp(16px, 1.55vw, 21px); line-height: 1.2; }
  .cb-tag { margin: 0; color: #526963; font-size: 12px; line-height: 1.4; }
  .cb-cta { position: relative; display: inline-flex; grid-column: 1 / -1; align-items: center; justify-content: center; gap: 9px; justify-self: stretch; width: 100%; min-height: 48px; padding: 0 20px; overflow: hidden; border: 1px solid #0B4F4A; border-radius: 13px; background: linear-gradient(110deg, #08403B, #0B756B); color: #fff !important; font-size: 13px; font-weight: 800; text-align: center; text-decoration: none !important; box-shadow: 0 7px 16px rgba(8, 64, 59, .2); transition: transform .18s ease, box-shadow .18s ease, filter .18s ease; }
  .cb-cta::after { position: absolute; inset: 0 auto 0 0; width: 28%; background: linear-gradient(90deg, transparent, rgba(255,255,255,.32), transparent); content: ""; pointer-events: none; animation: cb-shine 3.4s ease-in-out infinite; }
  .cb-cta:hover { transform: translateY(-2px); filter: brightness(1.08); box-shadow: 0 10px 20px rgba(8, 64, 59, .25); }
  .cb-empty { grid-column: 1 / -1; justify-self: stretch; max-width: none; color: #6C6450; font-size: 12px; line-height: 1.4; overflow-wrap: anywhere; }
  @keyframes cb-shine { 0%, 55% { transform: translateX(-140%); } 85%, 100% { transform: translateX(450%); } }

  .lg-card { overflow: hidden; animation: lg-pop .7s .25s cubic-bezier(.2,.8,.2,1) both, lg-aura 5s 1s ease-in-out infinite; }
  .lg-card::before { position: absolute; top: 0; right: 0; left: 0; height: 6px; background: linear-gradient(90deg, #0ABAB5, #FBC95A, #F59E0B, #0ABAB5); background-size: 200% 100%; content: ""; animation: lg-bar 5s linear infinite; }
  .lg-title { background: linear-gradient(90deg, #055C5A, #078A86); background-clip: text; color: transparent; -webkit-background-clip: text; }
  .lg-btn { background: linear-gradient(90deg, #0B4F4A, #0FA89B, #0B4F4A); background-size: 200% 100%; transition: transform .15s, box-shadow .2s, background-position .35s ease; }
  .lg-btn:hover:not(:disabled) { background-position: 100% 0; }
  @keyframes lg-aura {
    0%, 100% { box-shadow: 0 24px 60px rgba(4,40,36,.42); }
    50% { box-shadow: 0 28px 70px rgba(4,40,36,.5), 0 0 46px 6px rgba(251,201,90,.28); }
  }
  @keyframes lg-bar { to { background-position: 200% 50%; } }

  @media (max-width: 1180px) {
    .lg-intro { grid-template-columns: minmax(0, 1fr); }
  }
  @media (min-width: 901px) and (max-height: 760px) {
    .lg-left { gap: 12px; padding-block: 18px; }
    .lg-lead { display: none; }
    .lg-intro-copy { grid-template-columns: minmax(0, 1fr); }
    .lg-right { overflow-y: auto; padding: 18px 24px; }
    .lg-card { padding: 22px 26px; }
    .lg-form { gap: 14px; }
    .lg-field { height: 46px; }
    .lg-btn { height: 48px; }
    .lg-chip-float { display: none; }
  }
  @media (max-width: 900px) {
    body { overflow: auto; }
    .lg-root { height: auto; min-height: 100vh; min-height: 100dvh; overflow: visible; grid-template-columns: minmax(0, 1fr); }
    .lg-left { overflow: visible; }
    .lg-intro { grid-template-columns: minmax(0, 1fr); }
    .lg-right { min-height: auto; overflow: visible; padding: 32px 16px 40px; }
    .lg-card { max-width: 480px; margin-inline: auto; }
  }
  @media (min-width: 901px) and (max-width: 1180px) {
    .lg-announcements { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 640px) {
    .lg-intro-copy { grid-template-columns: minmax(0, 1fr); gap: 10px; }
    .lg-headline { font-size: clamp(26px, 8vw, 34px); }
    .lg-announcements { grid-template-columns: minmax(0, 1fr); }
    .cb-card { grid-template-columns: 78px minmax(0, 1fr); }
    .cb-photo { height: 108px; }
    .rh-cta { justify-self: stretch; }
    .lg-modal-backdrop { align-items: end; padding: 10px; }
    .lg-modal { max-height: 92dvh; border-radius: 20px 20px 14px 14px; }
  }
  @media (min-width: 641px) and (max-width: 720px) {
    .lg-announcements { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 380px) {
    .cb-card { grid-template-columns: minmax(0, 1fr); }
    .cb-photo { height: 140px; }
    .lg-card { padding: 20px 14px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .rh-card, .rh-card *, .cb-cta::after, .lg-card, .lg-card::before {
      animation: none !important;
    }
  }
`;
