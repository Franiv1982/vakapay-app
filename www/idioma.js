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
  const DISPONIBLES = ['es', 'en'];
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

  // Traduce los elementos marcados con data-i18n (y data-i18n-placeholder,
  // -aria-label, -title, -alt) del idioma «desde» (el HTML viene en español) al
  // actual. Solo cambia los que siguen con el texto de «desde»: si la app ya pintó
  // otra cosa (un nombre, un importe…), no se toca. Así no se pisa nada.
  function traducirPagina(raiz, desde = 'es') {
    if (actual === desde) return;
    const r = raiz || document, es = (window.TEXTOS && TEXTOS[desde]) || {};
    const igual = (a, b) => String(a || '').replace(/\s+/g, ' ').trim() === String(b || '').replace(/\s+/g, ' ').trim();
    r.querySelectorAll('[data-i18n]').forEach(el => {
      const k = el.dataset.i18n;
      if (igual(el.textContent, es[k])) el.textContent = t(k);
    });
    for (const a of ['placeholder', 'aria-label', 'title', 'alt']) {
      const dato = 'i18n' + a.replace(/(^|-)(\w)/g, (m, g, c) => c.toUpperCase());
      r.querySelectorAll(`[data-i18n-${a}]`).forEach(el => {
        const k = el.dataset[dato];
        if (igual(el.getAttribute(a), es[k])) el.setAttribute(a, t(k));
        // accesible.js copia el placeholder o el title al aria-label: también se cambia
        if (a !== 'aria-label' && igual(el.getAttribute('aria-label'), es[k])) el.setAttribute('aria-label', t(k));
      });
    }
  }

  // Elegir idioma ('es', 'en' o null = automático). Devuelve true si cambió el
  // idioma que se ve: entonces se traduce lo que hay en pantalla y se avisa con el
  // evento «idioma-cambiado» para que la app vuelva a pintar lo que pinta el JS.
  function poner(v) {
    try { if (v) localStorage.setItem(CLAVE, v); else localStorage.removeItem(CLAVE); } catch (_) { /* sin almacenamiento */ }
    const antes = actual;
    actual = calcular();
    document.documentElement.lang = actual;
    if (antes === actual) return false;
    traducirPagina(document, antes);
    document.dispatchEvent(new CustomEvent('idioma-cambiado'));
    return true;
  }

  // Las llamadas al servidor de VakaPay llevan el idioma (cabecera X-Idioma): así la
  // actividad, el chat y los mensajes del servidor llegan en el idioma de la app.
  // En la web llevan también X-Sesion: cookie, para que al iniciar sesión el servidor
  // la guarde en una cookie HttpOnly y no en el navegador a la vista del JavaScript (#148).
  const esWeb = !(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  if (window.fetch && !window.fetch._conIdioma) {
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = function (recurso, opciones) {
      try {
        const url = typeof recurso === 'string' ? recurso : (recurso && recurso.url) || '';
        if (/\/api\/v1\//.test(url)) {
          const h = new Headers((opciones && opciones.headers) || (recurso && recurso.headers) || undefined);
          if (!h.has('X-Idioma')) h.set('X-Idioma', actual);
          if (esWeb) h.set('X-Sesion', 'cookie');
          opciones = { ...(opciones || {}), headers: h };
        }
      } catch (_) { /* si algo falla, la llamada sale igual que siempre */ }
      return fetchOriginal(recurso, opciones);
    };
    window.fetch._conIdioma = true;
  }

  window.t = t;
  window.idioma = {
    actual: () => actual, locale: () => (actual === 'en' ? 'en-GB' : 'es-ES'), elegido, delDispositivo, poner, traducirPagina,
    disponibles: DISPONIBLES.slice(), todos: IDIOMAS.slice(),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => traducirPagina());
  else traducirPagina();
})();
