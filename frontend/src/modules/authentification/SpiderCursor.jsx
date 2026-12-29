import { useEffect, useRef } from "react";

/* Araignée qui suit la souris (ou le doigt) : canvas plein écran, sans effet sur les clics.
   Visible sur fond clair comme sur fond foncé (pattes avec liseré clair).
   Si on clique sur son dos, elle grandit, devient rouge et parle.
   Réglages : SCALE = taille du corps, LEG = longueur des pattes, ANGRY_SIZE = taille quand elle se fâche. */

const SCALE = 1; // taille du corps (1 = comme au début)
const LEG = 1.15; // longueur des pattes (1 = normal, 1.3 = très longues)
const ANGRY_SIZE = 1.7; // facteur de grossissement quand on touche son dos
const ANGRY_TIME = 2800; // durée (ms) pendant laquelle elle reste fâchée après le dernier contact
const LEG_COUNT = 8;
const LINES = ["Ne touche pas mon dos !", "Et vous là, vous avez déjà", "fait votre choix ?"];

const lerp = (a, b, t) => a + (b - a) * t;
const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const mix = (c1, c2, t) => `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
const AMBER_RGB = [245, 158, 11];
const RED_RGB = [255, 42, 42];

/* Dimensions en fonction de la taille courante (k = 1 normal, ANGRY_SIZE fâchée) */
const geometry = (k) => {
  const s = SCALE * k;
  const L1 = 26 * LEG * s;
  const L2 = 34 * LEG * s;
  const REACH = L1 + L2;
  return { s, L1, L2, REACH, MAX_FOOT: REACH * 0.95, FOLLOW: 34 * s };
};

const roundRectPath = (ctx, x, y, w, h, r) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

export default function SpiderCursor() {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
    if (window.matchMedia?.("(pointer: coarse)").matches) return undefined;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    let w = 0;
    let h = 0;
    let raf = 0;
    let lastActivity = performance.now();
    let suppressed = false;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const mouse = { x: w * 0.5, y: h * 0.5 };
    const body = { x: mouse.x, y: mouse.y, heading: 0, speed: 0 };
    const mood = { k: 1, rage: 0, angryUntil: 0 };
    let pointerOverInput = false;

    const updateSuppression = () => {
      const focusedInput = document.activeElement instanceof Element
        && document.activeElement.closest(".lg-field");
      suppressed = Boolean(pointerOverInput || focusedInput);
      canvas.style.visibility = suppressed ? "hidden" : "visible";
      if (suppressed) { cancelAnimationFrame(raf); raf = 0; }
      return suppressed;
    };

    // Chaque patte : côté (-1 gauche / +1 droite), angle de repos par rapport au corps, pied courant
    const legs = Array.from({ length: LEG_COUNT }, (_, i) => {
      const side = i < LEG_COUNT / 2 ? -1 : 1;
      const idx = i % (LEG_COUNT / 2);
      return {
        side,
        rest: side * Math.PI * (0.27 + idx * 0.17),
        group: (idx + (side > 0 ? 1 : 0)) % 2, // marche alternée
        x: body.x,
        y: body.y,
        from: null,
        to: null,
        t: 1,
      };
    });

    const restPoint = (leg, lead, g) => ({
      x: body.x + Math.cos(body.heading + leg.rest) * g.REACH * 0.78 + Math.cos(body.heading) * lead,
      y: body.y + Math.sin(body.heading + leg.rest) * g.REACH * 0.78 + Math.sin(body.heading) * lead,
    });
    const g0 = geometry(1);
    legs.forEach((leg) => {
      const p = restPoint(leg, 0, g0);
      leg.x = p.x;
      leg.y = p.y;
    });

    const schedule = () => {
      if (!raf && !document.hidden && !suppressed) raf = requestAnimationFrame(frame);
    };
    const onMove = (e) => {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      pointerOverInput = e.target instanceof Element && Boolean(e.target.closest(".lg-field"));
      lastActivity = performance.now();
      if (!updateSuppression()) schedule();
    };
    const onFocusChange = () => {
      lastActivity = performance.now();
      if (!updateSuppression()) schedule();
    };
    const onClick = (e) => {
      if (updateSuppression()) return;
      const dx = e.clientX - body.x;
      const dy = e.clientY - body.y;
      const cos = Math.cos(body.heading);
      const sin = Math.sin(body.heading);
      const scale = geometry(mood.k).s;
      const lx = (dx * cos + dy * sin) / scale;
      const ly = (-dx * sin + dy * cos) / scale;
      const ex = (lx + 12) / 19;
      const ey = ly / 15;
      if (ex * ex + ey * ey <= 1) {
        lastActivity = performance.now();
        mood.angryUntil = lastActivity + ANGRY_TIME;
        schedule();
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    const onResize = () => { resize(); lastActivity = performance.now(); schedule(); };
    window.addEventListener("resize", onResize);
    const onVisibility = () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0; }
      else { lastActivity = performance.now(); schedule(); }
    };
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("focusin", onFocusChange);
    document.addEventListener("focusout", onFocusChange);

    const drawLeg = (leg, g) => {
      const hipAngle = body.heading + leg.rest * 0.55;
      const hx = body.x + Math.cos(hipAngle) * 9 * g.s;
      const hy = body.y + Math.sin(hipAngle) * 9 * g.s;
      const dx = leg.x - hx;
      const dy = leg.y - hy;
      const d = Math.min(Math.max(Math.hypot(dx, dy), 10 * g.s), g.REACH - 0.5);
      const base = Math.atan2(dy, dx);
      const a = Math.acos((g.L1 * g.L1 + d * d - g.L2 * g.L2) / (2 * g.L1 * d));
      const kx = hx + Math.cos(base + leg.side * a) * g.L1;
      const ky = hy + Math.sin(base + leg.side * a) * g.L1;

      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(kx, ky);
      ctx.lineTo(leg.x, leg.y);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 5 * g.s;
      ctx.stroke();
      ctx.strokeStyle = "#0B2B2A";
      ctx.lineWidth = 2.4 * g.s;
      ctx.stroke();
    };

    const drawBody = (g, time) => {
      // petit tremblement quand elle est fâchée
      const shake = mood.rage * 1.6;
      const jx = Math.sin(time / 28) * shake;
      const jy = Math.cos(time / 33) * shake;
      const eye = mix(AMBER_RGB, RED_RGB, mood.rage);

      ctx.save();
      ctx.translate(body.x + jx, body.y + jy);
      ctx.rotate(body.heading);
      ctx.scale(g.s, g.s);
      ctx.fillStyle = "#0B2B2A";
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = 2;
      // abdomen
      ctx.beginPath();
      ctx.ellipse(-12, 0, 15, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // tache sur l'abdomen
      ctx.fillStyle = eye;
      ctx.beginPath();
      ctx.ellipse(-14, 0, 5, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // tête
      ctx.fillStyle = "#0B2B2A";
      ctx.beginPath();
      ctx.arc(7, 0, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // yeux (ils rougissent et brillent quand elle est fâchée)
      if (mood.rage > 0.1) {
        ctx.shadowColor = "#FF2A2A";
        ctx.shadowBlur = 10 * mood.rage;
      }
      ctx.fillStyle = eye;
      ctx.beginPath();
      ctx.arc(11, -3, 1.9, 0, Math.PI * 2);
      ctx.arc(11, 3, 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    };

    /* Bulle de dialogue au-dessus de l'araignée */
    const drawBubble = (g) => {
      if (mood.rage < 0.05) return;
      ctx.save();
      ctx.globalAlpha = Math.min(1, mood.rage * 1.2);
      ctx.font = "700 14px 'DM Sans', 'Segoe UI', system-ui, sans-serif";
      ctx.textBaseline = "middle";
      const padX = 14;
      const padY = 11;
      const lineH = 20;
      const textW = Math.max(...LINES.map((l) => ctx.measureText(l).width));
      const boxW = textW + padX * 2;
      const boxH = LINES.length * lineH + padY * 2;
      const gap = 24 * g.s + 14;

      let by = body.y - gap - boxH;
      let below = false;
      if (by < 8) {
        by = body.y + gap;
        below = true;
      }
      const bx = Math.min(Math.max(body.x - boxW / 2, 8), w - boxW - 8);
      const tailX = Math.min(Math.max(body.x, bx + 20), bx + boxW - 20);

      ctx.shadowColor = "rgba(0,0,0,.28)";
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
      ctx.fillStyle = "#FFFFFF";
      roundRectPath(ctx, bx, by, boxW, boxH, 14);
      ctx.fill();
      // pointe de la bulle vers l'araignée
      ctx.beginPath();
      if (below) {
        ctx.moveTo(tailX - 9, by + 1);
        ctx.lineTo(tailX, by - 11);
        ctx.lineTo(tailX + 9, by + 1);
      } else {
        ctx.moveTo(tailX - 9, by + boxH - 1);
        ctx.lineTo(tailX, by + boxH + 11);
        ctx.lineTo(tailX + 9, by + boxH - 1);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;

      ctx.lineWidth = 2;
      ctx.strokeStyle = "#F59E0B";
      roundRectPath(ctx, bx, by, boxW, boxH, 14);
      ctx.stroke();

      LINES.forEach((line, i) => {
        ctx.fillStyle = i === 0 ? "#B42318" : "#08403B";
        ctx.fillText(line, bx + padX, by + padY + lineH * i + lineH / 2);
      });
      ctx.restore();
    };

    const frame = (time = 0) => {
      raf = 0;
      if (document.hidden || suppressed) return;
      // Humeur : un clic sur son dos la fait grandir et se fâcher un moment
      let g = geometry(mood.k);
      const angry = time < mood.angryUntil;
      mood.k = lerp(mood.k, angry ? ANGRY_SIZE : 1, 0.12);
      mood.rage = lerp(mood.rage, angry ? 1 : 0, 0.15);
      g = geometry(mood.k);

      // Déplacement du corps vers la souris, en gardant une petite distance
      const dx = mouse.x - body.x;
      const dy = mouse.y - body.y;
      const dist = Math.hypot(dx, dy);
      const targetSpeed = dist > g.FOLLOW ? Math.min((dist - g.FOLLOW) * 0.09, 7) : 0;
      body.speed = lerp(body.speed, targetSpeed, 0.15);
      if (dist > g.FOLLOW) {
        body.heading += angleDiff(body.heading, Math.atan2(dy, dx)) * 0.12;
      }
      body.x += Math.cos(body.heading) * body.speed;
      body.y += Math.sin(body.heading) * body.speed;

      // Pattes : un pied avance quand il est trop loin de sa position de repos
      const lead = Math.min(body.speed * 4, 22 * g.s);
      const stepping = [false, false];
      legs.forEach((leg) => {
        if (leg.t < 1) stepping[leg.group] = true;
      });
      legs.forEach((leg) => {
        if (leg.t < 1) {
          leg.t = Math.min(leg.t + 0.28, 1);
          const e = leg.t * leg.t * (3 - 2 * leg.t);
          leg.x = lerp(leg.from.x, leg.to.x, e);
          leg.y = lerp(leg.from.y, leg.to.y, e);
        } else {
          const target = restPoint(leg, lead, g);
          const gap = Math.hypot(target.x - leg.x, target.y - leg.y);
          const far = gap > g.REACH * 0.33;
          const tooFar = gap > g.REACH * 0.6; // urgence : on ignore l'alternance
          if (far && (tooFar || !stepping[1 - leg.group])) {
            leg.from = { x: leg.x, y: leg.y };
            leg.to = target;
            leg.t = 0;
            stepping[leg.group] = true;
          }
        }

        // Sécurité : les pattes sont longues, mais jamais étirées en longues lignes
        const fx = leg.x - body.x;
        const fy = leg.y - body.y;
        const fd = Math.hypot(fx, fy);
        if (fd > g.MAX_FOOT) {
          leg.x = body.x + (fx / fd) * g.MAX_FOOT;
          leg.y = body.y + (fy / fd) * g.MAX_FOOT;
        }
      });

      ctx.clearRect(0, 0, w, h);
      legs.forEach((leg) => drawLeg(leg, g));
      drawBody(g, time);
      drawBubble(g);
      if (time - lastActivity < 5000 || body.speed > .1 || legs.some(leg => leg.t < 1) || time < mood.angryUntil || mood.rage > .01) schedule();
    };
    if (!updateSuppression()) schedule();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", onClick);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("focusin", onFocusChange);
      document.removeEventListener("focusout", onFocusChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, zIndex: 60, pointerEvents: "none" }}
    />
  );
}