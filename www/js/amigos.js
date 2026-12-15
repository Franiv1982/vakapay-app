// public/js/amigos.js — Amigos: lista, ficha, contactos del móvil y deslizar para actualizar
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ AMIGOS ══════════════════════════════════════════════════════════════
function populateFriendGroupSelect(){
  const sel=document.getElementById('friendGroupLink');
  if(!sel)return;
  const prev=sel.value;
  sel.innerHTML=`<option value="">${t('amigos.sin_vincular')}</option>`+
    groups.map(g=>`<option value="${g.id}">${g.name}</option>`).join('');
  if(prev)sel.value=prev;
}
// ── Detección de contactos duplicados ────────────────────────────
// Mismo contacto si coincide el email, el teléfono (últimos 9 dígitos) o el nombre
// (sin distinguir mayúsculas ni espacios). Igual que en el servidor.
const _normEmail  = e => String(e || '').trim().toLowerCase();
const _normNombre = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();
const _normTel    = tx => { const d = String(tx || '').replace(/\D/g, ''); return d.length >= 6 ? d.slice(-9) : ''; };
function buscarAmigoDuplicado({ name, email, phone }, excluirIdx = null) {
  const em = _normEmail(email), tel = _normTel(phone), nom = _normNombre(name);
  for (let i = 0; i < friends.length; i++) {
    if (i === excluirIdx) continue;
    const f = friends[i];
    if (em && _normEmail(f.email) === em) return { amigo: f, motivo: 'email' };
    if (tel && _normTel(f.phone) === tel) return { amigo: f, motivo: 'teléfono' };
    if (nom && _normNombre(f.name) === nom) return { amigo: f, motivo: 'nombre' };
  }
  return null;
}

// Modal de la app que avisa de que el contacto o participante ya existe
function mostrarModalDuplicado({ titulo = t('amigos.contacto_duplicado'), nombre, motivo, valor }) {
  document.getElementById('dup-titulo').textContent = titulo;
  document.getElementById('dup-nombre').textContent = nombre || '';
  const det = motivo === 'email' ? t('amigos.coincide_el_email', { v1: valor ? ': ' + valor : '' })
            : motivo === 'teléfono' ? t('amigos.coincide_el_telefono', { v1: valor ? ': ' + valor : '' })
            : motivo === 'participante' ? t('amigos.ya_forma_parte_de_este_grupo')
            : t('amigos.ya_existe_con_el_mismo_nombre');
  document.getElementById('dup-motivo').textContent = det;
  document.getElementById('modal-duplicado').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function cerrarModalDuplicado() {
  document.getElementById('modal-duplicado').style.display = 'none';
  document.body.style.overflow = '';
}
const _valorDup = (dup, datos) => dup.motivo === 'email' ? datos.email : dup.motivo === 'teléfono' ? datos.phone : '';

async function addFriend(){
  const n=document.getElementById('friendName').value.trim();
  const last=document.getElementById('friendLastName').value.trim();
  const email=document.getElementById('friendEmail')?.value.trim()||'';
  const phone=document.getElementById('friendPhone')?.value.trim()||'';
  if(!n){toast(t('comun.escribe_un_nombre'),'e');return;}
  if(n.length>20){toast(t('comun.el_nombre_no_puede_superar_20_caract'),'e');return;}
  if(last.length>20){toast(t('amigos.el_apellido_no_puede_superar_20_cara'),'e');return;}
  const fullName=last?n+' '+last:n;
  const dup = buscarAmigoDuplicado({ name: fullName, email, phone });
  if (dup) { mostrarModalDuplicado({ titulo: t('amigos.este_amigo_ya_existe'), nombre: dup.amigo.name, motivo: dup.motivo, valor: _valorDup(dup, { email, phone }) }); return; }
  try {
    const friend = await vakaData.addFriend({name:fullName, email, phone});
    friends.push({...friend, name:fullName, email, phone, contact:email||phone, addedAt:new Date().toISOString()});
    await saveFriends();
    // «Vincular a un grupo»: se añade también como participante de ese grupo
    const gidSel = document.getElementById('friendGroupLink').value;
    const gSel = gidSel ? groups.find(x => String(x.id) === String(gidSel)) : null;
    let vinculado = false;
    if (gSel) {
      const res = await agregarAmigoAGrupo(gSel, fullName, { email, phone });
      vinculado = res.ok;
      if (!res.ok) toast(t('amigos.se_guardo_como_amigo_pero_no_se_pudo', { fullName, name: gSel.name, v1: res.error || t('amigos.intentalo_desde_el_grupo') }), 'e');
      await refrescarGruposYAmigos();
    }
    renderFriends();renderFriendPicker();updateStats();
    document.getElementById('friendName').value='';
    document.getElementById('friendLastName').value='';
    if(document.getElementById('friendEmail')) document.getElementById('friendEmail').value='';
    if(document.getElementById('friendPhone')) document.getElementById('friendPhone').value='';
    document.getElementById('friendGroupLink').value='';
    actualizarBotonLimpiarAmigo();
    if (!gSel) toast(t('amigos.anadido_como_amigo', { fullName }),'s');
    else if (vinculado) toast(t('amigos.anadido_como_amigo_y_a', { fullName, name: gSel.name }),'s');
    saveActivity();renderActivity();
  } catch(err) {
    // 409: el servidor detectó que ya existe (p. ej. añadido desde otro dispositivo o por invitación)
    if (err.status === 409) {
      friends = await vakaData.getFriends() || friends; renderFriends();
      const d = buscarAmigoDuplicado({ name: fullName, email, phone });
      mostrarModalDuplicado({ titulo: t('amigos.este_amigo_ya_existe'), nombre: d ? d.amigo.name : fullName, motivo: d ? d.motivo : 'nombre', valor: d ? _valorDup(d, { email, phone }) : '' });
    } else {
      toast(t('amigos.no_se_pudo_anadir_amigo'), 'e');
    }
    console.error(err);
  }
}

// Sección Amigos: rellena el formulario con un contacto de la agenda (solo en la app del móvil)
// ═══ FORMULARIO «AÑADIR AMIGO»: LIMPIAR ═══════════════════════════════
// «Limpiar» aparece cuando hay algo escrito (a mano o desde Contactos) y lo
// vacía. Al salir de la pantalla Amigos también se vacía (ver switchPage).
const CAMPOS_NUEVO_AMIGO = ['friendName', 'friendLastName', 'friendEmail', 'friendPhone', 'friendGroupLink'];
function actualizarBotonLimpiarAmigo() {
  const hay = CAMPOS_NUEVO_AMIGO.some(id => (document.getElementById(id)?.value || '').trim());
  const b = document.getElementById('btnLimpiarAmigo');
  if (b) b.style.display = hay ? '' : 'none';
}
function limpiarFormAmigo() {
  CAMPOS_NUEVO_AMIGO.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  actualizarBotonLimpiarAmigo();
}
document.addEventListener('DOMContentLoaded', () => {
  CAMPOS_NUEVO_AMIGO.forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.addEventListener('input', actualizarBotonLimpiarAmigo); el.addEventListener('change', actualizarBotonLimpiarAmigo); }
  });
});

async function rellenarAmigoDesdeContactos() {
  if (!window.Capacitor || !Capacitor.isNativePlatform() || !Capacitor.Plugins.Contacts) {
    toast(t('amigos.tu_navegador_no_permite_leer_los_con'), 'e'); return;
  }
  try {
    const { Contacts } = Capacitor.Plugins;
    const permiso = await Contacts.requestPermissions();
    if (permiso.contacts !== 'granted') { toast(t('comun.necesitas_dar_permiso_de_contactos'), 'e'); return; }
    const { contact: c } = await Contacts.pickContact({ projection: { name: true, phones: true, emails: true } });
    const nombre = (c.name?.given || '').trim(), apellido = (c.name?.family || '').trim();
    const completo = (c.name?.display || '').trim();
    const tel = c.phones?.[0]?.number || '', email = c.emails?.[0]?.address || '';
    if (!nombre && !completo) { toast(t('comun.el_contacto_no_tiene_nombre'), 'e'); return; }
    const dup = buscarAmigoDuplicado({ name: completo, email, phone: tel });
    if (dup) { mostrarModalDuplicado({ titulo: t('amigos.este_amigo_ya_existe'), nombre: dup.amigo.name, motivo: dup.motivo, valor: _valorDup(dup, { email, phone: tel }) }); return; }
    document.getElementById('friendName').value = (nombre || completo).slice(0, 20);
    document.getElementById('friendLastName').value = (nombre ? apellido : '').slice(0, 20);
    document.getElementById('friendEmail').value = email;
    document.getElementById('friendPhone').value = tel;
    actualizarBotonLimpiarAmigo();
    toast(t('amigos.contacto_cargado_revisa_los_datos_y'), 's');
  } catch (err) {
    if (/cancel/i.test(err?.message || '')) return;
    console.error('Error accediendo a contactos:', err);
    toast(t('comun.no_se_pudo_acceder_a_los_contactos'), 'e');
  }
}
(function () {
  const b = document.getElementById('btnAmigoContactos');
  if (b && window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()) b.style.display = 'flex';
})();

function renderFriends(){
  populateFriendGroupSelect();
  const el=document.getElementById('friendsList');
  if(friends.length===0&&cargandoInicial){el.innerHTML=skFilas(4,true);return;}
  if(friends.length===0){el.innerHTML=`<div class="no-items"><div class="ni"><svg class="u-c-text" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div><div>${t('amigos.sin_amigos_anadidos_aun')}</div></div>`;return;}
  el.innerHTML=friends.map((f,i)=>{
    const inGroups=groups.filter(g=>nombreDelAmigoEnGrupo(f, g)).map(g=>iconoTipo(g.type, 12)+' '+escaparHtml(g.name));
    const fotoAmigo=f.fotoCuenta||f.avatar;   // la de su cuenta manda
    const avatarContent=fotoAmigo
      ?`<img class="u-w-100p u-h-100p u-fit-cover u-r-50p" src="${fotoAmigo}" alt="">`
      :`<span class="u-fs-md u-fw-900 u-c-gold-text">${f.name[0].toUpperCase()}</span>`;
    return`<div class="friend-item">
      <button type="button" class="fi-av fi-av-boton" onclick="ampliarFotoAmigo(${i})" aria-label="${fotoAmigo ? t('amigos.ver_la_foto_de_en_grande', { name: escaparHtml(f.name) }) : t('amigos.ver_la_inicial_de_en_grande', { name: escaparHtml(f.name) })}">${avatarContent}</button>
      <div class="fi-info">
        <div class="fi-name">${f.name}</div>
        <div class="fi-sub">${[f.email,f.phone].filter(Boolean).join(' · ')||f.contact||t('amigos.sin_contacto')}</div>
        ${inGroups.length?`<div class="u-mt-4 u-d-flex u-wrap-wrap u-gap-4">${inGroups.map(g=>`<span class="u-bg-xbdf8a u-b-x1b470 u-r-lg u-p-1-8 u-fs-2xs u-c-gold-text u-fw-700">${g}</span>`).join('')}</div>`:''}
      </div>
      <div class="u-d-flex u-gap-6">
        <button class="btn btn-outline btn-sm" onclick="openFriendModal(${i})" title="${t('grupos.editar')}">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="btn btn-outline btn-sm u-c-danger u-bc-danger" onclick="confirmDeleteFriend(${i})" title="${t('grupos.eliminar')}">
          <svg class="u-c-danger" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
        </button>
      </div>
    </div>`;
  }).join('');
}

// Cómo aparece un amigo en un grupo: si tiene cuenta, se le busca por su cuenta
// (en el grupo sale con su propio nombre, que puede no ser el de tu agenda);
// si no, por el nombre. Devuelve el nombre en el grupo o null si no está.
function nombreDelAmigoEnGrupo(f, g) {
  if (f.cuentaId && g.memberIds) {
    const n = Object.keys(g.memberIds).find(k => String(g.memberIds[k]) === String(f.cuentaId));
    if (n) return n;
  }
  return Object.prototype.hasOwnProperty.call(g.members || {}, f.name) ? f.name : null;
}

// ═══ EDITAR AMIGO ════════════════════════════════════════════════════════
let editingFriendIdx = null;

function openFriendModal(idx){
  editingFriendIdx=idx;
  const f=friends[idx];
  const parts=f.name.split(' ');
  document.getElementById('editFriendName').value=parts[0]||'';
  document.getElementById('editFriendLastName').value=parts.slice(1).join(' ')||'';
  document.getElementById('editFriendEmail').value=f.email||f.contact||'';
  document.getElementById('editFriendPhone').value=f.phone||'';
  document.getElementById('friendModalTitle').innerHTML=`<svg class="u-va-middle u-mr-6" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>${t('amigos.editar')} `+f.name;
  const av=document.getElementById('friendModalAvatar');
  const fotoAmigo=f.fotoCuenta||f.avatar;   // la de su cuenta manda
  av.innerHTML=fotoAmigo?`<img class="u-w-100p u-h-100p u-fit-cover" src="${fotoAmigo}" alt="">`:escaparHtml(f.name[0].toUpperCase());
  av.dataset.cuenta=f.fotoCuenta&&f.cuentaId?f.cuentaId:'';
  // Si usa la foto de su cuenta, no se cambia desde aquí: el lápiz se oculta
  av.nextElementSibling.style.display=av.dataset.cuenta?'none':'';
  rotularFotoAmigo();
  // Con cuenta en VakaPay: el nombre es solo de tu agenda y el email y el teléfono,
  // que lo vinculan con su cuenta, no se cambian aquí
  const conCuenta=!!f.tieneCuenta;
  document.getElementById('friendCuentaAviso').style.display=conCuenta?'':'none';
  ['editFriendEmail','editFriendPhone'].forEach(id=>{const c=document.getElementById(id);c.readOnly=conCuenta;c.setAttribute('aria-readonly',conCuenta?'true':'false');});
  const gc=document.getElementById('editFriendGroups');
  if(groups.length===0){gc.innerHTML=`<span class="u-c-muted u-fs-sm">${t('amigos.no_hay_grupos_creados_aun')}</span>`;}
  else{gc.innerHTML=groups.map((g,gi)=>{
    const inGroup=!!nombreDelAmigoEnGrupo(f, g);
    return`<div class="modal-chip ${inGroup?'sel':''}" role="button" tabindex="0" aria-pressed="${inGroup}" data-gidx="${gi}" data-estaba="${inGroup?1:0}" onclick="toggleFriendGroupChip(this)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();toggleFriendGroupChip(this);}">`+
      `<span class="u-fs-md">${iconoTipo(g.type, 14)}</span>${g.name}</div>`;
  }).join('');}
  document.getElementById('friendModal').style.display = '';
  document.getElementById('friendModal').classList.add('open');
  document.body.style.overflow='hidden';
}
let guardandoAmigo = false;   // mientras se guarda, la ficha no se cierra ni se toca
function closeFriendModal(){
  if (guardandoAmigo) return;
  // Lo que no se guardó (foto nueva o «Quitar foto») se descarta al cerrar
  const f = friends[editingFriendIdx];
  if (f) { delete f._tmpAvatar; delete f._quitarAvatar; }
  document.getElementById('friendModal').classList.remove('open');
  document.body.style.overflow='';
  editingFriendIdx=null;
}
// Añade un amigo como participante de un grupo en el servidor (lo ven todos los miembros)
async function agregarAmigoAGrupo(g, nombre, { email = '', phone = '' } = {}) {
  if (Object.keys(g.members || {}).some(m => _normNombre(m) === _normNombre(nombre))) return { ok: true, yaEstaba: true };
  const r = await fetch(`${API_BASE}/api/v1/groups/${g.id}/members`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${vakaData.getToken()}` },
    body: JSON.stringify({ display_name: nombre, email, phone })
  });
  if (!r.ok) { const d = await r.json().catch(() => ({})); return { ok: false, error: d.error }; }
  g.members[nombre] = 0;
  return { ok: true };
}
// ─── DESLIZAR HACIA ABAJO PARA ACTUALIZAR ───────────────────────────
// Con la pantalla arriba del todo, arrastrar hacia abajo y soltar vuelve a
// pedir los datos al servidor: el grupo abierto o, si no hay ninguno, la
// lista de grupos, amigos y actividad. No actúa con una ventana abierta ni
// en el chat (que se actualiza solo).
(function () {
  const UMBRAL = 70, MAX = 110;
  let y0 = null, x0 = 0, tirando = false, dist = 0, ocupado = false;
  const ind = () => document.getElementById('ptr');
  const hayVentanaAbierta = () => {
    if (document.body.style.overflow === 'hidden') return true;                 // las ventanas bloquean el scroll
    const chat = document.getElementById('page-chat');
    if (chat && getComputedStyle(chat).display !== 'none') return true;
    return [...document.querySelectorAll('.modal-overlay')].some(m => getComputedStyle(m).display !== 'none');
  };
  // ¿El dedo está sobre algo con su propio scroll que no está arriba del todo?
  const dentroDeScroll = el => {
    for (; el && el !== document.body; el = el.parentElement) {
      if (el.scrollTop > 0) return true;
      if (el.classList && el.classList.contains('zoom-area')) return true;
    }
    return false;
  };
  const pintar = d => {
    const p = ind(); if (!p) return;
    const prog = Math.min(d / UMBRAL, 1);
    p.style.transform = `translateY(${d - 50}px)`;
    p.style.opacity = String(Math.min(1, d / 40));
    p.querySelector('svg').style.transform = `rotate(${prog * 270}deg)`;
    p.classList.toggle('listo', d >= UMBRAL);
  };
  const esconder = () => {
    const p = ind(); if (!p) return;
    p.classList.add('vuelve'); p.classList.remove('cargando', 'listo');
    p.style.transform = 'translateY(-60px)'; p.style.opacity = '0';
    setTimeout(() => p.classList.remove('vuelve'), 260);
  };
  document.addEventListener('touchstart', e => {
    y0 = null; tirando = false; dist = 0;
    if (ocupado || e.touches.length !== 1) return;
    if ((document.scrollingElement || document.documentElement).scrollTop > 0) return;
    if (hayVentanaAbierta() || dentroDeScroll(e.target)) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0, dx = Math.abs(e.touches[0].clientX - x0);
    if (!tirando) {
      if (dy < 10) { if (dy < 0 || dx > 10) y0 = null; return; }   // hacia arriba o de lado: no es este gesto
      if (dx > dy) { y0 = null; return; }
      tirando = true;
    }
    if ((document.scrollingElement || document.documentElement).scrollTop > 0) { y0 = null; esconder(); return; }
    dist = Math.min(MAX, (dy - 10) * 0.5);
    pintar(dist);
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (y0 === null || !tirando) { y0 = null; return; }
    y0 = null; tirando = false;
    if (dist < UMBRAL) { esconder(); return; }
    const p = ind();
    p.classList.add('vuelve', 'cargando'); p.style.transform = 'translateY(14px)'; p.style.opacity = '1';
    ocupado = true;
    try { await actualizarDesdeServidor(); }
    finally { ocupado = false; esconder(); }
  });
  document.addEventListener('touchcancel', () => { if (tirando) esconder(); y0 = null; tirando = false; });
})();

async function actualizarDesdeServidor() {
  if (!navigator.onLine) { toast(t('amigos.sin_conexion_intentalo_cuando_vuelva'), 'e'); return; }
  const pagina = document.querySelector('.page.active')?.id;
  const g = currentGroupIdx !== null ? groups[currentGroupIdx] : null;
  if (g && g.id && (pagina === 'page-detalle' || pagina === 'page-gasto')) {
    const ok = await recargarGrupoDelServidor(g);
    if (ok === false) { toast(t('amigos.no_se_pudo_actualizar_revisa_tu_cone'), 'e'); return; }
    refrescarActividad();
  } else {
    await refrescarGruposYAmigos();
  }
  toast(t('amigos.actualizado'), 's');
}

async function refrescarGruposYAmigos() {
  // El grupo abierto se sigue por su id: si llega la lista con otro orden (o sin él), no se confunde
  const abierto = typeof currentGroupIdx === 'number' && currentGroupIdx >= 0 && groups[currentGroupIdx] ? groups[currentGroupIdx].id : null;
  try { groups = await vakaData.getGroups() || groups; } catch (_) {}
  try { friends = await vakaData.getFriends() || friends; } catch (_) {}
  if (abierto != null) {
    const i = groups.findIndex(g => g.id === abierto);
    if (i >= 0) currentGroupIdx = i;
    else if (document.getElementById('page-detalle')?.classList.contains('active')) {
      // Otra persona eliminó el grupo que estaba abierto (o te sacaron de él)
      goBack();
      toast(t('amigos.grupo_ya_no_existe'), 'i');
    }
  }
  renderGroupsList(); renderFriends(); renderFriendPicker(); populateFriendGroupSelect(); updateStats();
  if (currentGroupIdx !== null && groups[currentGroupIdx]) renderAll();
  refrescarActividad();
}

// Lo que cambian los demás (un grupo eliminado, un amigo que entra en un grupo…) se trae
// al volver a la app o a Amigos. No mientras hay una ventana abierta (se estaría editando
// algo) y como mucho una vez cada 20 s.
let _ultimoRefresco = 0;
function refrescarSiProcede() {
  if (typeof cargandoInicial !== 'undefined' && cargandoInicial) return;
  if (document.querySelector('.modal-overlay.open') || Date.now() - _ultimoRefresco < 20000) return;
  if (!navigator.onLine || !vakaData.getToken()) return;
  _ultimoRefresco = Date.now();
  refrescarGruposYAmigos();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refrescarSiProcede(); });

// Ficha del amigo → «Grupos vinculados»: marcar o desmarcar grupos.
// No se guarda nada al tocar: los cambios se aplican al pulsar «Guardar».
// Lo que no se puede hacer (quitarle de un grupo donde tiene gastos o donde está
// con su cuenta) se avisa al momento y el grupo sigue marcado.
function toggleFriendGroupChip(el) {
  const f = friends[editingFriendIdx];
  if (!f) return;
  const g = groups[parseInt(el.dataset.gidx)];
  if (el.classList.contains('sel') && el.dataset.estaba === '1') {
    const enGrupo = nombreDelAmigoEnGrupo(f, g) || f.name;
    if (g.expenses.some(e => (e.payer || e.payer_name) === enGrupo || (e.involved || []).includes(enGrupo))) {
      toast(t('amigos.tiene_gastos_en_no_se_puede_quitar_d', { name: f.name, v1: g.name }), 'e'); return;
    }
    if (g.memberIds && g.memberIds[enGrupo]) {
      toast(t('amigos.esta_en_con_su_cuenta_no_se_puede_qu', { name: f.name, v1: g.name }), 'e'); return;
    }
  }
  const sel = el.classList.toggle('sel');
  el.setAttribute('aria-pressed', sel ? 'true' : 'false');
}

// Aplica en el servidor los grupos marcados o desmarcados en la ficha.
// Devuelve { hechos: ['añadido a «X»', …], fallos: ['«Y»: motivo', …] }
async function aplicarGruposDelAmigo(f) {
  const hechos = [], fallos = [];
  for (const el of document.querySelectorAll('#editFriendGroups .modal-chip')) {
    const estaba = el.dataset.estaba === '1', ahora = el.classList.contains('sel');
    if (estaba === ahora) continue;
    const g = groups[parseInt(el.dataset.gidx)];
    try {
      if (ahora) {
        const res = await agregarAmigoAGrupo(g, f.name, { email: f.email || '', phone: f.phone || '' });
        if (res.ok) { hechos.push(t('amigos.anadido_a', { name: g.name })); el.dataset.estaba = '1'; }
        else fallos.push(`«${g.name}»: ${res.error || t('amigos.no_se_pudo_anadir')}`);
      } else {
        const r = await fetch(`${API_BASE}/api/v1/groups/${g.id}/members/${encodeURIComponent(f.name)}`, {
          method: 'DELETE', headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
        });
        if (r.ok) { delete g.members[f.name]; hechos.push(t('amigos.quitado_de', { name: g.name })); el.dataset.estaba = '0'; }
        else fallos.push(t('amigos.solo_quien_creo_el_grupo_puede_quita', { name: g.name }));
      }
    } catch (_) {
      fallos.push(t('amigos.sin_conexion', { name: g.name }));
    }
  }
  return { hechos, fallos };
}
function handleFriendAvatarChange(ev){
  const file=ev.target.files[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=function(e){
    // Se reduce a 256 px para que ocupe poco al guardarla en la base de datos
    const img=new Image();
    img.onload=function(){
      const max=256, scale=Math.min(1,max/Math.max(img.width,img.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
      const data=canvas.toDataURL('image/jpeg',0.8);
      document.getElementById('friendModalAvatar').innerHTML=`<img class="u-w-100p u-h-100p u-fit-cover" src="${data}" alt="">`;
      rotularFotoAmigo();
      if(editingFriendIdx!==null){friends[editingFriendIdx]._tmpAvatar=data;delete friends[editingFriendIdx]._quitarAvatar;}
    };
    img.src=e.target.result;
  };
  reader.readAsDataURL(file);
}
async function saveEditFriend(){
  if(editingFriendIdx===null||guardandoAmigo)return;
  const idx=editingFriendIdx;
  const f=friends[idx];
  const firstName=document.getElementById('editFriendName').value.trim();
  const lastName=document.getElementById('editFriendLastName').value.trim();
  const email=document.getElementById('editFriendEmail').value.trim();
  const phone=document.getElementById('editFriendPhone').value.trim();
  if(!firstName){toast(t('amigos.el_nombre_no_puede_estar_vacio'),'e');return;}
  if(firstName.length>20){toast(t('comun.el_nombre_no_puede_superar_20_caract'),'e');return;}
  if(lastName.length>20){toast(t('amigos.el_apellido_no_puede_superar_20_cara'),'e');return;}
  const newName=lastName?firstName+' '+lastName:firstName;
  const dupEdit = buscarAmigoDuplicado({ name: newName, email, phone }, idx);
  if (dupEdit) { mostrarModalDuplicado({ titulo: t('amigos.ya_tienes_este_contacto'), nombre: dupEdit.amigo.name, motivo: dupEdit.motivo, valor: _valorDup(dupEdit, { email, phone }) }); return; }

  // Mientras se guarda: «Guardando…», la ficha entera quieta y sin poder cerrarla
  const soltarBoton = bloquearBoton(document.getElementById('btnGuardarAmigo'), t('comun.guardando'));
  if (!soltarBoton) return;
  const soltarFicha = bloquearZona(document.querySelector('#friendModal .modal-sheet'));
  guardandoAmigo = true;
  let grupos = { hechos: [], fallos: [] }, guardado = false;
  try {
    // 1. Grupos marcados o desmarcados (con el nombre de antes, que es el que tiene en ellos)
    grupos = await aplicarGruposDelAmigo(f);
    // 2. Datos del amigo
    const cambiosAmigo = { name: newName, email, phone };
    if (f._quitarAvatar) cambiosAmigo.avatar_url = null;            // «Quitar foto»
    else if (f._tmpAvatar) cambiosAmigo.avatar_url = f._tmpAvatar;  // la foto nueva también se guarda en el servidor
    if (f.id) await vakaData.updateFriend(f.id, cambiosAmigo);
    guardado = true;
  } catch (err) {
    toast(textoError(err, t('amigos.no_se_pudieron_guardar_los_datos_del')), 'e');
  } finally {
    guardandoAmigo = false;
    soltarFicha();
    soltarBoton();
  }
  if (grupos.hechos.length || grupos.fallos.length) await refrescarGruposYAmigos();
  if (!guardado) return;   // la ficha sigue abierta para reintentar

  // El nombre en tu agenda es solo tuyo: no cambia cómo aparece en los grupos
  // (ahí lo cambia quien creó el grupo, o él mismo si tiene cuenta)
  const nuevaFoto = f._quitarAvatar ? null : (f._tmpAvatar || f.avatar || null);
  const actual = friends.findIndex(x => x.id === f.id);
  const i = actual >= 0 ? actual : idx;
  friends[i]={...friends[i],name:newName,email,phone,contact:email||phone||'',avatar:nuevaFoto};
  delete friends[i]._tmpAvatar; delete friends[i]._quitarAvatar;
  saveFriends();logActivity('amigo.actualizado', { nombre: newName });saveActivity();renderActivity();
  closeFriendModal();renderFriends();renderFriendPicker();updateStats();
  // Un solo aviso con todo lo que se hizo; si algo no se pudo, se dice
  const resumen = [t('amigos.amigo_actualizado'), ...grupos.hechos].join(' · ');
  if (grupos.fallos.length) toast(t('amigos.no_se_pudo', { resumen, v1: grupos.fallos.join('; ') }), 'e');
  else toast(resumen, 's');
}

// ─── MODAL BORRAR AMIGO ──────────────────────────────────────────
let amigoABorrarIdx = null;

function openDeleteFriendModal(idx) {
  const f = friends[idx];
  if (!f) return;
  amigoABorrarIdx = idx;

  const inGroups = groups.filter(g => Object.prototype.hasOwnProperty.call(g.members, f.name)).map(g => g.name);

  document.getElementById('del-amigo-avatar').textContent = f.name[0].toUpperCase();
  document.getElementById('del-amigo-name').textContent = f.name;
  document.getElementById('del-amigo-contact').textContent = f.email || f.phone || f.contact || t('amigos.sin_contacto');
  document.getElementById('del-amigo-groups').textContent = inGroups.length ? inGroups.join(', ') : t('amigos.sin_grupos_vinculados');

  document.getElementById('modal-borrar-amigo').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function cerrarModalBorrarAmigo() {
  document.getElementById('modal-borrar-amigo').style.display = 'none';
  document.body.style.overflow = '';
  amigoABorrarIdx = null;
}

async function ejecutarBorradoAmigo() {
  const idx = amigoABorrarIdx;
  if (idx === null) return;
  const friend = friends[idx];
  const name = friend.name;

  try {
    const res = await fetch(`${API_BASE}/api/v1/friends/${friend.id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
    });
    if (!res.ok && res.status !== 404) {
      toast(t('amigos.no_se_pudo_eliminar_el_amigo'), 'e');
      return;
    }
  } catch(err) {
    console.error('Error borrando amigo:', err);
    toast(t('amigos.no_se_pudo_eliminar_el_amigo'), 'e');
    return;
  }

  friends.splice(idx, 1);
  await saveFriends();
  renderFriends();
  renderFriendPicker();
  updateStats();
  cerrarModalBorrarAmigo();
  closeFriendModal();
  toast(t('amigos.eliminado', { name }), 's');
  refrescarActividad();
}

function confirmDeleteFriend(idx) {
  if (idx !== undefined) {
    openDeleteFriendModal(idx);
  } else if (editingFriendIdx !== null) {
    openDeleteFriendModal(editingFriendIdx);
  }
}

// ═══ FOTO DEL AMIGO EN SU FICHA ══════════════════════════════════════
// Con foto: tocarla la muestra en grande (como la tuya en Cuenta).
// Sin foto: tocarla abre la elección de imagen. El lápiz siempre cambia la foto.
// Desde la lista: tocar la foto del amigo la amplía (la de su cuenta se pide en grande)
function ampliarFotoAmigo(i) {
  const f = friends[i]; if (!f) return;
  if (f.fotoCuenta && f.cuentaId) abrirFotoDeCuenta(f.cuentaId, f.fotoCuenta);
  else if (f.avatar) abrirFotoPerfil(f.avatar);
  else abrirInicialAmpliada(f.name);
}
function tocarFotoAmigo() {
  const av = document.getElementById('friendModalAvatar');
  const img = av.querySelector('img');
  if (!img) { abrirInicialAmpliada(document.getElementById('editFriendName').value || av.textContent); return; }   // la foto se añade con el lápiz
  if (av.dataset.cuenta) abrirFotoDeCuenta(av.dataset.cuenta, img.src);
  else abrirFotoPerfil(img.src);
}
function rotularFotoAmigo() {
  const av = document.getElementById('friendModalAvatar');
  const conFoto = !!av.querySelector('img');
  av.setAttribute('aria-label', conFoto ? t('amigos.ver_la_foto_en_grande') : t('amigos.ver_la_inicial_en_grande'));
  av.style.cursor = 'zoom-in';
  // «Quitar foto»: solo la que le pusiste tú (la de su cuenta solo la quita él)
  const quitar = document.getElementById('btnQuitarFotoAmigo');
  if (quitar) quitar.style.display = conFoto && !av.dataset.cuenta ? '' : 'none';
  const pista = document.getElementById('friendFotoPista');
  if (pista) pista.textContent = av.dataset.cuenta ? t('amigos.foto_de_su_perfil_toca_para_ampliar')
    : conFoto ? t('amigos.toca_para_ampliar_el_lapiz_la_cambia') : t('amigos.anade_una_foto_con_el_lapiz');
}

// Quita la foto que le pusiste al amigo; se guarda al pulsar «Guardar»
function quitarFotoAmigo() {
  const f = friends[editingFriendIdx]; if (!f) return;
  f._quitarAvatar = true; delete f._tmpAvatar;
  const av = document.getElementById('friendModalAvatar');
  av.textContent = String(f.name || '?')[0].toUpperCase();
  rotularFotoAmigo();
  anunciar(t('amigos.foto_quitada_pulsa_guardar_para_conf'));
}
