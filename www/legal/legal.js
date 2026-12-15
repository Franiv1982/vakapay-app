// public/legal/legal.js — Comportamiento común de las páginas legales
// · Tema claro/oscuro, el mismo que eligió la persona en la app.
// · Idioma: el mismo que la app (el elegido en Cuenta o, si no, el del móvil).
//   Cada página tiene las dos versiones (<div class="legal-idioma" lang="…">) y
//   se muestra la que toca. Hasta que haya más idiomas: español o inglés.
// · Rellena los datos del responsable desde legal/datos.js (elementos con data-legal="…").
// · «Volver»: a la pantalla anterior; si se abrió directamente, al inicio.
(function () {
  var pref = 'auto';
  try { pref = localStorage.getItem('vp_tema') || 'auto'; } catch (_) {}
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  var claro = pref === 'claro' || (pref === 'auto' && mq && mq.matches);
  document.documentElement.setAttribute('data-theme', claro ? 'light' : 'dark');

  var idioma = null;
  try { idioma = localStorage.getItem('vp_idioma'); } catch (_) {}
  if (idioma !== 'es' && idioma !== 'en') {
    var l = (navigator.languages && navigator.languages[0]) || navigator.language || 'es';
    idioma = /^es\b/i.test(l) ? 'es' : 'en';
  }
  document.documentElement.lang = idioma;
  var TEXTOS = { en: { volver: 'Back', navegacion: 'Navigation', 'Política de privacidad': 'Privacy Policy', 'Términos y condiciones': 'Terms and Conditions' } };

  document.addEventListener('DOMContentLoaded', function () {
    var d = window.DATOS_LEGALES || {};
    if (idioma !== 'es') {
      document.querySelectorAll('.legal-idioma').forEach(function (b) { b.hidden = b.lang !== idioma; });
      var tr = TEXTOS[idioma] || {};
      document.querySelectorAll('[data-legal-texto]').forEach(function (el) { el.textContent = tr[el.getAttribute('data-legal-texto')] || el.textContent; });
      var barra = document.querySelector('.legal-barra');
      if (barra && tr.navegacion) barra.setAttribute('aria-label', tr.navegacion);
      var partes = document.title.split(' · ');
      if (tr[partes[0]]) document.title = tr[partes[0]] + ' · VakaPay';
    }
    var fecha = function (iso) {
      var f = new Date(iso + 'T12:00:00');
      return isNaN(f) ? iso : f.toLocaleDateString(idioma === 'en' ? 'en-GB' : 'es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
    };
    document.querySelectorAll('[data-legal]').forEach(function (el) {
      var clave = el.getAttribute('data-legal');
      var valor = (idioma !== 'es' && d[clave + '_' + idioma]) || d[clave] || '';
      if (clave === 'actualizado') valor = fecha(valor);
      if (clave === 'email') { el.textContent = valor; if (el.tagName === 'A') el.href = 'mailto:' + valor; }
      else el.textContent = valor;
    });
    var volver = document.getElementById('volver');
    if (volver) volver.addEventListener('click', function (e) {
      e.preventDefault();
      if (history.length > 1 && document.referrer) history.back(); else location.href = 'login.html';
    });
  });
})();
