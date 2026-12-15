// src/utils/eventos.js — Actividad y mensajes automáticos del chat en cada idioma
// ================================================================
// Lo que pasa en un grupo (un gasto, un pago, alguien que entra…) se guarda como
// un EVENTO con sus DATOS, no como una frase: así cada persona lo lee en su idioma.
// Este archivo tiene las frases de cada evento en español y en inglés y escribe
// el texto con el idioma que pide la app (cabecera X-Idioma; si no llega, español).
//
// Plantillas:
//   {var}            → el dato, ya con formato (importes, fechas, categorías…)
//   {engrupo}        → « en "Grupo"» en la actividad; en el chat no se pone
//   [[var: texto]]   → «texto» solo si el dato «var» tiene valor
// Datos con tipo (para darles formato en cada idioma):
//   { t: 'importe', n, moneda } · { t: 'fecha', v: 'aaaa-mm-dd' } · { t: 'dia_mes', v }
//   { t: 'cat', v: 'food' } · { t: 'tipo', v: 'viaje' } · { t: 'lista', v: [...] }
//   { t: 'cambios', v: [{ campo, antes, despues }] }  (campo: clave de CAMPOS)
// Para añadir un evento: su frase en es y en, aquí; y usar registrar…() con su nombre.
// ================================================================

const SIMBOLO = { EUR: '€', USD: 'US$', GBP: '£', ARS: 'ARS' };

const TEXTOS = {
  es: {
    // Gastos y pagos (actividad; en el chat, lo mismo sin «en "Grupo"»)
    'gasto.registrado': '{quien} registró "{desc}" · {importe} (pagó {pagador}){engrupo}',
    'gasto.editado': '{quien} editó "{desc}"{engrupo}: {cambios}',
    'gasto.eliminado': '{quien} eliminó "{desc}" · {importe}{engrupo}',
    'comprobante.adjuntado': '{quien} adjuntó un comprobante a "{desc}"{engrupo}',
    'comprobante.cambiado': '{quien} cambió el comprobante de "{desc}"{engrupo}',
    'comprobante.eliminado': '{quien} eliminó el comprobante de "{desc}"{engrupo}',
    'pago.registrado': '{quien} registró un pago: {pagador} pagó {importe} a {cobra}{engrupo}[[comprobante: (con comprobante)]][[hasta:. {cobra}, confírmalo en «Pagos realizados» antes del {hasta}]]',
    'pago.registrado_por': '{quien} registró un pago: {pagadoPor} pagó por {pagador} {importe} a {cobra}{engrupo}[[comprobante: (con comprobante)]][[hasta:. {cobra}, confírmalo en «Pagos realizados» antes del {hasta}]]',
    'pago.confirmado': '{quien} confirmó el pago de {pagador} ({importe}){engrupo}',
    'pago.confirmado_parcial': '{quien} confirmó que recibió {recibido} de {pagador} (registró {importe}){engrupo}. {pagador} sigue debiendo {resto}',
    'pago.anulado': '{quien} anuló el pago de {pagador} ({importe}){engrupo}',
    'pago.rechazado': '{quien} rechazó el pago de {pagador} ({importe}){engrupo}. La deuda vuelve a «Cuentas finales»',
    // Grupo
    'grupo.creado': 'Grupo "{grupo}" creado',
    'grupo.cambiado': '{quien} cambió el grupo "{grupo}": {cambios}',
    'grupo.cambiado.yo': 'Cambiaste el grupo "{grupo}": {cambios}',
    'grupo.salir': 'Saliste del grupo "{grupo}"',
    'grupo.salio': '{nombre} salió del grupo "{grupo}" (sin saldos pendientes)',
    'grupo.salio_cuenta': '{nombre} eliminó su cuenta y salió del grupo "{grupo}" (sin saldos pendientes)',
    'miembro.anadido': '{quien} añadió a {miembro} al grupo "{grupo}"',
    'miembro.anadido.yo': 'Añadiste a {miembro} al grupo "{grupo}"',
    'miembro.quitado': '{quien} quitó a {miembro} del grupo "{grupo}"',
    'miembro.quitado.yo': 'Quitaste a {miembro} del grupo "{grupo}"',
    'miembro.unido.yo': 'Te uniste al grupo "{grupo}"[[como: como {como}]]',
    'miembro.unido.antes': '{antes} se unió al grupo "{grupo}" con su cuenta como {nombre}',
    'miembro.unido.cuenta': '{nombre} se unió al grupo "{grupo}" con su cuenta',
    'miembro.unido.enlace': '{nombre} se unió al grupo "{grupo}" con el enlace de invitación',
    // Personales
    'amigo.anadido': '{nombre} añadido a tus contactos',
    'amigo.eliminado': '{nombre} eliminado de tus contactos',
    'amigo.actualizado': 'Amigo "{nombre}" actualizado',
    'perfil.actualizado': 'Perfil actualizado',
    // Solo en el chat
    'chat.miembro.anadido': '➕ {quien} añadió a {miembro} al grupo',
    'chat.miembro.quitado': '➖ {quien} quitó a {miembro} del grupo',
    'chat.miembro.unido.antes': '👋 {antes} se unió al grupo con su cuenta como {nombre}',
    'chat.miembro.unido.cuenta': '👋 {nombre} se unió al grupo con su cuenta',
    'chat.miembro.unido.enlace': '👋 {nombre} se unió al grupo',
    'chat.grupo.salio': '👋 {nombre} salió del grupo',
    'chat.grupo.salio_cuenta': '👋 {nombre} eliminó su cuenta y salió del grupo',
    'chat.enlace.renovado': '🔗 {quien} cambió el enlace de invitación. El anterior ya no funciona.',
    // Avisos push (en el idioma de la cuenta de quien los recibe)
    'push.pago.titulo': 'Confirma un pago',
    'push.pago.cuerpo': '{pagador} te pagó {importe} en «{grupo}». Confírmalo antes del {hasta}.',
    'push.gasto.titulo': 'Nuevo gasto en «{grupo}»',
    'push.gasto.cuerpo': '{quien} añadió «{desc}»: {importe} (pagó {pagador}).',
    'push.parcial.titulo': 'Pago confirmado con otro importe',
    'push.parcial.cuerpo': '{quien} confirmó {recibido} de tu pago de {importe} en «{grupo}». Quedan {resto} por pagar.',
    'push.rechazo.titulo': 'Pago rechazado',
    'push.rechazo.cuerpo': '{quien} rechazó tu pago de {importe} en «{grupo}». La deuda vuelve a «Cuentas finales».',
    'push.chat.cuerpo': '{autor}: {mensaje}',
    // Piezas
    'alguien': 'Alguien',
    'chat.foto': '📷 Foto',
    'chat.eliminado': 'Mensaje eliminado',
    'y': ', ',
    'flecha': '{antes} → {despues}',
    'campo.descripcion': 'descripción "{antes}" → "{despues}"',
    'campo.monto': 'monto {antes} → {despues}',
    'campo.categoria': 'categoría {antes} → {despues}',
    'campo.pagador': 'pagó {antes} → {despues}',
    'campo.fecha': 'fecha {antes} → {despues}',
    'campo.participantes': 'participantes {antes} → {despues}',
    'campo.comprobante_eliminado': 'comprobante eliminado',
    'campo.comprobante_cambiado': 'comprobante cambiado',
    'campo.comprobante_adjuntado': 'comprobante adjuntado',
    'campo.nombre': 'nombre «{antes}» → «{despues}»',
    'campo.tipo': 'tipo {antes} → {despues}',
    'campo.fechas': 'fechas {antes} → {despues}',
    'cat.food': 'Comida', 'cat.transport': 'Transporte', 'cat.hotel': 'Alojamiento', 'cat.activity': 'Actividad', 'cat.other': 'Otro',
    'tipo.viaje': 'Viaje', 'tipo.casa': 'Casa', 'tipo.pareja': 'Pareja', 'tipo.otros': 'Otros',
  },
  en: {
    'gasto.registrado': '{quien} added "{desc}" · {importe} (paid by {pagador}){engrupo}',
    'gasto.editado': '{quien} edited "{desc}"{engrupo}: {cambios}',
    'gasto.eliminado': '{quien} deleted "{desc}" · {importe}{engrupo}',
    'comprobante.adjuntado': '{quien} attached a receipt to "{desc}"{engrupo}',
    'comprobante.cambiado': '{quien} changed the receipt for "{desc}"{engrupo}',
    'comprobante.eliminado': '{quien} removed the receipt from "{desc}"{engrupo}',
    'pago.registrado': '{quien} logged a payment: {pagador} paid {cobra} {importe}{engrupo}[[comprobante: (with proof)]][[hasta:. {cobra}, confirm it in “Payments made” by {hasta}]]',
    'pago.registrado_por': '{quien} logged a payment: {pagadoPor} paid {cobra} {importe} for {pagador}{engrupo}[[comprobante: (with proof)]][[hasta:. {cobra}, confirm it in “Payments made” by {hasta}]]',
    'pago.confirmado': '{quien} confirmed {pagador}’s payment ({importe}){engrupo}',
    'pago.confirmado_parcial': '{quien} confirmed receiving {recibido} from {pagador} (logged {importe}){engrupo}. {pagador} still owes {resto}',
    'pago.anulado': '{quien} cancelled {pagador}’s payment ({importe}){engrupo}',
    'pago.rechazado': '{quien} rejected {pagador}’s payment ({importe}){engrupo}. The debt goes back to “Settle up”',
    'grupo.creado': 'Group "{grupo}" created',
    'grupo.cambiado': '{quien} changed the group "{grupo}": {cambios}',
    'grupo.cambiado.yo': 'You changed the group "{grupo}": {cambios}',
    'grupo.salir': 'You left the group "{grupo}"',
    'grupo.salio': '{nombre} left the group "{grupo}" (all settled up)',
    'grupo.salio_cuenta': '{nombre} deleted their account and left the group "{grupo}" (all settled up)',
    'miembro.anadido': '{quien} added {miembro} to the group "{grupo}"',
    'miembro.anadido.yo': 'You added {miembro} to the group "{grupo}"',
    'miembro.quitado': '{quien} removed {miembro} from the group "{grupo}"',
    'miembro.quitado.yo': 'You removed {miembro} from the group "{grupo}"',
    'miembro.unido.yo': 'You joined the group "{grupo}"[[como: as {como}]]',
    'miembro.unido.antes': '{antes} joined the group "{grupo}" with their account as {nombre}',
    'miembro.unido.cuenta': '{nombre} joined the group "{grupo}" with their account',
    'miembro.unido.enlace': '{nombre} joined the group "{grupo}" with the invite link',
    'amigo.anadido': '{nombre} added to your contacts',
    'amigo.eliminado': '{nombre} removed from your contacts',
    'amigo.actualizado': 'Friend "{nombre}" updated',
    'perfil.actualizado': 'Profile updated',
    'chat.miembro.anadido': '➕ {quien} added {miembro} to the group',
    'chat.miembro.quitado': '➖ {quien} removed {miembro} from the group',
    'chat.miembro.unido.antes': '👋 {antes} joined the group with their account as {nombre}',
    'chat.miembro.unido.cuenta': '👋 {nombre} joined the group with their account',
    'chat.miembro.unido.enlace': '👋 {nombre} joined the group',
    'chat.grupo.salio': '👋 {nombre} left the group',
    'chat.grupo.salio_cuenta': '👋 {nombre} deleted their account and left the group',
    'chat.enlace.renovado': '🔗 {quien} changed the invite link. The old one no longer works.',
    'push.pago.titulo': 'Confirm a payment',
    'push.pago.cuerpo': '{pagador} paid you {importe} in “{grupo}”. Confirm it by {hasta}.',
    'push.gasto.titulo': 'New expense in “{grupo}”',
    'push.gasto.cuerpo': '{quien} added “{desc}”: {importe} (paid by {pagador}).',
    'push.parcial.titulo': 'Payment confirmed for a different amount',
    'push.parcial.cuerpo': '{quien} confirmed {recibido} of your {importe} payment in “{grupo}”. {resto} still to pay.',
    'push.rechazo.titulo': 'Payment rejected',
    'push.rechazo.cuerpo': '{quien} rejected your {importe} payment in “{grupo}”. The debt goes back to “Settle up”.',
    'push.chat.cuerpo': '{autor}: {mensaje}',
    'alguien': 'Someone',
    'chat.foto': '📷 Photo',
    'chat.eliminado': 'Message deleted',
    'y': ', ',
    'flecha': '{antes} → {despues}',
    'campo.descripcion': 'description "{antes}" → "{despues}"',
    'campo.monto': 'amount {antes} → {despues}',
    'campo.categoria': 'category {antes} → {despues}',
    'campo.pagador': 'paid by {antes} → {despues}',
    'campo.fecha': 'date {antes} → {despues}',
    'campo.participantes': 'members {antes} → {despues}',
    'campo.comprobante_eliminado': 'receipt removed',
    'campo.comprobante_cambiado': 'receipt changed',
    'campo.comprobante_adjuntado': 'receipt attached',
    'campo.nombre': 'name “{antes}” → “{despues}”',
    'campo.tipo': 'type {antes} → {despues}',
    'campo.fechas': 'dates {antes} → {despues}',
    'cat.food': 'Food', 'cat.transport': 'Transport', 'cat.hotel': 'Accommodation', 'cat.activity': 'Activity', 'cat.other': 'Other',
    'tipo.viaje': 'Trip', 'tipo.casa': 'Home', 'tipo.pareja': 'Couple', 'tipo.otros': 'Other',
  },
};
const IDIOMAS = Object.keys(TEXTOS);
const idiomaValido = i => (IDIOMAS.includes(i) ? i : 'es');

// ── Formato de cada tipo de dato ─────────────────────────────────
function formatoImporte(n, moneda, idioma) {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  const [ent, dec] = Math.abs(v).toFixed(2).split('.');
  const simbolo = SIMBOLO[moneda] || moneda || '€';
  const signo = v < 0 ? '−' : '';
  if (idioma === 'en') {
    const num = `${ent.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
    return signo + (/^[A-Z]{3}$/.test(simbolo) ? `${simbolo}\u00a0${num}` : simbolo + num);
  }
  return `${signo}${ent.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}\u00a0${simbolo}`;
}
// Fechas: «aaaa-mm-dd» (o Date) → dd/mm/aaaa; dia_mes → dd/mm (hora de España)
function isoDia(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v || '').slice(0, 10);
}
function formatoFecha(v) {
  const [a, m, d] = isoDia(v).split('-');
  return d && m && a ? `${d}/${m}/${a}` : String(v || '');
}
function formatoDiaMes(v) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric' })
    .formatToParts(new Date(v)).map(x => [x.type, x.value]));
  return `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}`;
}

function rellenar(plantilla, vars) {
  return plantilla
    .replace(/\[\[(\w+):([^\]]*)\]\]/g, (m, k, txt) => (vars[k] ? txt : ''))
    .replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? vars[k] : m));
}

function valor(d, idioma) {
  const T = TEXTOS[idioma];
  if (d === null || d === undefined) return '';
  if (typeof d !== 'object') return d;
  switch (d.t) {
    case 'importe': return formatoImporte(d.n, d.moneda, idioma);
    case 'fecha': return formatoFecha(d.v);
    case 'dia_mes': return formatoDiaMes(d.v);
    case 'cat': return T['cat.' + d.v] || TEXTOS.es['cat.' + d.v] || d.v || T['cat.other'];
    case 'tipo': return T['tipo.' + d.v] || d.v;
    case 'lista': return (d.v || []).map(x => valor(x, idioma)).join(T.y);
    case 'rango': return `${valor(d.desde, idioma)} – ${valor(d.hasta, idioma)}`;
    case 'cambios': return (d.v || []).map(c => rellenar(T['campo.' + c.campo] || c.campo,
      { antes: valor(c.antes, idioma), despues: valor(c.despues, idioma) })).join('; ');
    default: return '';
  }
}

// Texto de un evento en un idioma. opciones.chat: sin «en "Grupo"»
function texto(evento, datos = {}, idioma = 'es', opciones = {}) {
  idioma = idiomaValido(idioma);
  const plantilla = TEXTOS[idioma][evento] || TEXTOS.es[evento];
  if (!plantilla) return '';
  const vars = {};
  for (const [k, v] of Object.entries(datos || {})) vars[k] = valor(v, idioma);
  vars.quien = vars.quien || TEXTOS[idioma].alguien;
  vars.engrupo = opciones.chat || !datos.grupo ? '' : (idioma === 'en' ? ` in "${datos.grupo}"` : ` en "${datos.grupo}"`);
  return rellenar(plantilla, vars);
}

// Icono (emoji) con el que empiezan en el chat los mensajes de gastos y pagos
const emojiChat = evento => (/^pago\./.test(evento) ? '💸' : '🧾');
// Texto de un mensaje del chat (los de gastos y pagos son los de la actividad sin el grupo)
function textoChat(evento, datos, idioma) {
  if (/^chat\./.test(evento)) return texto(evento, datos, idioma);
  return `${emojiChat(evento)} ${texto(evento, datos, idioma, { chat: true })}`;
}

// Idioma en que pide la app los textos (cabecera X-Idioma)
const idiomaDe = req => idiomaValido(String(req.get('X-Idioma') || '').slice(0, 2).toLowerCase());

// Una pieza suelta de texto (p. ej. 'chat.foto') en un idioma
const pieza = (clave, idioma) => TEXTOS[idiomaValido(idioma)][clave] || TEXTOS.es[clave] || clave;

module.exports = { texto, pieza, textoChat, idiomaDe, idiomaValido, formatoImporte, EVENTOS: Object.keys(TEXTOS.es), TEXTOS };
