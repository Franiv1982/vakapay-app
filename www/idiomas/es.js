// public/idiomas/es.js — Textos de la app en español (neutro)
// ================================================================
// Cada texto tiene una clave («seccion.nombre»). En el HTML se usa
// data-i18n="clave" y en el JavaScript t('clave'). Para variables:
// 'Hola, {nombre}' → t('clave', { nombre: 'Ana' }).
// Este archivo es la referencia: toda clave nueva se añade aquí primero
// y después en en.js. Si a en.js le falta una, se muestra la española.
// ================================================================
window.TEXTOS = window.TEXTOS || {};
window.TEXTOS.es = {
  // Cuenta → Idioma
  'idioma.titulo': 'Idioma',
  'idioma.auto': 'Automático',
  'idioma.auto_desc': 'El del móvil o del navegador',
  'idioma.auto_resumen': 'Automático ({idioma})',
  'idioma.es': 'Español',
  'idioma.en': 'English',
  'idioma.pronto': 'Muy pronto',
  'idioma.nota': 'Cambia los textos de la app. Los nombres de grupos, gastos y amigos y los mensajes del chat se quedan como los escribió cada persona.',
  'idioma.guardado': 'Idioma guardado',
  'idioma.error': 'No se pudo guardar el idioma. Revisa tu conexión.',
};
