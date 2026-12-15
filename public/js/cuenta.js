// public/js/cuenta.js — Cuenta: perfil, estadísticas propias, borrar datos y eliminar cuenta
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ PERFIL ══════════════════════════════════════════════════════════════
function loadProfile(){
  if(!profile) return;
  pintarAvisoFoto();
  // También los vacíos: si no, al cancelar se quedaba lo escrito en Bizum o IBAN
  const set = (id, val) => { const el = document.getElementById(id); if(el) el.value = val || ''; };
  set('profNombre', profile.nombre);
  set('profEmail',  profile.email);
  set('profTel',    profile.tel);
  set('profBizum',  profile.pago_bizum);
  set('profIban',   formatearIban(profile.pago_iban));

  // Avatar
  const wrap = document.getElementById('avatarDisplay');
  if (wrap) {
    const inicial = profile.nombre ? profile.nombre.charAt(0).toUpperCase() : '';
    if (profile.avatar) {
      const img = document.createElement('img');
      img.id = 'avatarDisplay'; img.className = 'avatar-img';
      img.src = profile.avatar; img.alt = 'Avatar';
      hacerAmpliable(img);
      img.onerror = function() {
        profile.avatar = null;
        const ph = document.createElement('div');
        ph.id = 'avatarDisplay'; ph.className = 'avatar-placeholder'; hacerInicialAmpliable(ph);
        if (inicial) ph.textContent = inicial; else ph.innerHTML = icono('usuario', 40);
        if (this.parentNode) this.parentNode.replaceChild(ph, this);
      };
      if (wrap.parentNode) wrap.parentNode.replaceChild(img, wrap);
    } else {
      const ph = document.createElement('div');
      ph.id = 'avatarDisplay'; ph.className = 'avatar-placeholder'; hacerInicialAmpliable(ph);
      if (inicial) ph.textContent = inicial; else ph.innerHTML = icono('usuario', 40);
      if (wrap.parentNode) wrap.parentNode.replaceChild(ph, wrap);
    }
  }

    // Nav inicial
  const navImg = document.getElementById('user-nav-photo');
  const navInitials = document.getElementById('user-nav-initials');
  if (navImg && navInitials) {
    if (profile.nombre) navInitials.textContent = profile.nombre.charAt(0).toUpperCase(); else navInitials.innerHTML = icono('usuario', 15);
    if (profile.avatar) {
      navImg.src = profile.avatar;
      navImg.style.display = 'block';
      navInitials.style.display = 'none';
    } else {
      navImg.style.display = 'none';
      navInitials.style.display = 'block';
      if (profile.nombre) navInitials.textContent = profile.nombre.charAt(0).toUpperCase(); else navInitials.innerHTML = icono('usuario', 15);
    }
  }

  updateProfilePreview();
  updateReadMode();
}

// ═══ VENTANAS DE CUENTA (Mis datos · Datos de cobro · Apariencia) ═════════
// Cada fila de Cuenta abre su ventana. Al abrir, los campos se rellenan con lo
// guardado; «Cancelar», «Cerrar», tocar fuera o atrás la cierran sin guardar.
let ventanaCuenta = null, guardandoPerfil = false;
function abrirVentanaCuenta(id) {
  loadProfile();   // siempre con los datos guardados
  ventanaCuenta = id;
  document.getElementById(id).classList.add('open');
  document.body.style.overflow = 'hidden';
  if (id === 'modalApariencia') pintarResumenTema();
  if (id === 'modalIdioma') pintarResumenIdioma();
  const primero = document.querySelector(`#${id} input, #${id} .opciones-tema .activa`);
  setTimeout(() => primero?.focus({ preventScroll: true }), 50);
}
function cerrarVentanaCuenta() {
  if (guardandoPerfil || !ventanaCuenta) return;
  const id = ventanaCuenta;
  document.getElementById(id).classList.remove('open');
  document.body.style.overflow = '';
  ventanaCuenta = null;
  loadProfile();   // lo escrito sin guardar no se queda
  const fila = { modalMisDatos: 'btnMisDatos', modalCobros: 'btnCobros', modalApariencia: 'btnApariencia', modalIdioma: 'btnIdioma' }[id];
  document.getElementById(fila)?.focus({ preventScroll: true });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ventanaCuenta) cerrarVentanaCuenta(); });

// Apariencia: elegir aplica al momento; la fila muestra la elegida
const nombreTema = tema => ({ auto: t('cuenta.automatico'), oscuro: t('cuenta.oscuro'), claro: t('cuenta.claro') })[tema];
function elegirTema(tema) { cambiarTema(tema); pintarResumenTema(); }
function pintarResumenTema() {
  const tema = (window.temaActual && temaActual()) || 'auto';
  const r = document.getElementById('resumenTema');
  if (r) r.textContent = nombreTema(tema) || t('cuenta.automatico');
  document.querySelectorAll('.opciones-tema [data-tema-opcion]').forEach(b => {
    const activa = b.dataset.temaOpcion === tema;
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
  });
}
document.addEventListener('DOMContentLoaded', pintarResumenTema);

// Idioma (#72): se aplica al tocarlo, se guarda en el dispositivo y en la cuenta
function pintarResumenIdioma() {
  if (!window.idioma) return;
  const nombre = i => t('idioma.' + i);
  const el = idioma.elegido();
  const r = document.getElementById('resumenIdioma');
  if (r) r.textContent = el ? nombre(el) : t('idioma.auto_resumen', { idioma: nombre(idioma.actual()) });
  document.querySelectorAll('[data-idioma-opcion]').forEach(b => {
    const op = b.dataset.idiomaOpcion;
    const activa = op === (el || 'auto');
    const disponible = op === 'auto' || idioma.disponibles.includes(op);
    b.classList.toggle('activa', activa);
    b.setAttribute('aria-checked', activa ? 'true' : 'false');
    b.disabled = !disponible;
    b.querySelector('.idioma-pronto')?.toggleAttribute('hidden', disponible);
  });
}
// Al elegir, la app se traduce al momento y se queda donde está (con la ventana
// abierta): la persona la cierra cuando quiera.
async function elegirIdioma(v) {
  const antes = idioma.elegido();
  if (v === antes) return;
  idioma.poner(v);
  pintarResumenIdioma();
  try {
    profile = await vakaData.saveProfile({ ...profile, idioma: v });
  } catch (_) {
    idioma.poner(antes); pintarResumenIdioma();
    toast(t('idioma.error'), 'e');
    return;
  }
  toast(t('idioma.guardado'), 's');
}
document.addEventListener('DOMContentLoaded', pintarResumenIdioma);

// Otro idioma: se vuelve a pintar lo que pinta el JS (el HTML ya lo tradujo idioma.js)
function repintarIdioma() {
  const intentar = fn => { try { fn(); } catch (e) { console.warn('repintarIdioma:', e); } };
  intentar(loadProfile);
  intentar(pintarResumenTema);
  intentar(pintarResumenIdioma);
  intentar(pintarVersionApp);
  intentar(() => typeof repintarAvisos === 'function' && repintarAvisos());
  intentar(renderGroupsList);
  intentar(renderFriends);
  intentar(populateFriendGroupSelect);
  intentar(renderActivity);
  // La actividad y el chat los escribe el servidor en el idioma que se le pide: se vuelven a pedir
  intentar(() => typeof refrescarActividad === 'function' && refrescarActividad());
  intentar(() => typeof chatAbierto === 'function' && chatAbierto() && cargarChat(true));
  intentar(() => typeof pintarAvisosChat === 'function' && pintarAvisosChat());
  intentar(updateStats);
  intentar(() => typeof currentGroupIdx === 'number' && currentGroupIdx >= 0 && renderAll());
  intentar(() => document.getElementById('page-stats')?.classList.contains('active') && renderStats());
  document.querySelectorAll('.fecha-pista').forEach(p => { p.textContent = t('fechas.pista'); });
}
document.addEventListener('idioma-cambiado', repintarIdioma);

// «Grupos ›» y «Amigos ›»: van a su sección
function irAPantalla(id) {
  const boton = document.querySelector(`.nav-btn[data-page="${id}"]`);
  if (boton) boton.click(); else switchPage(id);
}

function updateReadMode() {
  const p = profile;
  if (!p) return;
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val || '—'; };
  set('resumenMisDatos', [p.nombre || p.name, p.tel].filter(Boolean).join(' · ') || t('cuenta.nombre_email_y_telefono'));
  const cobros = [p.pago_bizum ? 'Bizum' : '', p.pago_iban ? t('cuenta.transferencia') : ''].filter(Boolean);
  set('readCobro', cobros.length ? cobros.join(' · ') : t('cuenta.sin_configurar'));
}

async function saveProfile() {
  const data = {
    nombre: document.getElementById('profNombre').value.trim(),
    email: document.getElementById('profEmail').value.trim(),
    tel: document.getElementById('profTel').value.trim(),
    pago_bizum: (document.getElementById('profBizum')?.value || '').trim(),
    pago_iban: (document.getElementById('profIban')?.value || '').replace(/\s+/g, '').toUpperCase(),
    avatar: profile.avatar || null
  };
  if (data.nombre.length < 3) return toast(t('cuenta.el_nombre_debe_tener_al_menos_3_cara'), 'e');
  // Teléfono obligatorio, con prefijo y válido para su país (se guarda como "+34 608534056")
  if (!data.tel) return toast(t('cuenta.escribe_tu_telefono_con_el_prefijo_d'), 'e');
  if (!data.tel.startsWith('+')) return toast(t('cuenta.anade_el_prefijo_del_pais_al_telefon'), 'e');
  if (window.libphonenumber) {
    const n = libphonenumber.parsePhoneNumberFromString(data.tel);
    if (!n || !n.isValid()) return toast(t('cuenta.el_numero_de_telefono_no_es_valido_p'), 'e');
    data.tel = `+${n.countryCallingCode} ${n.nationalNumber}`;
  }
  if (data.pago_bizum && !/^\+?[\d\s-]{9,20}$/.test(data.pago_bizum)) return toast(t('cuenta.el_telefono_para_bizum_no_es_valido'), 'e');
  if (data.pago_iban && !ibanValido(data.pago_iban)) return toast(t('cuenta.el_iban_no_es_valido_revisa_que_este'), 'e');
  // Mientras se guarda: «Guardando…» y la ventana quieta, sin poder cerrarla
  const id = ventanaCuenta;
  const soltarBoton = bloquearBoton(document.querySelector(`#${id} .btn-gold`), t('comun.guardando'));
  if (!soltarBoton) return;
  const soltarVentana = bloquearZona(document.querySelector(`#${id} .modal-sheet`));
  guardandoPerfil = true;
  try {
    profile = await vakaData.saveProfile(data);
    guardandoPerfil = false; soltarVentana(); soltarBoton();
    cerrarVentanaCuenta();
    updateProfilePreview();
    updateReadMode();
    await logActivity('perfil.actualizado');
    renderActivity();
    toast(t('cuenta.perfil_guardado'), 's');
    // Si cambió el nombre, en los grupos ya aparece con el nuevo: se recargan
    if (typeof refrescarGruposYAmigos === 'function') refrescarGruposYAmigos();
  } catch (error) {
    guardandoPerfil = false; soltarVentana(); soltarBoton();
    toast(error.status === 400 && error.message ? error.message : textoError(error, t('cuenta.no_se_pudo_guardar_el_perfil')), 'e');
    console.error("Error en saveProfile:", error);
  }
}

function updateProfilePreview() {
  const n = document.getElementById('profNombre')?.value.trim() || profile.nombre || '';
  const e = document.getElementById('profEmail')?.value.trim() || profile.email || '';
  
  const displayName = document.getElementById('profileDisplayName');
  const displayEmail = document.getElementById('profileDisplayEmail');
  if (displayName) displayName.textContent = n || t('cuenta.tu_nombre');
  if (displayEmail) displayEmail.textContent = e || t('cuenta.tu_email_com');

  const navImg = document.getElementById('user-nav-photo');
  const navInitials = document.getElementById('user-nav-initials');
  
    if (navImg && navInitials) {
    if (n) navInitials.textContent = n.charAt(0).toUpperCase(); else navInitials.innerHTML = icono('usuario', 15);
    if (profile.avatar) {
      navImg.src = profile.avatar;
      navImg.style.display = 'block';
      navInitials.style.display = 'none';
    } else {
      navImg.style.display = 'none';
      navInitials.style.display = 'block';
      if (n) navInitials.textContent = n.charAt(0).toUpperCase(); else navInitials.innerHTML = icono('usuario', 15);
    }
  }
}

async function handleAvatarChange(ev) {
  const file = ev.target.files[0];
  if (!file) return;

  // Mostrar preview inmediato
  const reader = new FileReader();
  reader.onload = function(e) {
    const data = e.target.result;
    const wrap = document.getElementById('avatarDisplay');
    if (wrap.tagName === 'DIV') {
      const img = document.createElement('img');
      img.id = 'avatarDisplay';
      img.className = 'avatar-img';
      img.src = data;
      img.alt = 'Avatar';
      hacerAmpliable(img);
      wrap.replaceWith(img);
    } else {
      wrap.src = data;
    }
    const navImg = document.getElementById('user-nav-photo');
    const navInitials = document.getElementById('user-nav-initials');
    if (navImg && navInitials) {
      navImg.src = data;
      navImg.style.display = 'block';
      navInitials.style.display = 'none';
    }
  };
  reader.readAsDataURL(file);

  // Subir al backend
  try {
    const formData = new FormData();
        const reducida = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(b => resolve(b || file), 'image/jpeg', 0.8);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
    formData.append('avatar', reducida, 'avatar.jpg');
    const urlTemporal = URL.createObjectURL(reducida);
    const mini = await hacerMiniatura(urlTemporal);
    URL.revokeObjectURL(urlTemporal);
    if (mini) formData.append('mini', mini);
    const res = await fetch(`${API_BASE}/api/v1/users/me/avatar`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${vakaData.getToken()}` },
      body: formData
    });
    const data = await res.json();
    if (data.avatar_url) {
      profile.avatar = data.avatar_url;
      profile.tiene_mini = !!data.tiene_mini;
      await vakaData.saveProfile(profile);
      pintarAvisoFoto();
      toast(t('cuenta.foto_actualizada'), 's');
    }
  } catch(err) {
    console.error('Error subiendo avatar:', err);
    toast(t('cuenta.no_se_pudo_subir_la_foto'), 'e');
  }
}

// ═══ MIS ESTADÍSTICAS ════════════════════════════════════════════════════
function updateStats(){
  document.getElementById('statGroups').textContent=groups.length;
  document.getElementById('statFriends').textContent=friends.length;
}

// ═══ BORRAR MIS DATOS ════════════════════════════════════════════════════
function clearAll(){
  groups=[];friends=[];activity=[];profile={};
  ['vp_groups','vp_friends','vp_activity','vp_profile'].forEach(k=>localStorage.removeItem(k));
  renderGroupsList();renderFriends();renderActivity();loadProfile();updateStats();
  toast(t('cuenta.datos_borrados'),'s');
}

function cerrarModalBorrarDatos() {
  document.getElementById('modal-borrar-datos').style.display = 'none';
  document.body.style.overflow = '';
}

// ── Borrar datos / eliminar cuenta ───────────────────────────────
// 1. Se consulta al servidor qué pasaría.
// 2. Si hay saldos pendientes en grupos compartidos → modal con la lista (no se puede continuar).
// 3. Si no → modal de confirmación que explica exactamente qué se borra.
async function abrirBorrado(tipo) {
  let plan;
  try {
    const res = await fetch(`${API_BASE}/api/v1/users/me/borrado`, {
      headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
    });
    if (!res.ok) throw new Error();
    plan = await res.json();
  } catch (_) {
    toast(t('cuenta.necesitas_conexion_a_internet_para_h'), 'e');
    return;
  }
  if (plan.pendientes && plan.pendientes.length) {
    mostrarModalPendientes(plan.pendientes, tipo);
    return;
  }
  const n = plan.grupos_a_borrar.length, m = plan.grupos_a_salir.length;
  const partes = [];
  if (n) partes.push(t('cuenta.se_borraran_que_solo_usas_tu_con_sus', { v1: n === 1 ? t('cuenta.el_grupo') : t('cuenta.n_grupos', { n }) }));
  if (m) partes.push(t('cuenta.saldras_de_tus_gastos_pasados_seguir', { v1: m === 1 ? t('cuenta.1_grupo_compartido') : t('cuenta.grupos_compartidos', { m }) }));
  partes.push(t('cuenta.tambien_se_borraran_tus_amigos_y_tu'));
  if (tipo === 'cuenta') {
    document.getElementById('eliminar-cuenta-resumen').innerHTML =
      `${t('cuenta.se_eliminara_tu_cuenta_esta_accion_n', { v1: partes.join(' ') })}`;
    document.getElementById('modal-eliminar-cuenta').style.display = 'flex';
  } else {
    document.getElementById('borrar-datos-resumen').textContent = t('cuenta.esta_accion_no_se_puede_deshacer', { v1: partes.join(' ') });
    document.getElementById('modal-borrar-datos').style.display = 'flex';
  }
  document.body.style.overflow = 'hidden';
}

function mostrarModalPendientes(pendientes, tipo) {
  const accion = tipo === 'cuenta' ? t('cuenta.eliminar_tu_cuenta') : t('cuenta.borrar_tus_datos');
  document.getElementById('pendientes-titulo').textContent = t('cuenta.aun_no_puedes', { accion });
  document.getElementById('pendientes-intro').textContent =
    t('cuenta.tienes_dinero_pendiente_en_cuando_es', { v1: pendientes.length === 1 ? t('cuenta.este_grupo') : t('cuenta.estos_grupos'), accion });
  // Cada grupo es un botón que lleva a sus Cuentas finales
  document.getElementById('pendientes-lista').innerHTML = pendientes.map(p => {
    let estado;
    // Dos líneas: el nombre del grupo arriba (entero) y el estado debajo
    if (p.por_confirmar && Math.abs(p.balance) <= 0.05) {
      const c = p.por_confirmar;
      estado = `<span class="pd-estado u-c-gold-text">${icono('reloj',13)} ${c.importe
          ? t('cuenta.debe_confirmar_tu_pago_de', { para: escaparHtml(c.para), importe: formatAmountBase(c.importe) })
          : t('cuenta.debe_confirmar_tu_pago', { para: escaparHtml(c.para) })}`
        + (c.hasta ? ` ${t('cuenta.hasta_el', { fecha: fechaDiaMes(c.hasta) })}` : '') + `</span>`;
    } else estado = `<span class="pd-estado ${p.balance < 0 ? 'rojo' : 'verde'}">${p.balance < 0 ? t('comun.debes') : t('comun.te_deben')} ${formatAmountBase(Math.abs(p.balance))}</span>`;
    return `<button type="button" class="pd-fila" onclick="irACuentasDeGrupo(${Number(p.id)})" aria-label="${t('cuenta.ver_cuentas_de', { name: escaparHtml(p.name) })}">
      <span class="pd-texto"><span class="pd-nombre">${escaparHtml(p.name)}</span>${estado}</span><span class="pd-flecha" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg></span>
    </button>`;
  }).join('');
  document.getElementById('modal-pendientes').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
// Desde «Aún no puedes eliminar tu cuenta»: abre el grupo en Cuentas finales
async function irACuentasDeGrupo(id) {
  cerrarModalPendientes();
  const idx = groups.findIndex(g => String(g.id) === String(id));
  if (idx < 0) return;
  await openGroup(idx);
  setTimeout(() => irASeccion('sec5', toggleCuentasSection, 'cuentasSectionWrap'), 350);
}
function cerrarModalPendientes() {
  document.getElementById('modal-pendientes').style.display = 'none';
  document.body.style.overflow = '';
}

function resumenBorrado(r) {
  const p = [];
  if (r.grupos_borrados) p.push(t('cuenta.grupo_s_borrado_s', { grupos_borrados: r.grupos_borrados }));
  if (r.grupos_abandonados) p.push(t('cuenta.saliste_de_grupo_s', { grupos_abandonados: r.grupos_abandonados }));
  return p.length ? ` (${p.join(', ')})` : '';
}

async function ejecutarBorradoDatos() {
  cerrarModalBorrarDatos();
  try {
    const r = await vakaData.deleteAllData();
    clearAll();
    toast(t('cuenta.datos_borrados') + resumenBorrado(r), 's');
  } catch (err) {
    if (err.status === 409 && err.datos?.pendientes) { mostrarModalPendientes(err.datos.pendientes, 'datos'); return; }
    toast(t('cuenta.no_se_pudieron_borrar_los_datos_no_s'), 'e');
  }
}

async function ejecutarEliminarCuenta() {
  document.getElementById('modal-eliminar-cuenta').style.display = 'none';
  document.body.style.overflow = '';
  try {
    await vakaData.deleteAccount();
  } catch (err) {
    if (err.status === 409 && err.datos?.pendientes) { mostrarModalPendientes(err.datos.pendientes, 'cuenta'); return; }
    toast(t('cuenta.no_se_pudo_eliminar_la_cuenta_no_se'), 'e');
    return;
  }
  clearAll();
  { const _tema = localStorage.getItem('vp_tema'); localStorage.clear(); if (_tema) localStorage.setItem('vp_tema', _tema); }
  location.replace('login.html');
}

// ═══ FOTO DE PERFIL AMPLIADA ═════════════════════════════════════════
// Al tocar la foto de Cuenta (o la de un amigo en su ficha) se ve en grande, redonda
// y sobre el fondo difuminado, como en Instagram. Se cierra tocando en cualquier
// sitio, con atrás o con Escape.
function hacerAmpliable(img) {
  img.classList.add('ampliable');
  img.setAttribute('role', 'button');
  img.tabIndex = 0;
  img.setAttribute('aria-label', t('cuenta.ver_tu_foto_de_perfil_en_grande'));
  img.onclick = () => abrirFotoPerfil(img.src);
  img.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirFotoPerfil(img.src); } };
}
// Sin foto: tocar tu inicial la amplía (como con los amigos)
function hacerInicialAmpliable(ph) {
  ph.classList.add('ampliable');
  ph.setAttribute('role', 'button');
  ph.tabIndex = 0;
  ph.setAttribute('aria-label', t('cuenta.ver_tu_inicial_en_grande'));
  ph.onclick = () => abrirInicialAmpliada(profile.nombre || '?');
  ph.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ph.onclick(); } };
}
function abrirFotoPerfil(src) {
  if (!src) return;
  document.getElementById('fotoPerfilInicial').style.display = 'none';
  const img = document.getElementById('fotoPerfilGrande');
  img.style.display = ''; img.src = src;
  document.querySelector('#fotoPerfilModal .foto-perfil-caja').setAttribute('aria-label', t('cuenta.foto_en_grande'));
  document.getElementById('fotoPerfilModal').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
// Sin foto: se amplía la inicial, igual que una foto
function abrirInicialAmpliada(nombre) {
  const letra = String(nombre || '?').trim().charAt(0).toUpperCase() || '?';
  document.getElementById('fotoPerfilGrande').style.display = 'none';
  const ini = document.getElementById('fotoPerfilInicial');
  ini.textContent = letra; ini.style.display = 'flex';
  document.querySelector('#fotoPerfilModal .foto-perfil-caja').setAttribute('aria-label', t('cuenta.inicial_de', { nombre }));
  document.getElementById('fotoPerfilModal').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function cerrarFotoPerfil() {
  document.getElementById('fotoPerfilModal').style.display = 'none';
  // Si debajo sigue abierta la ficha de un amigo, la página sigue sin desplazarse
  const otraVentana = [...document.querySelectorAll('.modal-overlay')].some(m => m.id !== 'fotoPerfilModal' && getComputedStyle(m).display !== 'none');
  if (!otraVentana) document.body.style.overflow = '';
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.getElementById('fotoPerfilModal')?.style.display === 'flex') cerrarFotoPerfil();
});

// Foto de otra persona: se abre al momento con la pequeña y se cambia por la grande al llegar
async function abrirFotoDeCuenta(idUsuario, miniatura) {
  abrirFotoPerfil(miniatura);
  try {
    const r = await fetch(`${API_BASE}/api/v1/users/${encodeURIComponent(idUsuario)}/foto`, { headers: { 'Authorization': `Bearer ${vakaData.getToken()}` } });
    if (!r.ok) return;
    const { avatar } = await r.json();
    const grande = document.getElementById('fotoPerfilGrande');
    if (avatar && document.getElementById('fotoPerfilModal').style.display === 'flex') grande.src = avatar;
  } catch (_) {}
}

// ═══ MINIATURA DE TU FOTO ════════════════════════════════════════════
// Lo que ven tus grupos y amigos es una versión de 96 px (pesa ~5 KB), para que
// un grupo de muchas personas cargue rápido. La grande solo se pide al ampliarla.
function hacerMiniatura(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const lado = 96, c = document.createElement('canvas');
      c.width = lado; c.height = lado;
      const m = Math.min(img.width, img.height);            // recorte cuadrado centrado
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, lado, lado);
      resolve(c.toDataURL('image/jpeg', 0.75));
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}
// Fotos subidas antes de que existiera la miniatura: se hace una vez, al entrar
async function completarMiniatura() {
  if (!profile.avatar || profile.tiene_mini !== false) return;
  const mini = await hacerMiniatura(profile.avatar);
  if (!mini) return;
  try {
    const r = await fetch(`${API_BASE}/api/v1/users/me/avatar-mini`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${vakaData.getToken()}` },
      body: JSON.stringify({ mini }),
    });
    if (r.ok) profile.tiene_mini = true;
  } catch (_) {}
}

// ═══ QUITAR TU FOTO ══════════════════════════════════════════════════
function pintarAvisoFoto() {
  const aviso = document.getElementById('avisoFotoPerfil');
  if (aviso) aviso.style.display = profile.avatar ? '' : 'none';
}
async function quitarFotoPerfil() {
  const btn = document.getElementById('btnQuitarFoto');
  const listo = bloquearBoton(btn, 'Quitando…');
  if (!listo) return;
  try {
    const r = await fetch(`${API_BASE}/api/v1/users/me/avatar`, { method: 'DELETE', headers: { 'Authorization': `Bearer ${vakaData.getToken()}` } });
    if (!r.ok) throw new Error(t('cuenta.no_se_pudo_quitar_la_foto'));
    profile.avatar = null; profile.tiene_mini = false;
    await vakaData.saveProfile(profile);
    loadProfile();
    toast(t('cuenta.foto_quitada'), 's');
  } catch (e) { toast(textoError(e, t('cuenta.no_se_pudo_quitar_la_foto_2')), 'e'); }
  finally { listo(); }
}

// Al abrir la Política o los Términos desde Cuenta, al volver se regresa a Cuenta
function recordarVolverACuenta() {
  try { sessionStorage.setItem('vp_volver_a', 'page-cuenta'); } catch (_) {}
}

// Pie de Cuenta: qué versión de la app tiene cada uno («VakaPay · versión 1.1 (2)»).
// El número entre paréntesis es el de APP_VERSION_MINIMA en Vercel. La web
// siempre es la última, así que solo dice «versión web».
async function pintarVersionApp() {
  const el = document.getElementById('versionApp');
  const App = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins && Capacitor.Plugins.App;
  if (!el || !App || !App.getInfo) return;
  try {
    const info = await App.getInfo();
    if (info && info.version) el.textContent = t('cuenta.vakapay_version', { version: info.version, v1: info.build ? ` (${info.build})` : '' });
  } catch (_) { /* se queda el texto de la web */ }
}
pintarVersionApp();
