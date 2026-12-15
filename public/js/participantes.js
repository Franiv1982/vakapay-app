// public/js/participantes.js — Participantes de un grupo
// (antes dentro de index.html; el orden de carga está en index.html)

async function addMember() {
  if (currentGroupIdx === null) { toast(t('comun.abre_un_grupo_primero'), 'e'); return; }
  const inp = document.getElementById('memberName');
  const n = inp.value.trim();
  if (!n) { toast(t('comun.escribe_un_nombre'), 'e'); return; }
  if (n.length > 20) { toast(t('comun.el_nombre_no_puede_superar_20_caract'), 'e'); return; }
  const g = groups[currentGroupIdx];
  const yaEsta = Object.keys(g.members).find(m => _normNombre(m) === _normNombre(n));
  if (yaEsta) { mostrarModalDuplicado({ titulo: t('participantes.participante_repetido'), nombre: yaEsta, motivo: 'participante' }); return; }

  // Si el nombre viene de la agenda, se guardan también su teléfono y email
  const contacto = (_contactoParticipante && _normNombre(_contactoParticipante.name) === _normNombre(n)) ? _contactoParticipante : null;
  _contactoParticipante = null;
  const eraAmigo = !!buscarAmigoDuplicado({ name: n, email: contacto?.email, phone: contacto?.phone });

  // 1. Añadimos al grupo
  g.members[n] = 0; 

  // 2. Sincronización backend (el servidor lo guarda también en Amigos, sin duplicar)
  try {
    await fetch(`${API_BASE}/api/v1/groups/${g.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${vakaData.getToken()}` },
      body: JSON.stringify({ display_name: n, email: contacto?.email || '', phone: contacto?.phone || '' })
    });
  } catch(err) { console.error('Error añadiendo miembro:', err); }

  // 3. Lista de amigos actualizada desde el servidor
  try { friends = await vakaData.getFriends() || friends; renderFriends(); renderFriendPicker(); updateStats(); } catch (_) {}
  toast(eraAmigo ? t('participantes.anadido', { n }) : t('participantes.anadido_al_grupo_y_a_tus_amigos', { n }), 's');
  refrescarActividad();

  // 4. Refresco final
  inp.value = '';
  groups = await vakaData.getGroups() || [];
  renderAll();
  renderFriendPicker();
 
  saveActivity(); 
  renderActivity();
}

async function removeMember(n) {
  let g = groups[currentGroupIdx];
  // Saldo actualizado del servidor: si alguien acaba de pagar, que cuente
  if (g.id) { await recargarGrupoDelServidor(g); g = groups[currentGroupIdx]; }
  updateBalances();
  const getInvolved = e => e.involved || (e.splits ? e.splits.map(s => s.member_name) : []);
  const count = (g.expenses || []).filter(e => (e.payer || e.payer_name) === n || getInvolved(e).includes(n)).length;
  const saldo = Number(g.members[n]) || 0;
  const pagoSinConfirmar = (g.expenses || []).find(e => e.es_pago && e.por_confirmar && e.payer === n);
  const pendiente = Math.abs(saldo) > 0.05 || !!pagoSinConfirmar;   // mismo margen de redondeo que en Cuentas finales

  document.getElementById('del-miembro-avatar').textContent = n[0].toUpperCase();
  document.getElementById('del-miembro-name').textContent = n;
  document.getElementById('del-miembro-titulo').textContent = pendiente ? t('participantes.aun_no_se_puede_eliminar') : t('participantes.eliminar_participante');
  document.getElementById('del-miembro-si').style.display = pendiente ? 'none' : '';
  // Si no se puede eliminar, «Entendido» es la única acción (principal); si se puede, «No, volver» es la opción segura (borde)
  const volver = document.getElementById('del-miembro-volver');
  if (!volver.dataset.html) volver.dataset.html = volver.innerHTML;
  volver.className = pendiente ? 'btn btn-gold' : 'btn btn-outline';
  if (pendiente) volver.textContent = t('comun.entendido'); else volver.innerHTML = volver.dataset.html;
  const info = document.getElementById('del-miembro-info');
  info.innerHTML = '';
  const linea = (tx, ic, color) => { const sp = document.createElement('span'); if (ic) { const i = document.createElement('span'); i.innerHTML = icono(ic, 14) + ' '; if (color) i.style.color = color; sp.appendChild(i); } sp.appendChild(document.createTextNode(tx)); info.appendChild(sp); };

  if (pendiente && Math.abs(saldo) <= 0.05) {
    // Saldo a cero, pero con un pago que quien cobra aún no ha confirmado
    const para = (pagoSinConfirmar.involved || [])[0] || '';
    document.getElementById('del-miembro-msg').textContent =
      t('participantes.el_pago_de_de_a_esta_pendiente_de_qu', { n, v1: formatAmountBase(Number(pagoSinConfirmar.baseAmt) || 0), para });
    linea(t('participantes.podras_eliminarlo_cuando_lo_confirme', { para, v1: fechaDiaMes(pagoSinConfirmar.pago_confirmar_antes) }), 'reloj', 'var(--gold)');
  } else if (pendiente) {
    // Con saldo pendiente se perdería la deuda: primero hay que saldarla
    const importe = formatAmountBase(Math.abs(saldo));
    document.getElementById('del-miembro-msg').textContent = saldo < 0
      ? t('participantes.todavia_debe_si_lo_eliminas_esa_deud', { n, importe })
      : t('participantes.a_todavia_le_deben_si_lo_eliminas_es', { n, importe });
    linea(saldo < 0 ? t('participantes.debe', { importe }) : t('participantes.le_deben', { importe }), 'punto', saldo < 0 ? 'var(--danger)' : 'var(--success)');
    linea(t('participantes.primero_registrad_el_pago_en_cuentas'), 'billete', 'var(--gold)');
  } else {
    document.getElementById('del-miembro-msg').textContent = t('participantes.esta_accion_no_se_puede_deshacer');
    if (count) {
      linea(t('participantes.gasto_con_su_nombre_se_mantienen_en', { count, v1: count !== 1 ? 's' : '' }), 'ticket', 'var(--gold)');
      linea(t('participantes.sus_cuentas_estan_saldadas_los_saldo'), 'ok', 'var(--success)');
    } else {
      linea(t('participantes.el_participante_sera_eliminado_del_g'), 'alerta', 'var(--gold)');
    }
  }
  document.getElementById('modal-borrar-miembro').style.display = 'flex';
  document.body.style.overflow = 'hidden';
  window._miembroABorrar = pendiente ? null : n;
}

function cerrarModalBorrarMiembro() {
  document.getElementById('modal-borrar-miembro').style.display = 'none';
  document.body.style.overflow = '';
  window._miembroABorrar = null;
}

async function ejecutarBorradoMiembro() {
  const n = window._miembroABorrar;
  if (!n) return;
  const g = groups[currentGroupIdx];
  try {
    const res = await fetch(`${API_BASE}/api/v1/groups/${g.id}/members/${encodeURIComponent(n)}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      toast(d.error || t('participantes.no_se_pudo_eliminar_el_participante'), 'e');
      cerrarModalBorrarMiembro();
      return;
    }
  } catch (err) { console.error('Error eliminando miembro:', err); toast(t('comun.sin_conexion_intentalo_de_nuevo'), 'e'); return; }
  cerrarModalBorrarMiembro();
  // Los gastos se quedan como estaban: se recarga el grupo tal y como lo tiene el servidor
  delete g.members[n];
  await recargarGrupoDelServidor(groups[currentGroupIdx]);
  toast(t('participantes.eliminado_del_grupo', { n }), 's');
  refrescarActividad();
}
function updateSelectAllBtn(){
  const chips=document.querySelectorAll('#involvedChips .chip');
  const allSel=[...chips].every(c=>c.classList.contains('sel'));
  const btn=document.getElementById('btnSelectAll');
  if(btn) btn.innerHTML=allSel?icono('casilla',13)+t('comun.ninguno'):icono('casillaOk',13)+t('comun.todos');
}
function toggleSelectAll(){
  const chips=document.querySelectorAll('#involvedChips .chip');
  const allSel=[...chips].every(c=>c.classList.contains('sel'));
  chips.forEach(c=>c.classList.toggle('sel',!allSel));
  document.getElementById('btnSelectAll').innerHTML=allSel?icono('casillaOk',13)+t('comun.todos'):icono('casilla',13)+t('comun.ninguno');
}
function renderFriendPicker() {
  const el = document.getElementById('friendPickerChips');
  if (!el) return;

  const g = currentGroupIdx !== null ? groups[currentGroupIdx] : null;
  const myName = (profile && profile.nombre) ? profile.nombre.trim() : null;

  // 1. Amigos (Excluyéndote a ti mismo)
  const friendNames = friends
    .map(f => f.name)
    .filter(name => name !== myName);

  // 2. Otros miembros del grupo (los que no son tus amigos "registrados" o tú mismo)
  const groupMembers = g ? Object.keys(g.members).filter(m => m !== myName && !friendNames.includes(m)) : [];
  
  const allPossibleParticipants = [...friendNames, ...groupMembers];

  if (allPossibleParticipants.length === 0) {
    el.innerHTML = `<span class="u-c-muted u-fs-sm">${t('participantes.no_hay_contactos_disponibles')}</span>`;
    return;
  }

  el.innerHTML = allPossibleParticipants.map(name => {
    const inGroup = g && Object.prototype.hasOwnProperty.call(g.members, name);
    
    return `<div class="chip friend-pick ${inGroup ? 'sel' : ''}" data-name="${name}" onclick="toggleFriendInGroup('${name}',this)">
      ${htmlAvatar(name)}${name}
      ${inGroup ? '<span class="u-c-gold-text u-d-flex">'+icono('check',15)+'</span>' : '<span class="u-c-muted u-fs-sm">+</span>'}
    </div>`;
  }).join('');
}
async function toggleFriendInGroup(name, el) {
  if (currentGroupIdx === null) return;
  const g = groups[currentGroupIdx];
  const token = vakaData.getToken();

  if (Object.prototype.hasOwnProperty.call(g.members, name)) {
    // 1. Lógica para QUITAR
    if (g.expenses.some(e => e.payer === name || e.involved.includes(name))) {
      toast(t('participantes.tiene_gastos_no_se_puede_quitar'), 'e');
      return;
    }
    
    // Petición al backend para borrar de group_members
    try {
      const r = await fetch(`${API_BASE}/api/v1/groups/${g.id}/members/${encodeURIComponent(name)}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(d.error || ''), { status: r.status }); }
      delete g.members[name];
      toast(t('participantes.quitado_del_grupo', { name }), 's');
    } catch (e) {
      toast(textoError(e, t('participantes.no_se_pudo_quitar_del_grupo')), 'e');
    }
  } else {
    // 2. Lógica para AÑADIR: primero el servidor; si no lo confirma, no se añade
    try {
      const r = await fetch(`${API_BASE}/api/v1/groups/${g.id}/members`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json', 
          'Authorization': `Bearer ${token}` 
        },
        body: JSON.stringify({ display_name: name })
      });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw Object.assign(new Error(d.error || ''), { status: r.status }); }
      g.members[name] = 0;
      toast(t('participantes.anadido_2', { name }), 's');
      refrescarActividad();
    } catch (e) {
      console.error("Error sincronizando miembro:", e);
      toast(textoError(e, t('participantes.no_se_pudo_anadir_a', { name })), 'e');
    }
  }
  renderAll();
  renderFriendPicker();
}
