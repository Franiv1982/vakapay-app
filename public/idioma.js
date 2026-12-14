// public/idioma.js — Idioma de la app (#72)
// ================================================================
// · Idiomas: español neutro (es) e inglés (en).
// · Cuál se usa: el que la persona eligió en Cuenta → Idioma (guardado en su
//   cuenta y en el dispositivo); si no eligió ninguno, el del móvil o del
//   navegador: español si está en español, inglés en cualquier otro caso.
// · Textos: idiomas/es.js e idiomas/en.js. En el HTML, data-i18n="clave"
//   (texto), data-i18n-placeholder, data-i18n-aria-label y data-i18n-title.
//   En el JavaScript, t('clave') o t('clave', { variable }).
// Fase 1: la base. El inglés se activa en la fase 2, cuando estén traducidos
// todos los textos (hasta entonces aparece como «Muy pronto»).
// ================================================================
(function () {
  const IDIOMAS = ['es', 'en'];
  const DISPONIBLES = ['es'];   // fase 2: ['es', 'en']
  const CLAVE = 'vp_idioma';

  function delDispositivo() {
    const l = (navigator.languages && navigator.languages[0]) || navigator.language || 'es';
    return /^es\b/i.test(l) ? 'es' : 'en';
  }
  // Lo que eligió la persona: 'es', 'en' o null (automático)
  function elegido() {
    try { const v = localStorage.getItem(CLAVE); return IDIOMAS.includes(v) ? v : null; } catch (_) { return null; }
  }
  function calcular() {
    const i = elegido() || delDispositivo();
    return DISPONIBLES.includes(i) ? i : 'es';
  }
  let actual = calcular();
  document.documentElement.lang = actual;

  function t(clave, vars) {
    const T = window.TEXTOS || {};
    let s = (T[actual] && T[actual][clave]) ?? (T.es && T.es[clave]) ?? clave;
    if (vars) s = String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
    return s;
  }

  function traducirPagina(raiz) {
    const r = raiz || document;
    r.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
    r.querySelectorAll('[data-i18n-placeholder]').forEach(el => el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder)));
    r.querySelectorAll('[data-i18n-aria-label]').forEach(el => el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel)));
    r.querySelectorAll('[data-i18n-title]').forEach(el => el.setAttribute('title', t(el.dataset.i18nTitle)));
  }

  // Elegir idioma ('es', 'en' o null = automático). Devuelve true si cambió el
  // idioma que se ve (entonces hay que volver a pintar: lo más simple, recargar).
  function poner(v) {
    try { if (v) localStorage.setItem(CLAVE, v); else localStorage.removeItem(CLAVE); } catch (_) { /* sin almacenamiento */ }
    const antes = actual;
    actual = calcular();
    document.documentElement.lang = actual;
    traducirPagina();
    return antes !== actual;
  }

  window.t = t;
  window.idioma = {
    actual: () => actual, elegido, delDispositivo, poner, traducirPagina,
    disponibles: DISPONIBLES.slice(), todos: IDIOMAS.slice(),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => traducirPagina());
  else traducirPagina();
})();
