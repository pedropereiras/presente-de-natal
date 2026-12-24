/**
 * main.js — Fluxo da experiência e toda a UI.
 * ---------------------------------------------
 * 1) carrega a configuração (data/gifts.json via /api/config)
 * 2) tela de boas-vindas com nome (prefill vindo do link personalizado)
 * 3) cena principal: montagem progressiva da árvore, controles, frases
 * 4) cartão digital com a mensagem de gratidão
 */
import { createScene } from './scene.js';
import { createAudio } from './audio.js';
import { prefersReduced } from './motion.js';

/* ---------------- configuração ---------------- */

// Reserva caso o servidor de API não responda (ex.: abrindo o index direto).
const FALLBACK = {
  default: {
    name: '',
    message: 'Que este Natal te traga paz, abraços e tempo de sobra com quem você ama.',
    signature: 'Com carinho, quem te mandou este link'
  },
  phrases: ['Você é uma das melhores coisas deste ano.', 'Gratidão por existir.'],
  people: {}
};

let config = FALLBACK;

async function loadConfig() {
  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (res.ok) config = await res.json();
  } catch (err) {
    console.warn('usando configuração padrão:', err);
  }
}

/** Normaliza nomes: 'Júlianna' == 'julianna' (sem acento, caixa baixa, sem espaço). */
const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().trim().replace(/\s+/g, ' ');

function findPerson(name) {
  const key = norm(name);
  for (const [slug, p] of Object.entries(config.people || {})) {
    if (norm(slug) === key || norm(p.name) === key) return p;
  }
  return null;
}

/** Último segmento da URL: /julianna -> 'julianna'. */
function currentSlug() {
  const seg = decodeURIComponent(location.pathname).replace(/^\/+|\/+$/g, '').split('/')[0];
  return seg && !seg.includes('.') ? norm(seg) : '';
}

/* ---------------- elementos ---------------- */

const $ = (id) => document.getElementById(id);
const welcome = $('welcome'), stage = $('stage');
const welcomeForm = $('welcomeForm'), nameInput = $('nameInput'), welcomeHint = $('welcomeHint');
const titleBand = $('titleBand'), dock = $('dock');
const buildBtn = $('buildBtn'), giftBtn = $('giftBtn'), toolbar = $('toolbar'), hint = $('hint');
const typeTitle = $('typeTitle'), typeSub = $('typeSub'), personTag = $('personTag');
const toast = $('toast');
const cardOverlay = $('cardOverlay'), cardName = $('cardName'), cardMessage = $('cardMessage'),
  cardSignature = $('cardSignature'), cardClose = $('cardClose');

// Espelho da preferência do sistema (atualiza ao vivo) — usado em vários pontos.
const reduced = { get matches() { return prefersReduced(); } };

/* ---------------- cena + áudio ---------------- */

const audio = createAudio();

const scene = createScene($('scene'), {
  onBuildComplete: onBuildComplete,
  onOrnamentTap: (i) => {
    audio.chime(880 + (i % 5) * 90, 0.16);
    showToast(pickPhrase());
  },
  onStarTap: () => {
    audio.chime(1318.5, 0.26);
    showToast('✨ que os seus desejos acendam neste Natal');
  },
  onFirstRotate: () => hint.classList.add('is-hidden')
});

function measureLimits() {
  const t = titleBand.getBoundingClientRect();
  const d = dock.getBoundingClientRect();
  return { top: t.bottom + 6, bottom: d.top - 10 };
}
function relayout() {
  scene.setLayoutLimits(measureLimits());
  // o toast flutua logo acima da barra inferior, onde quer que ela esteja
  const dockTop = dock.getBoundingClientRect().top;
  toast.style.bottom = Math.max(140, window.innerHeight - dockTop + 14) + 'px';
}

scene.start();
relayout();
// ponte de diagnóstico (ferramentas de teste / console)
window.__natal = { scene };

window.addEventListener('resize', relayout);
window.addEventListener('orientationchange', () => setTimeout(relayout, 250));

/* ---------------- utilidades de texto ---------------- */

function typeText(el, text, speed = 65) {
  return new Promise((resolve) => {
    if (reduced.matches) { el.textContent = text; resolve(); return; }
    const caret = document.createElement('span');
    caret.className = 'caret';
    caret.textContent = '|';
    el.textContent = '';
    let i = 0;
    const id = setInterval(() => {
      i++;
      el.textContent = text.slice(0, i);
      el.appendChild(caret);
      if (i >= text.length) { clearInterval(id); setTimeout(() => { el.textContent = text; resolve(); }, 420); }
    }, speed);
  });
}

let toastTimer = 0;
function showToast(msg) {
  if (!msg) return;
  toast.textContent = msg;
  toast.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-on'), 3600);
}

let lastPhrase = -1;
function pickPhrase() {
  const list = config.phrases?.length ? config.phrases : FALLBACK.phrases;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && i === lastPhrase) i = (i + 1) % list.length;
  lastPhrase = i;
  return list[i];
}

/* ---------------- tela 1: boas-vindas ---------------- */

let activePerson = null;

function bootstrapWelcome() {
  const slug = currentSlug();
  const person = slug ? (config.people || {})[slug] : null;
  if (person) {
    nameInput.value = person.name;              // nome pronto, mas a mensagem continua em segredo
    welcomeHint.hidden = false;
    welcomeHint.textContent = '🎁 um presente chegou até você — confirme seu nome';
    nameInput.focus({ preventScroll: true });
    nameInput.select();
  } else {
    nameInput.focus({ preventScroll: true });
  }
}

welcomeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const typed = nameInput.value.trim();
  if (!typed) {
    welcomeHint.hidden = false;
    welcomeHint.textContent = 'Escreva seu nome para eu personalizar tudo 🙂';
    nameInput.focus();
    return;
  }

  // Ordem de prioridade: nome digitado que exista no JSON -> pessoa do link -> padrão.
  const slugPerson = (config.people || {})[currentSlug()];
  activePerson = findPerson(typed) || (slugPerson && norm(slugPerson.name) === norm(typed) ? slugPerson : null);

  const displayName = activePerson ? activePerson.name : typed;
  const message = activePerson ? activePerson.message : config.default.message;
  const signature = activePerson ? activePerson.signature : config.default.signature;

  personTag.textContent = displayName;

  // Transição para a cena principal
  welcome.classList.add('is-hidden');
  stage.classList.remove('is-hidden');
  setTimeout(() => {
    welcome.setAttribute('aria-hidden', 'true');
    relayout();
    buildBtn.focus({ preventScroll: true });
  }, reduced.matches ? 0 : 420);

  // Guarda para o cartão
  activePerson = { name: displayName, message, signature };
});

/* ---------------- tela 2: montagem ---------------- */

buildBtn.addEventListener('click', () => {
  buildBtn.disabled = true;
  buildBtn.classList.add('is-gone');     // libera espaço para a árvore crescer
  relayout();
  scene.startBuild();
  // com movimento reduzido a cena responde na hora; sem etapa animada
  if (scene.getStage() === 0) setTimeout(relayout, 30);
});

async function onBuildComplete() {
  const name = (activePerson?.name || nameInput.value.trim() || 'você').toUpperCase();
  await typeText(typeTitle, `FELIZ NATAL, ${name}`);
  typeSub.textContent = 'que a magia te encontre ✨';
  giftBtn.classList.remove('is-gone');
  relayout();
  giftBtn.focus({ preventScroll: true });
}

/* ---------------- controles da barra ---------------- */

const toolBtns = [...toolbar.querySelectorAll('.tool')];

toolbar.addEventListener('click', (e) => {
  const btn = e.target.closest('.tool');
  if (!btn) return;
  const tool = btn.dataset.tool;

  if (tool === 'lights') {
    const mode = scene.cycleLightMode();
    btn.setAttribute('aria-pressed', String(mode !== 'quente'));
    showToast(`💡 luzes em modo ${mode}`);
    audio.chime(1174.7, 0.14);
  }

  if (tool === 'snow') {
    const level = scene.cycleSnowLevel();
    btn.setAttribute('aria-pressed', String(scene.getSnowLevel() !== 1));
    showToast(`❄️ ${level}`);
  }

  if (tool === 'music') {
    const on = audio.toggle();
    btn.setAttribute('aria-pressed', String(on));
    showToast(on ? '🎵 jingle bells tocando (bem baixinho)' : '🔇 som desligado');
    if (on) audio.chime(1046.5, 0.2);
  }

  if (tool === 'care') {
    btn.setAttribute('aria-pressed', 'true');
    setTimeout(() => btn.setAttribute('aria-pressed', 'false'), 700);
    showToast(pickPhrase());
    audio.chime(987.8, 0.15);
  }
});

/* ---------------- tela 3: cartão ---------------- */

let lastFocused = null;

function openCard() {
  cardName.textContent = activePerson?.name || 'você';
  cardMessage.textContent = activePerson?.message || config.default.message;
  cardSignature.textContent = activePerson?.signature || config.default.signature;
  lastFocused = document.activeElement;
  cardOverlay.classList.remove('is-hidden');
  setTimeout(() => cardClose.focus({ preventScroll: true }), 60);
  audio.chime(1318.5, 0.24);
}

function closeCard() {
  cardOverlay.classList.add('is-hidden');
  if (lastFocused) lastFocused.focus({ preventScroll: true });
}

giftBtn.addEventListener('click', openCard);
cardClose.addEventListener('click', closeCard);
cardOverlay.addEventListener('click', (e) => { if (e.target === cardOverlay) closeCard(); });
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !cardOverlay.classList.contains('is-hidden')) closeCard();
});

/* ---------------- inicialização ---------------- */

loadConfig().then(bootstrapWelcome);
