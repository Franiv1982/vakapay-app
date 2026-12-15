// public/js/notificaciones.js — Notificaciones push en la APK (#68)
// ================================================================
// · Al abrir la APK con sesión: pide permiso (Android 13+), registra el móvil en
//   Firebase y manda su identificador al servidor (POST /users/me/dispositivos).
// · Al tocar un aviso: abre el grupo (y el chat o «Pagos realizados» si toca).
// · Con la app abierta, el aviso no sale en la barra: se muestra como mensaje
//   dentro de la app y se actualizan los datos.
// · Cuenta → Notificaciones: activar o desactivar cada tipo de aviso
//   (se guarda en la cuenta, así que vale para todos sus móviles).
// En la web no hay avisos (solo se pueden cambiar las preferencias).
// ================================================================
const TIPOS_AVISO = ['pagos', 'rechazos', 'gastos', 'chat'];
const CLAVE_TOKEN_PUSH = 'vp_push_token';

function pluginPush() {
  const C = window.Capacitor;
  return C && C.isNativePlatform && C.isNativePlatform() && C.Plugins && C.Plugins.PushNotifications || null;
}

async function apiAvisos(metodo, ruta, cuerpo) {
  const r = await fetch(`${API_BASE}/api/v1/users/me${ruta}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vakaData.getToken()}` },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error(t('comun.no_se_pudo_guardar')), { status: r.status });
  return r.status === 204 ? null : r.json();
}

// ── Al tocar un aviso: ir a su sitio (cuando los grupos ya estén cargados) ──
function irDesdeAviso(datos) {
  if (!datos || !datos.grupo_id) return;
  let intentos = 0;
  const ir = () => {
    if (typeof cargandoInicial !== 'undefined' && cargandoInicial && intentos++ < 50) { setTimeout(ir, 300); return; }
    const idx = groups.findIndex(g => String(g.id) === String(datos.grupo_id));
    if (idx < 0) return;
    Promise.resolve(openGroup(idx)).then(() => {
      if (datos.destino === 'chat' && typeof abrirChat === 'function') abrirChat();
      else if (datos.destino === 'pagos') {
        const wrap = document.getElementById('pagosSectionWrap');
        if (wrap && wrap.style.display !== 'block') togglePagosSection();
        document.getElementById('secPagos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  };
  ir();
}

// ── Con la app abierta: aviso dentro de la app y datos al día ──
function avisoConAppAbierta(n) {
  const d = (n && n.data) || {};
  if (d.tipo === 'chat') {
    if (typeof actualizarNoLeidos === 'function') actualizarNoLeidos();
    return;   // el chat ya se actualiza solo si está abierto
  }
  if (n.title || n.body) toast(`${n.title ? n.title + ': ' : ''}${n.body || ''}`, 'i');
  const g = currentGroupIdx !== null ? groups[currentGroupIdx] : null;
  if (g && String(g.id) === String(d.grupo_id) && typeof recargarGrupoDelServidor === 'function') recargarGrupoDelServidor(g);
}

let _permisoAvisos = null;   // 'granted' | 'denied' | null (web o aún sin saber)
async function iniciarNotificaciones() {
  const P = pluginPush();
  if (!P || !vakaData.getToken()) return;
  // Oyentes primero: un aviso tocado con la app cerrada se entrega al registrarlos
  P.addListener('registration', async ({ value }) => {
    try {
      await apiAvisos('POST', '/dispositivos', { token: value });
      localStorage.setItem(CLAVE_TOKEN_PUSH, value);
    } catch (e) { console.warn('[avisos] No se pudo registrar el móvil:', e.message); }
  });
  P.addListener('registrationError', e => console.warn('[avisos] Firebase no registró el móvil:', e && e.error));
  P.addListener('pushNotificationActionPerformed', a => irDesdeAviso(a && a.notification && a.notification.data));
  P.addListener('pushNotificationReceived', avisoConAppAbierta);
  try {
    // Canales de Android: cada uno se puede silenciar aparte desde los ajustes del móvil
    await P.createChannel({ id: 'avisos', name: t('notificaciones.pagos_y_gastos'), description: t('notificaciones.pagos_por_confirmar_pagos_rechazados'), importance: 4 });
    await P.createChannel({ id: 'chat', name: t('notificaciones.mensajes_del_chat'), description: t('notificaciones.mensajes_nuevos_en_el_chat_de_tus_gr'), importance: 3 });
    let permiso = await P.checkPermissions();
    if (permiso.receive === 'prompt' || permiso.receive === 'prompt-with-rationale') permiso = await P.requestPermissions();
    _permisoAvisos = permiso.receive === 'granted' ? 'granted' : 'denied';
    pintarNotaAvisos();
    if (_permisoAvisos === 'granted') await P.register();
  } catch (e) { console.warn('[avisos] No se pudieron activar:', e.message); }
}

// Al cerrar sesión: este móvil deja de recibir los avisos de esta cuenta
async function olvidarMovilParaAvisos() {
  const token = localStorage.getItem(CLAVE_TOKEN_PUSH);
  if (!token || !vakaData.getToken()) return;
  try { await apiAvisos('DELETE', `/dispositivos/${encodeURIComponent(token)}`); } catch (_) { /* sin conexión: el servidor lo limpia cuando Firebase lo rechace */ }
}

// ── Cuenta → Notificaciones ──
function pintarNotaAvisos() {
  const nota = document.getElementById('avisosNota');
  if (!nota) return;
  if (!pluginPush()) nota.textContent = t('notificaciones.los_avisos_llegan_a_la_app_de_androi');
  else if (_permisoAvisos === 'denied') nota.textContent = t('notificaciones.las_notificaciones_de_vakapay_estan');
  else nota.textContent = t('notificaciones.elige_que_avisos_quieres_recibir_en');
}
let _prefsAvisos = null;
function repintarAvisos() { pintarNotaAvisos(); if (_prefsAvisos) pintarAvisos(_prefsAvisos); }
function pintarAvisos(prefs) {
  _prefsAvisos = prefs;
  for (const tipo of TIPOS_AVISO) {
    const c = document.querySelector(`input[data-aviso="${tipo}"]`);
    if (c) c.checked = prefs[tipo] !== false;
  }
  // Resumen en la fila de Cuenta: «Todas activadas», «3 de 4 activadas»…
  const activas = TIPOS_AVISO.filter(tipo => prefs[tipo] !== false).length;
  const resumen = document.getElementById('avisosResumen');
  if (resumen) resumen.textContent = activas === TIPOS_AVISO.length ? t('notificaciones.todas_activadas')
    : activas === 0 ? t('notificaciones.todas_desactivadas') : t('notificaciones.de_activadas', { activas, v1: TIPOS_AVISO.length });
}

// Ventana de Notificaciones (se abre desde la fila de Cuenta)
function abrirAvisos() {
  document.getElementById('avisosModal').classList.add('open');
  document.body.style.overflow = 'hidden';
  cargarAvisos();
  setTimeout(() => document.querySelector('#avisosModal input[data-aviso]')?.focus({ preventScroll: true }), 50);
}
function cerrarAvisos() {
  document.getElementById('avisosModal').classList.remove('open');
  document.body.style.overflow = '';
  document.getElementById('btnAvisos')?.focus({ preventScroll: true });
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.getElementById('avisosModal')?.classList.contains('open')) cerrarAvisos();
});
async function cargarAvisos() {
  pintarNotaAvisos();
  try { pintarAvisos(await apiAvisos('GET', '/avisos')); } catch (_) { /* sin conexión: se quedan como están */ }
}
async function cambiarAviso(casilla) {
  const tipo = casilla.dataset.aviso;
  casilla.disabled = true;
  try {
    pintarAvisos(await apiAvisos('PUT', '/avisos', { [tipo]: casilla.checked }));
  } catch (_) {
    casilla.checked = !casilla.checked;   // vuelve a como estaba
    toast(t('notificaciones.no_se_pudo_guardar_revisa_tu_conexio'), 'e');
  } finally { casilla.disabled = false; }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { iniciarNotificaciones(); cargarAvisos(); });
else { iniciarNotificaciones(); cargarAvisos(); }
