/**
 * motion.js — Preferência de "movimento reduzido".
 * -----------------------------------------------
 * Respeita rigorosamente a preferência do sistema (prefers-reduced-motion)
 * e também aceita `?motion=reduce` na URL — útil para quem quer ver (ou
 * mandar) a versão calma da experiência sem mudar as configurações do OS.
 */
const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
const forced = new URLSearchParams(location.search).get('motion') === 'reduce';

/** true quando a experiência deve rodar em modo calmo (sem animações automáticas). */
export function prefersReduced() {
  return forced || mq.matches;
}

/** Notifica mudanças ao vivo da preferência do sistema. */
export function onMotionChange(cb) {
  mq.addEventListener('change', (e) => cb(forced || e.matches));
}
