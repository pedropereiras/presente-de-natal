/**
 * audio.js — Melodia natalina gerada em tempo real com a Web Audio API.
 * ---------------------------------------------------------------------
 * Sem nenhum arquivo de áudio externo: uma melodia de "Jingle Bells"
 * é sintetizada com osciladores, envelope e um agendador com lookahead.
 * Começa MUTADA por padrão (política de autoplay dos navegadores exige
 * um gesto do usuário para liberar o som).
 */

const NOTE_RE = /^([A-G])(#|b)?(\d)$/;
const SEMIS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Nome da nota (ex.: 'C5') -> frequência em Hz. */
function freq(name) {
  const m = NOTE_RE.exec(name);
  if (!m) return 440;
  const n = SEMIS[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * Math.pow(2, (n - 9) / 12 + (Number(m[3]) - 4));
}

// [nota, batidas] — trecho clássico de Jingle Bells (1 batida = 1 quarto).
const MELODY = [
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['E5', 1], ['E5', 2],
  ['E5', 1], ['G5', 1], ['C5', 1.5], ['D5', 0.5], ['E5', 4],
  ['F5', 1], ['F5', 1], ['F5', 1], ['F5', 1],
  ['E5', 1], ['E5', 1], ['E5', 1], ['E5', 1],
  ['D5', 1], ['D5', 1], ['E5', 1], ['D5', 1], ['G5', 4],
  [null, 1] // respiro antes de repetir
];

export function createAudio() {
  const BPM = 132;
  const BEAT = 60 / BPM;
  const LOOKAHEAD = 0.12;   // segundos agendados por vez
  const TICK = 25;          // ms entre verificações

  let ac = null, master = null, drone = null;
  let enabled = false, timer = null, step = 0, nextTime = 0;

  function ensureContext() {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = 0;
    master.connect(ac.destination);

    // Drone grave bem suave, dá corpo sem competir com a melodia.
    drone = [65.41, 98.0].map((f, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.value = i === 0 ? 0.05 : 0.03;
      o.connect(g).connect(master);
      o.start();
      return { o, g };
    });
  }

  /** Toca uma nota com envelope suave (timbre de sino/carrilhão). */
  function note(time, f, dur, peak = 0.5) {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(peak, time + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(0.18, dur));
    g.connect(master);

    const o1 = ac.createOscillator();
    o1.type = 'triangle';
    o1.frequency.setValueAtTime(f, time);
    o1.connect(g);

    // brilho: uma oitava acima, mais fraca
    const o2 = ac.createOscillator();
    const g2 = ac.createGain();
    g2.gain.value = 0.28;
    o2.type = 'sine';
    o2.frequency.setValueAtTime(f * 2, time);
    o2.connect(g2).connect(g);

    o1.start(time); o2.start(time);
    o1.stop(time + dur + 0.4); o2.stop(time + dur + 0.4);
  }

  function schedule() {
    if (!ac) return;
    while (nextTime < ac.currentTime + LOOKAHEAD) {
      const [name, beats] = MELODY[step % MELODY.length];
      const dur = beats * BEAT;
      if (name) note(nextTime, freq(name), dur * 0.95, 0.34);
      nextTime += dur;
      step++;
    }
  }

  function start() {
    ensureContext();
    if (!ac) return false;
    if (ac.state === 'suspended') ac.resume();
    enabled = true;
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setTargetAtTime(0.18, ac.currentTime, 0.35);
    nextTime = ac.currentTime + 0.1;
    step = 0;
    schedule();
    timer = setInterval(schedule, TICK);
    return true;
  }

  function stop() {
    enabled = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (ac && master) master.gain.setTargetAtTime(0, ac.currentTime, 0.15);
  }

  /** Ping curto usado nas microinterações (estrela, enfeites). Só toca se o som estiver ligado. */
  function chime(base = 1046.5, gain = 0.22) {
    if (!enabled || !ac) return;
    const t = ac.currentTime;
    [1, 1.5, 2].forEach((mult, i) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = 'sine';
      o.frequency.value = base * mult;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain / (i + 1.6), t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 1.2);
    });
  }

  return {
    toggle() { return enabled ? (stop(), false) : start(); },
    isEnabled: () => enabled,
    chime
  };
}
