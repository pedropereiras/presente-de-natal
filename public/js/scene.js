/**
 * scene.js — Cena ASCII: fundo estrelado, neve, árvore 3D com z-buffer,
 *            estrela em billboard, partículas, arrasto com inércia e
 *            detecção de toque (estrela e enfeites).
 *
 * A cena é desenhada inteiramente em um <canvas> usando caracteres
 * monoespaçados: o efeito "ASCII3D" nasce da projeção perspectiva +
 * z-buffer por célula da grade de caracteres.
 */
import { buildTreeModel, CHARS, CI } from './tree.js';
import { prefersReduced, onMotionChange } from './motion.js';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';
const EMPTY = -1e9;
const PITCH = 0.14;      // olhar levemente de cima (mostra o chão em elipse)
const CAM_DIST = 6;      // distância da câmera (unidades do modelo)
const MAX_FLAKES = 300;
const SNOW_ACTIVE = [70, 150, 300];   // níveis: leve, média, nevasca
const SNOW_SPEED = [0.6, 1, 1.9];
const LIGHT_MODE_NAMES = ['quente', 'colorido', 'pulsante'];
const STAR_R_CELLS = 5.0;   // raio da estrela, em unidades de altura de célula
const GROUND_R = 1.25;      // raio máximo do chão nevado (define a largura do enquadramento)

// Duração (ms) de cada etapa da montagem progressiva.
const STAGE_DUR = [3000, 1500, 1600, 1400, 1500, 1100];

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function createScene(canvas, hooks = {}) {
  const ctx = canvas.getContext('2d', { alpha: true });
  const model = buildTreeModel();
  const points = model.points;
  const orbs = model.orbCenters;

  let reduced = prefersReduced();
  onMotionChange((v) => { reduced = v; });

  // ---- dimensões e grade ----
  let W = 1, H = 1, DPR = 1;
  let fontSize = 14, charW = 8, charH = 14, cols = 40, rows = 40;
  let cellDepth = new Float32Array(1).fill(EMPTY);
  let cellChar = new Uint8Array(1);
  let cellColor = new Int32Array(1);
  let scale = 120, focal = 720, cx = 0, cy = 0;
  let limits = { top: 0, bottom: 0 };

  // ---- rotação ----
  let angle = -0.6, vel = 0;
  let dragging = false, lastX = 0, downX = 0, downY = 0, downT = 0, moved = 0;
  let lastInputAt = -1e9;

  // ---- montagem ----
  let stage = 0, stageProgress = 0, stageStart = 0, building = false;

  // ---- modos ----
  let lightMode = 0, snowLevel = 1;

  // ---- estrela / partículas ----
  let starScale = 0, starGlow = 0;
  const star = { x: 0, y: 0, r: 0 };
  const particles = [];

  // ---- pools ----
  const stars = [];
  const flakes = [];
  const styleCache = new Map();
  const lightSpots = [];   // posições das luzes acesas (para o brilho)
  let backdrop = null;     // gradiente de fundo (cacheado)

  let raf = 0, lastNow = 0, running = false;

  /* ======================= LAYOUT ======================= */

  function layout() {
    const rect = canvas.getBoundingClientRect();
    W = Math.max(1, rect.width);
    H = Math.max(1, rect.height);
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    // Tamanho da fonte: garante detalhe suficiente sem passar do orçamento de pixels.
    fontSize = clamp(Math.min(H / 54, W / 34), 9, 22);
    ctx.font = fontSize + 'px ' + MONO;
    charW = ctx.measureText('M').width || fontSize * 0.6;
    charH = fontSize;
    cols = Math.max(24, Math.ceil(W / charW));
    rows = Math.max(24, Math.ceil(H / charH));
    cellDepth = new Float32Array(cols * rows).fill(EMPTY);
    cellChar = new Uint8Array(cols * rows);
    cellColor = new Int32Array(cols * rows);

    // Escala em px por unidade do modelo: ajuste numérico que projeta os
    // extremos (topo da estrela e chão mais próximo, que ganha com a
    // perspectiva) e encolhe até caberem exatamente na faixa disponível.
    const top = limits.top || H * 0.18;
    const bottom = limits.bottom || H * 0.80;
    const bandH = Math.max(140, bottom - top);
    const bandCenter = (top + bottom) / 2;
    const starRpx = STAR_R_CELLS * charH;

    let s = Math.max(30, (bandH - starRpx) / 3.0);
    for (let i = 0; i < 6; i++) {
      const span = projY(model.MODEL.STAR_Y + starRpx / s, 0, s, bandCenter)
        - projY(model.MODEL.GROUND_Y, GROUND_R, s, bandCenter);
      if (span <= 1) break;
      s *= bandH / span;
    }
    scale = clamp(s, 30, 500);
    scale = Math.min(scale, (0.84 * W) / (GROUND_R * 2));   // não cortar na largura
    focal = scale * CAM_DIST;
    cx = W / 2;

    // Centraliza o conjunto projetado (estrela + chão) na faixa.
    const topY = projY(model.MODEL.STAR_Y + starRpx / scale, 0, scale, bandCenter);
    const botY = projY(model.MODEL.GROUND_Y, GROUND_R, scale, bandCenter);
    cy = 2 * bandCenter - (topY + botY) / 2;

    makeStars();
    makeFlakes();

    // Gradiente de fundo (cacheado: só muda no resize)
    backdrop = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(W, H) * 0.55);
    backdrop.addColorStop(0, 'rgba(64, 120, 160, 0.20)');
    backdrop.addColorStop(0.5, 'rgba(30, 66, 120, 0.10)');
    backdrop.addColorStop(1, 'rgba(10, 19, 48, 0)');
  }

  function makeStars() {
    stars.length = 0;
    const n = clamp(Math.round((W * H) / 9000), 40, 130);
    for (let i = 0; i < n; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H * 0.9,
        ch: Math.random() < 0.7 ? "'" : (Math.random() < 0.5 ? '.' : '+'),
        a: 0.15 + Math.random() * 0.5,
        ph: Math.random() * Math.PI * 2,
        sp: 0.4 + Math.random() * 1.2
      });
    }
  }

  function makeFlakes() {
    flakes.length = 0;
    for (let i = 0; i < MAX_FLAKES; i++) {
      const front = Math.random() < 0.35;
      flakes.push({
        x: Math.random() * W,
        y: Math.random() * H,
        v: (16 + Math.random() * 26) * (front ? 1.7 : 1),
        sway: Math.random() * Math.PI * 2,
        amp: 4 + Math.random() * 14,
        front,
        a: (front ? 0.45 : 0.25) + Math.random() * 0.45,
        ch: Math.random() < 0.62 ? '.' : (Math.random() < 0.6 ? "'" : '*')
      });
    }
  }

  /* ======================= PROJEÇÃO ======================= */

  let ca = 1, sa = 0, cp = 1, sp = 0;

  function updateTrig() {
    ca = Math.cos(angle); sa = Math.sin(angle);
    cp = Math.cos(PITCH); sp = Math.sin(PITCH);
  }

  /** Projeta um ponto do modelo -> {x, y, z} em pixels CSS. */
  function project(x, y, z) {
    const x1 = x * ca + z * sa;
    const z1 = -x * sa + z * ca;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const den = CAM_DIST - z2;
    if (den < 0.4) return null;
    const k = focal / den;
    return { x: cx + x1 * k, y: cy - y2 * k, z: z2, k };
  }

  /**
   * Apenas a coordenada Y projetada, usada para o enquadramento da árvore.
   * `z1` é a coordenada Z já rotacionada no yaw — passe o pior caso (maior |z1|).
   */
  function projY(y, z1, s, cyUse) {
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    const k = (s * CAM_DIST) / (CAM_DIST - z2);
    return cyUse - y2 * k;
  }

  /* ======================= CORES ======================= */

  function styleOf(packed) {
    let s = styleCache.get(packed);
    if (!s) {
      s = '#' + ((packed >>> 16) & 255).toString(16).padStart(2, '0')
        + ((packed >>> 8) & 255).toString(16).padStart(2, '0')
        + (packed & 255).toString(16).padStart(2, '0');
      styleCache.set(packed, s);
    }
    return s;
  }

  function shade(packed, f) {
    const r = clamp(Math.round(((packed >>> 16) & 255) * f), 0, 255);
    const g = clamp(Math.round(((packed >>> 8) & 255) * f), 0, 255);
    const b = clamp(Math.round((packed & 255) * f), 0, 255);
    return (r << 16) | (g << 8) | b;
  }

  function hsl2rgb(h, s, l) {
    h = ((h % 360) + 360) % 360; s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
  }

  /* ======================= MONTAGEM ======================= */

  function isRevealed(p) {
    if (stage === 0) return false;
    if (p.g < stage) return true;
    if (p.g > stage) return false;
    return p.u <= stageProgress;
  }

  function startBuild() {
    if (building || stage > 0) return;
    if (reduced) {                    // movimento reduzido: revela tudo de uma vez
      stage = 6; stageProgress = 1; starScale = 1;
      hooks.onBuildComplete && hooks.onBuildComplete();
      return;
    }
    building = true;
    stage = 1;
    stageProgress = 0;
    stageStart = performance.now();
  }

  function updateBuild(now) {
    if (!building) return;
    const dur = STAGE_DUR[stage - 1];
    const t = clamp((now - stageStart) / dur, 0, 1);
    stageProgress = easeOutCubic(t);
    if (stage === 6) starScale = stageProgress;
    if (t >= 1) {
      if (stage >= 6) {
        building = false;
        stageProgress = 1;
        starScale = 1;
        hooks.onBuildComplete && hooks.onBuildComplete();
      } else {
        stage++;
        stageProgress = 0;
        stageStart = now;
      }
    }
  }

  /* ======================= DESENHO ======================= */

  function drawBackdrop(now) {
    const t = now * 0.001;
    // brilho quente sutil atrás da árvore
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, W, H);

    // estrelas de fundo (algumas cintilam; com movimento reduzido, estáticas)
    ctx.font = (fontSize * 0.9) + 'px ' + MONO;
    ctx.textBaseline = 'top';
    for (const s of stars) {
      const tw = reduced ? 1 : 0.65 + 0.35 * Math.sin(t * s.sp + s.ph);
      ctx.globalAlpha = clamp(s.a * tw, 0, 1);
      ctx.fillStyle = '#cfe0ff';
      ctx.fillText(s.ch, s.x, s.y);
    }
    ctx.globalAlpha = 1;
  }

  function drawTree(now) {
    cellDepth.fill(EMPTY);
    lightSpots.length = 0;
    const t = now * 0.001;

    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!isRevealed(p)) continue;

      const x1 = p.x * ca + p.z * sa;
      const z1 = -p.x * sa + p.z * ca;
      const y2 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      const den = CAM_DIST - z2;
      if (den < 0.4) continue;
      const k = focal / den;
      const px = cx + x1 * k;
      const py = cy - y2 * k;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;

      const col = (px / charW) | 0;
      const row = (py / charH) | 0;
      if (col >= cols || row >= rows) continue;
      const idx = row * cols + col;
      if (z2 <= cellDepth[idx]) continue;

      // sombreamento por profundidade: pontos longe ficam mais escuros
      const depthF = clamp((z2 + 1.4) / 2.8, 0, 1);
      let packed;
      if (p.kind === 1) {
        // Luz: cor depende do modo de iluminação escolhido.
        const hue0 = p.ph * 57.3;   // a fase do cintilão vira um matiz fixo por lâmpada
        let hue, light;
        if (lightMode === 0) hue = 40 + Math.sin(p.ph) * 8;          // quente (dourado)
        else if (lightMode === 1) hue = hue0;                          // colorido
        else hue = (t * 70 + hue0) % 360;                              // pulsante (matiz gira)
        light = lightMode === 2
          ? 0.55 + 0.45 * Math.sin(t * 5)
          : 0.6 + 0.4 * Math.sin(t * 3 + p.ph);
        packed = hsl2rgb(hue, lightMode === 0 ? 85 : 95, clamp(52 + light * 34, 0, 92));
      } else {
        packed = shade(p.col, 0.78 + 0.5 * depthF);
      }

      cellDepth[idx] = z2;
      cellChar[idx] = p.ci;
      cellColor[idx] = packed;
    }

    // Grade -> texto
    ctx.font = fontSize + 'px ' + MONO;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    let lastStyle = -1;
    for (let r = 0; r < rows; r++) {
      const base = r * cols;
      const py = r * charH;
      for (let c = 0; c < cols; c++) {
        const i = base + c;
        if (cellDepth[i] === EMPTY) continue;
        const packed = cellColor[i];
        if (packed !== lastStyle) { ctx.fillStyle = styleOf(packed); lastStyle = packed; }
        ctx.fillText(CHARS[cellChar[i]], c * charW, py);
      }
    }

    // Brilho suave das luzes: 2 arcos concêntricos por lâmpada acesa.
    ctx.globalCompositeOperation = 'lighter';
    for (const p of points) {
      if (p.kind !== 1 || !isRevealed(p)) continue;
      const x1 = p.x * ca + p.z * sa;
      const z1 = -p.x * sa + p.z * ca;
      const y2 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      const den = CAM_DIST - z2;
      if (den < 0.4 || z2 <= -0.05) continue;   // só as lâmpadas da frente brilham por cima
      const k = focal / den;
      const sx = cx + x1 * k, sy = cy - y2 * k;
      if (sx < -30 || sy < -30 || sx > W + 30 || sy > H + 30) continue;
      const hue = lightMode === 0 ? 42
        : (lightMode === 1 ? p.ph * 57.3 : (t * 70 + p.ph * 57.3) % 360);
      const rgb = hsl2rgb(hue, 90, 70);
      const a = Math.max(0, lightMode === 2
        ? 0.05 + 0.05 * Math.sin(t * 5)
        : 0.04 + 0.035 * Math.sin(t * 3 + p.ph));
      const rr = fontSize * 1.35;
      ctx.fillStyle = `rgba(${(rgb >> 16) & 255},${(rgb >> 8) & 255},${rgb & 255},${a.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, rr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.3;
      ctx.beginPath(); ctx.arc(sx, sy, rr * 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Estrela em billboard: sempre de frente para a câmera, rasterizada na grade ASCII. */
  function drawStar(now) {
    const tip = project(0, model.MODEL.STAR_Y, 0);
    if (!tip) { star.r = 0; return; }
    const t = now * 0.001;
    const pulse = reduced ? 1 : 1 + 0.05 * Math.sin(t * 2.4);
    const R = STAR_R_CELLS * charH * starScale * pulse;
    star.x = tip.x; star.y = tip.y; star.r = R;
    if (R <= 0.5) return;

    // halo (brilho extra quando a estrela é tocada)
    if (starGlow > 0.01 || !reduced) {
      const a = starGlow > 0 ? starGlow * 0.55 : 0.18 + 0.07 * Math.sin(t * 2.4);
      const g = ctx.createRadialGradient(tip.x, tip.y, 2, tip.x, tip.y, R * (2.4 + starGlow * 2));
      g.addColorStop(0, `rgba(255, 240, 190, ${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(255, 220, 130, 0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(tip.x, tip.y, R * (2.4 + starGlow * 2), 0, Math.PI * 2); ctx.fill();
    }

    // polígono de 5 pontas (10 vértices)
    const poly = [];
    for (let i = 0; i < 10; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? R * 0.5 : R;
      poly.push([tip.x + Math.cos(ang) * rr, tip.y + Math.sin(ang) * rr]);
    }
    const inside = (x, y) => {
      let hit = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
      return hit;
    };

    const c0 = clamp(Math.floor((tip.x - R) / charW), 0, cols - 1);
    const c1 = clamp(Math.ceil((tip.x + R) / charW), 0, cols - 1);
    const r0 = clamp(Math.floor((tip.y - R) / charH), 0, rows - 1);
    const r1 = clamp(Math.ceil((tip.y + R) / charH), 0, rows - 1);

    // Rasteriza o polígono na grade de caracteres: o contorno fica POR DENTRO
    // da forma (célula de borda desenha '+'), então os entalhes da estrela
    // continuam nítidos — uma dilatação externa transformaria tudo num bloco.
    const w = c1 - c0 + 1, h = r1 - r0 + 1;
    if (w <= 0 || h <= 0 || w * h > 900) return;
    const mask = new Uint8Array(w * h);
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        const x = (c0 + c) * charW + charW / 2;
        const y = (r0 + r) * charH + charH / 2;
        mask[r * w + c] = inside(x, y) ? 1 : 0;
      }
    }
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        if (!mask[r * w + c]) continue;
        const edge = r === 0 || c === 0 || r === h - 1 || c === w - 1
          || !mask[(r - 1) * w + c] || !mask[(r + 1) * w + c]
          || !mask[r * w + c - 1] || !mask[r * w + c + 1];
        const x = (c0 + c) * charW + charW / 2;
        const y = (r0 + r) * charH + charH / 2;
        const d = Math.hypot(x - tip.x, y - tip.y) / R;
        // contorno em dourado: separa a estrela da copa branca de neve
        ctx.fillStyle = edge ? '#f6c667' : (d < 0.5 ? '#fffaf0' : '#ffe6a8');
        ctx.fillText(edge ? '+' : '*', (c0 + c) * charW, (r0 + r) * charH);
      }
    }
  }

  function drawSnow(now, dt, front) {
    const active = SNOW_ACTIVE[snowLevel];
    const speedMul = SNOW_SPEED[snowLevel];
    const t = now * 0.001;
    ctx.font = (fontSize * 0.95) + 'px ' + MONO;
    ctx.textBaseline = 'top';

    for (let i = 0; i < active; i++) {
      const f = flakes[i];
      if (f.front !== front) continue;
      if (!reduced) {
        f.y += (f.v * speedMul * dt) / 1000;
        f.x += Math.sin(t * 0.7 + f.sway) * (f.amp * dt) / 1000 * (snowLevel === 2 ? 3 : 1);
        if (f.y > H + 8) { f.y = -10; f.x = Math.random() * W; }
        if (f.x > W + 8) f.x = -6;
        if (f.x < -8) f.x = W + 6;
      }
      ctx.globalAlpha = f.a;
      ctx.fillStyle = '#eaf4ff';
      ctx.fillText(f.ch, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      if (!reduced) {
        p.x += (p.vx * dt) / 1000;
        p.y += (p.vy * dt) / 1000;
        p.vy += 42 * dt / 1000;
      }
    }
  }

  function drawParticles() {
    ctx.font = fontSize + 'px ' + MONO;
    ctx.textBaseline = 'top';
    for (const p of particles) {
      const k = p.life / p.max;
      ctx.globalAlpha = clamp(k, 0, 1);
      ctx.fillStyle = styleOf(p.col);
      ctx.fillText(CHARS[p.ci], p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  function burst(x, y, n, palette) {
    if (reduced) n = Math.min(n, 8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 150;
      particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        life: 700 + Math.random() * 700,
        max: 1400,
        ci: [CI['*'], CI['+'], CI['.'], CI['o']][(Math.random() * 4) | 0],
        col: palette[(Math.random() * palette.length) | 0]
      });
    }
  }

  /* ======================= LOOP ======================= */

  function frame(now) {
    if (!running) return;
    const dt = Math.min(50, now - (lastNow || now));
    lastNow = now;

    updateTrig();
    refreshOrbScreens();   // mantém a hit-area das bolas sincronizada com a rotação

    // rotação: inércia + giro lento ocioso (desligado com movimento reduzido)
    if (!dragging) {
      if (Math.abs(vel) > 0.00005) {
        angle += vel * dt;
        vel *= Math.pow(0.94, dt / 16.67);
      } else if (!reduced && now - lastInputAt > 2600) {
        angle += 0.00007 * dt;   // giro suave e discreto
      }
    }
    if (starGlow > 0) starGlow = Math.max(0, starGlow - dt / 900);
    for (const o of orbs) if (o.flash > -1e8 && now - o.flash > 900) o.flash = -1e9;

    updateBuild(now);
    updateParticles(dt);

    ctx.clearRect(0, 0, W, H);
    drawBackdrop(now);
    drawSnow(now, dt, false);   // neve atrás da árvore
    drawTree(now);
    if (stage >= 6 || starScale > 0) drawStar(now);
    drawSnow(now, dt, true);    // neve na frente (profundidade)
    drawParticles();

    raf = requestAnimationFrame(frame);
  }

  function start() { if (!running) { running = true; lastNow = 0; raf = requestAnimationFrame(frame); } }
  function stop() { running = false; cancelAnimationFrame(raf); }

  /* ======================= INTERAÇÃO ======================= */

  function hitTest(x, y) {
    // 1) estrela
    if (star.r > 1 && Math.hypot(x - star.x, y - star.y) < Math.max(star.r * 1.5, 46)) {
      starGlow = 1;
      burst(star.x, star.y, 46, [0xfff0c0, 0xf6c667, 0xffffff, 0xffe08a]);
      hooks.onStarTap && hooks.onStarTap();
      return;
    }
    // 2) enfeites (bolas)
    let best = -1, bestD = 30 * 30;
    for (let i = 0; i < orbs.length; i++) {
      const o = orbs[i];
      if (!o.visible) continue;
      const d = (o.sx - x) ** 2 + (o.sy - y) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best >= 0) {
      const o = orbs[best];
      o.flash = performance.now();
      burst(o.sx, o.sy, 16, [o.col, 0xffffff, 0xfff0c0]);
      hooks.onOrnamentTap && hooks.onOrnamentTap(best);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = downX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
    moved = 0;
    vel = 0;
    lastInputAt = performance.now();
    // pode falhar em ponteiros sintéticos/não ativos — nunca derruba a cena
    try { canvas.setPointerCapture(e.pointerId); } catch { /* ignora */ }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    moved += Math.abs(dx) + Math.abs(e.movementY || 0);
    const dA = dx * 0.0075;
    angle += dA;
    vel = clamp(dA * 0.06, -0.02, 0.02);   // radianos por ms (inércia)
    if (moved > 10) hooks.onFirstRotate && hooks.onFirstRotate();
  });

  function endDrag(e) {
    if (!dragging) return;
    dragging = false;
    lastInputAt = performance.now();
    const dt = performance.now() - downT;
    if (moved < 10 && dt < 450) {
      const rect = canvas.getBoundingClientRect();
      hitTest(e.clientX - rect.left, e.clientY - rect.top);
    }
  }
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', () => { dragging = false; });

  // Atualiza as posições das bolas na tela (para o hit-test) — feito via hook de frame.
  const origFrame = frame;
  // (as posições são calculadas sob demanda no hit-test)
  function refreshOrbScreens() {
    updateTrig();
    for (const o of orbs) {
      const p = project(o.x, o.y, o.z);
      o.sx = p ? p.x : -999;
      o.sy = p ? p.y : -999;
      o.visible = !!p && stage >= 3;
    }
  }
  canvas.addEventListener('pointerdown', refreshOrbScreens);
  void origFrame;

  /* ======================= API ======================= */

  updateTrig();
  layout();

  return {
    start, stop, layout,
    setLayoutLimits(l) { limits = l; layout(); },
    startBuild,
    isBuilding: () => building,
    getStage: () => stage,
    cycleLightMode() { lightMode = (lightMode + 1) % 3; burst(cx, cy, 10, [0xffe08a, 0xffffff]); return LIGHT_MODE_NAMES[lightMode]; },
    cycleSnowLevel() { snowLevel = (snowLevel + 1) % 3; return ['neve leve', 'neve média', 'nevasca'][snowLevel]; },
    setSnowLevel(v) { snowLevel = clamp(v | 0, 0, 2); },
    getLightMode: () => LIGHT_MODE_NAMES[lightMode],
    getSnowLevel: () => snowLevel,
    relayout: layout,
    // diagnóstico (usado nos testes): estado da estrela e da montagem
    getStar: () => ({ x: star.x, y: star.y, r: star.r, scale: starScale, stage, charH, charW, cols, rows, scaleModel: scale, cy }),
    tapOrnament: (i) => { const o = orbs[i]; if (o) { o.flash = performance.now(); burst(o.sx, o.sy, 16, [o.col, 0xffffff]); } }
  };
}
