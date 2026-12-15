// public/js/avisos.js — Avisos y errores: toast, ventana de error, mensajes claros, bloquear botones
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ AVISOS ══════════════════════════════════════════════════════════════
// Avisos de la app:
//   'e' (error)  → ventana que hay que cerrar con «Entendido»: un error no puede pasar desapercibido
//   's' (hecho)  → aviso verde con ✓ abajo, que se va solo
//   'i' (info)   → aviso amarillo abajo, que se va solo
let toastT;
function toast(msg, type = 'i') {
  if (type === 'e') { mostrarError(msg); return; }
  const el = document.getElementById('toast');
  if (!el) return;
  el.innerHTML = `<span class="t-ico">${icono(type === 's' ? 'check' : 'info', type === 's' ? 15 : 17)}</span><span></span>`;
  el.lastChild.textContent = msg;
  el.className = 'toast show ' + (type === 's' ? 'toast-s' : 'toast-i');
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.className = 'toast'; }, 3800);
}

function mostrarError(msg, titulo) {
  let m = document.getElementById('modal-error');
  if (!m) {
    m = document.createElement('div');
    m.className = 'modal-overlay'; m.id = 'modal-error';
    m.style.cssText = 'display:none;z-index:10001;';
    m.setAttribute('onclick', 'if(event.target===this)cerrarError()');
    m.innerHTML = `<div class="ventana" role="alertdialog" aria-modal="true" aria-labelledby="me-titulo" aria-describedby="me-texto" tabindex="-1">
      <div class="me-ico">${icono('alerta', 26)}</div>
      <div class="me-titulo" id="me-titulo"></div>
      <p class="me-texto" id="me-texto"></p>
      <button type="button" class="btn btn-gold u-w-100p" onclick="cerrarError()">${t('comun.entendido')}</button></div>`;
    document.body.appendChild(m);
  }
  // Red de seguridad: si llega un texto técnico (del navegador o del código), se cambia por uno comprensible
  if (!msg || /failed to fetch|networkerror|load failed|typeerror|referenceerror|undefined|null|unexpected token|json|\(\d{3}\)|^error\b/i.test(String(msg)))
    msg = t('avisos.no_se_pudo_completar_la_accion_revis');
  m.querySelector('#me-titulo').textContent = titulo || t('avisos.no_se_ha_podido_hacer');
  m.querySelector('#me-texto').textContent = msg;
  m.style.display = 'flex';
  setTimeout(() => m.querySelector('button').focus({ preventScroll: true }), 60);
}
function cerrarError() { const m = document.getElementById('modal-error'); if (m) m.style.display = 'none'; }

// Texto de error comprensible: sin conexión, servidor caído o el motivo que da el servidor
function textoError(err, porDefecto = t('avisos.no_se_pudo_completar_la_accion')) {
  if (!/[.!?]$/.test(porDefecto)) porDefecto += '.';
  if (!err) return porDefecto;
  if (!navigator.onLine) return t('avisos.no_tienes_conexion_a_internet_cuando');
  if (!err.status) return porDefecto + t('avisos.no_hubo_respuesta_del_servidor_revis');
  if (err.status >= 500) return porDefecto + t('avisos.el_servidor_ha_tenido_un_problema_in');
  return err.message || porDefecto;
}

// Bloquea un botón mientras se guarda (el servidor puede tardar) para que un
// segundo toque no repita la acción. Devuelve la función que lo desbloquea,
// o null si ya estaba bloqueado.
function bloquearBoton(btn, texto = t('comun.guardando')) {
  if (!btn) return () => {};
  if (btn.dataset.ocupado) return null;
  btn.dataset.ocupado = '1';
  const antes = btn.innerHTML;
  btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = texto;
  return () => { delete btn.dataset.ocupado; btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = antes; };
}

// Bloquea una zona entera (formulario o ventana) mientras se guarda: sus campos,
// chips y botones no responden y se ven apagados, para que no se pueda cambiar
// nada ni lanzar otra acción a la vez. Devuelve la función que la desbloquea.
function bloquearZona(el) {
  if (!el) return () => {};
  el.inert = true;
  el.setAttribute('aria-busy', 'true');
  el.classList.add('zona-ocupada');
  return () => { el.inert = false; el.removeAttribute('aria-busy'); el.classList.remove('zona-ocupada'); };
}

// «Reintentar» cuando no se pudieron cargar los grupos
async function reintentarCarga() {
  const listo = bloquearBoton(document.getElementById('btnReintentarCarga'), t('avisos.cargando'));
  if (!listo) return;
  groups = await vakaData.getGroups() || [];
  if (groups.length && typeof updateBalances === 'function') updateBalances();
  renderGroupsList();
  if (vakaData.cargaFallida) toast(t('avisos.sigue_sin_haber_conexion_intentalo_d'), 'i');
  else { refrescarActividad(); toast(t('avisos.datos_actualizados'), 's'); }
}
