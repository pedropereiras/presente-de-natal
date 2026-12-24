/**
 * tree.js — Modelo 3D da árvore de Natal em ASCII.
 * --------------------------------------------------
 * Cada ponto do modelo guarda:
 *   g   -> etapa de montagem (1..6): 1 tronco+folhas, 2 festão, 3 bolas,
 *          4 luzes, 5 presentes, 6 estrela (desenhada pela cena, em billboard)
 *   u   -> parâmetro de revelação 0..1 (a etapa avança de 0 a 1 e revela
 *          os pontos na ordem de u: folhas crescem de baixo para cima,
 *          o festão enrola, as bolas aparecem uma a uma...)
 *   ci  -> índice do caractere na tabela CHARS (evita criar strings no loop quente)
 *   col -> cor empacotada 0xRRGGBB
 *   kind-> 0 normal | 1 luz (cor varia com o modo de iluminação)
 *   ph  -> fase do cintilão (só para luzes)
 */

/** Tabela de caracteres ASCII usados na cena (só ASCII puro: largura garantida em qualquer fonte monoespaçada). */
export const CHARS = ['*', '+', '.', '#', '@', '8', 'o', '~', '=', '&', 'x', '^', '-', '"', "'", 'w', 'm', ';', ':', '_', '/', '|'];
export const CI = Object.fromEntries(CHARS.map((c, i) => [c, i]));

const TAU = Math.PI * 2;
const MODEL = {
  GROUND_Y: -1.30,   // nível do chão
  BOTTOM_Y: -0.98,   // base da copa
  TOP_Y: 1.02,       // ponta da copa
  STAR_Y: 1.48       // centro da estrela (pairada acima da ponta da copa)
};

/** PRNG determinístico: a árvore é a mesma em todo carregamento (e para todas as pessoas). */
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Converte HSL -> cor empacotada 0xRRGGBB. */
function hsl(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (Math.round(f(0) * 255) << 16) | (Math.round(f(8) * 255) << 8) | Math.round(f(4) * 255);
}

/**
 * Raio da copa para um dado t (0 = base, 1 = ponta).
 * Cone levemente côncavo + ondulação que cria as "camadas" de galhos.
 */
export function foliageRadius(t) {
  const cone = 0.90 * Math.pow(1 - t, 0.92) + 0.02;
  const tiers = 0.80 + 0.20 * Math.cos(t * Math.PI * 6.4);
  return cone * tiers;
}

export function buildTreeModel(seed = 20251225) {
  const rnd = mulberry32(seed);
  const points = [];
  const orbCenters = [];
  const add = (g, x, y, z, ci, col, u, kind = 0, ph = 0) => {
    points.push({ g, x, y, z, ci, col, u, kind, ph });
  };

  /* ---------------- Etapa 1: tronco + chão + folhas ---------------- */

  // Tronco (cilindro curto e grosso, aparece primeiro).
  for (let i = 0; i < 260; i++) {
    const a = rnd() * TAU;
    const y = MODEL.GROUND_Y + rnd() * 0.36;
    const r = 0.115 * (0.55 + 0.45 * Math.sqrt(rnd()));
    add(1, Math.cos(a) * r, y, Math.sin(a) * r,
      rnd() < 0.55 ? CI['#'] : CI['&'],
      hsl(24 + rnd() * 8, 42, 18 + rnd() * 12),
      0.10 * ((y - MODEL.GROUND_Y) / 0.36));
  }

  // Chão nevado ao redor da árvore (dá profundidade e "assenta" a cena).
  for (let i = 0; i < 300; i++) {
    const a = rnd() * TAU;
    const r = 0.92 + Math.pow(rnd(), 0.7) * 0.33;
    const bright = rnd();
    add(1, Math.cos(a) * r, MODEL.GROUND_Y, Math.sin(a) * r,
      bright < 0.55 ? CI['.'] : (rnd() < 0.6 ? CI["'"] : CI[':']),
      bright < 0.3 ? hsl(210, 45, 88) : hsl(212, 26, 58 + rnd() * 16),
      0.04 + 0.10 * ((r - 0.92) / 0.33));
  }

  // Copa: casca externa densa (é a superfície que o z-buffer vai mostrar).
  for (let i = 0; i < 4200; i++) {
    const t = Math.pow(rnd(), 0.85);
    const y = MODEL.BOTTOM_Y + t * (MODEL.TOP_Y - MODEL.BOTTOM_Y);
    const a = rnd() * TAU;
    const R = foliageRadius(t) * (0.62 + 0.38 * Math.sqrt(rnd()));
    const tip = rnd();
    const ci = tip < 0.68 ? CI['*'] : (tip < 0.9 ? CI['+'] : CI['.']);
    // Verde-pinho com variação; pontas mais claras e alguns retoques esverdeados.
    const col = rnd() < 0.12
      ? hsl(96 + rnd() * 24, 58, 44 + rnd() * 14)
      : hsl(128 + rnd() * 26, 46 + rnd() * 22, 30 + rnd() * 20);
    add(1, Math.cos(a) * R, y, Math.sin(a) * R, ci, col,
      0.12 + 0.88 * ((y - MODEL.BOTTOM_Y) / (MODEL.TOP_Y - MODEL.BOTTOM_Y)));
  }

  /* ---------------- Etapa 2: festão dourado ---------------- */
  const turns = 5.2, steps = 640;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const a = t * TAU * turns + 0.6;
    const R = foliageRadius(t) * 1.03;
    const y = MODEL.BOTTOM_Y + 0.02 + t * (MODEL.TOP_Y - MODEL.BOTTOM_Y - 0.04);
    add(2, Math.cos(a) * R, y, Math.sin(a) * R,
      rnd() < 0.72 ? CI['~'] : CI['+'],
      rnd() < 0.25 ? hsl(46, 96, 80) : hsl(40, 92, 58 + rnd() * 12),
      t);
  }

  /* ---------------- Etapa 3: bolas coloridas ---------------- */
  const orbColors = [hsl(356, 72, 52), hsl(42, 95, 62), hsl(212, 72, 60),
  hsl(268, 72, 70), hsl(340, 85, 72), hsl(145, 55, 55)];
  const ORB_R = 0.075;
  for (let k = 0; k < 18; k++) {
    const t = 0.07 + 0.85 * (k / 17) + (rnd() - 0.5) * 0.03;
    const a = k * 2.39996 + rnd() * 0.6;          // ângulo dourado: distribui bem em volta
    const R = foliageRadius(t);
    const cx = Math.cos(a) * R * 0.97;
    const cy = MODEL.BOTTOM_Y + t * (MODEL.TOP_Y - MODEL.BOTTOM_Y);
    const cz = Math.sin(a) * R * 0.97;
    const col = orbColors[k % orbColors.length];
    for (let i = 0; i < 22; i++) {
      let px, py, pz;
      do {
        px = rnd() * 2 - 1; py = rnd() * 2 - 1; pz = rnd() * 2 - 1;
      } while (px * px + py * py + pz * pz > 1);
      add(3, cx + px * ORB_R, cy + py * ORB_R, cz + pz * ORB_R,
        rnd() < 0.55 ? CI['@'] : CI['8'], col, k / 18);
    }
    orbCenters.push({ x: cx, y: cy, z: cz, col, flash: -1e9, sx: 0, sy: 0, visible: false });
  }

  /* ---------------- Etapa 4: luzes piscando ---------------- */
  for (let i = 0; i < 96; i++) {
    const t = 0.05 + 0.9 * rnd();
    const a = rnd() * TAU;
    const R = foliageRadius(t) * 1.0;
    add(4, Math.cos(a) * R, MODEL.BOTTOM_Y + t * (MODEL.TOP_Y - MODEL.BOTTOM_Y), Math.sin(a) * R,
      rnd() < 0.6 ? CI['o'] : CI['*'], 0, rnd(), 1, rnd() * TAU);
  }

  /* ---------------- Etapa 5: presentes na base ---------------- */
  const presents = [
    { x: -0.46, z: 0.16, w: 0.34, h: 0.24, d: 0.28, box: hsl(356, 62, 46), ribbon: hsl(42, 92, 62) },
    { x: 0.44, z: 0.12, w: 0.28, h: 0.32, d: 0.26, box: hsl(145, 48, 34), ribbon: hsl(4, 74, 56) },
    { x: 0.04, z: 0.48, w: 0.38, h: 0.20, d: 0.30, box: hsl(214, 62, 52), ribbon: hsl(42, 92, 62) },
    { x: -0.16, z: -0.42, w: 0.24, h: 0.26, d: 0.24, box: hsl(38, 46, 86), ribbon: hsl(356, 62, 46) },
    { x: 0.66, z: -0.22, w: 0.22, h: 0.18, d: 0.22, box: hsl(42, 88, 58), ribbon: hsl(145, 48, 34) }
  ];

  presents.forEach((b, bi) => {
    const y0 = MODEL.GROUND_Y, y1 = y0 + b.h;
    const n = 4;                       // 5x5 pontos por face
    const u = bi / presents.length;
    const halfW = b.w / 2, halfD = b.d / 2;

    // Faces laterais (±X e ±Z) e topo (+Y).
    const faces = [
      { ax: 'x', sign: -1, o: [-halfW, y0, -halfD], du: [0, 0, b.d], dv: [0, b.h, 0], n: [-1, 0, 0] },
      { ax: 'x', sign: 1, o: [halfW, y0, -halfD], du: [0, 0, b.d], dv: [0, b.h, 0], n: [1, 0, 0] },
      { ax: 'z', sign: -1, o: [-halfW, y0, -halfD], du: [b.w, 0, 0], dv: [0, b.h, 0], n: [0, 0, -1] },
      { ax: 'z', sign: 1, o: [-halfW, y0, halfD], du: [b.w, 0, 0], dv: [0, b.h, 0], n: [0, 0, 1] },
      { ax: 'y', sign: 1, o: [-halfW, y1, -halfD], du: [b.w, 0, 0], dv: [0, 0, b.d], n: [0, 1, 0] }
    ];

    for (const f of faces) {
      for (let i = 0; i <= n; i++) {
        for (let j = 0; j <= n; j++) {
          const s = i / n, t = j / n;
          let x = b.x + f.o[0] + f.du[0] * t + f.dv[0] * s;
          let y = f.o[1] + f.du[1] * t + f.dv[1] * s;
          let z = b.z + f.o[2] + f.du[2] * t + f.dv[2] * s;
          // Fitas cruzadas: ganham leve deslocamento para sempre vencer o z-buffer.
          const isRibbon = (Math.abs(x - b.x) < b.w * 0.13) || (Math.abs(z - b.z) < b.d * 0.13);
          if (isRibbon) { x += f.n[0] * 0.008; y += f.n[1] * 0.008; z += f.n[2] * 0.008; }
          add(5, x, y, z,
            isRibbon ? (rnd() < 0.6 ? CI['='] : CI['+']) : (rnd() < 0.75 ? CI['#'] : CI['8']),
            isRibbon ? b.ribbon : b.box, u);
        }
      }
    }

    // Laço no topo: duas voltas achatadas + nó central.
    for (let loop = 0; loop < 2; loop++) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        const lx = Math.cos(a) * 0.07 * (loop ? -1 : 1);
        const lz = Math.sin(a) * 0.045;
        add(5, b.x + lx, y1 + 0.035 + Math.abs(Math.sin(a)) * 0.03, b.z + lz,
          rnd() < 0.6 ? CI['+'] : CI['='], b.ribbon, Math.min(1, u + 0.06));
      }
    }
    for (let i = 0; i < 8; i++) {
      add(5, b.x + (rnd() - 0.5) * 0.05, y1 + 0.04 + rnd() * 0.03, b.z + (rnd() - 0.5) * 0.05,
        CI['@'], b.ribbon, Math.min(1, u + 0.08));
    }
  });

  return { points, orbCenters, MODEL };
}
