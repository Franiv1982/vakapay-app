// public/js/grupos.js — Grupos: crear, lista de Mis grupos, abrir un grupo, editar y eliminar o salir
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ CREAR GRUPO ═════════════════════════════════════════════════════════
async function createGroup(){
  const nameInput = document.getElementById('groupName');
  if(!nameInput) return;

  const name = nameInput.value.trim() || t('grupos.mi_grupo');
  // Quien crea el grupo entra como primer participante, con su primer nombre
  // (el servidor lo da de alta al crear el grupo; ver src/utils/nombres.js)
  const myName = (profile && profile.nombre ? profile.nombre.trim().split(/\s+/)[0] : '') || 'Yo';
  const ini = document.getElementById('dateStart')?.value, fin = document.getElementById('dateEnd')?.value;
  if (!ini || !fin) { toast(t('grupos.elige_la_fecha_de_inicio_y_la_de_fin'), 'e'); return; }
  if (fin < ini) { toast(t('grupos.la_fecha_de_fin_no_puede_ser_anterio'), 'e'); return; }

  const listo = bloquearBoton(document.getElementById('btnCrearGrupo'), t('grupos.creando'));
  if (!listo) return;   // ya se está creando: un segundo toque no crea otro grupo
  try {
    const datosNuevo = { 
        name: name, 
        start: document.getElementById('dateStart')?.value || '', 
        end: document.getElementById('dateEnd')?.value || '', 
        type: typeof selectedType !== 'undefined' ? selectedType : 'trip', 
        members: { [myName]: 0 },   // ← el creador entra desde el inicio
        expenses: [] 
    };

    // 1. Enviamos al servidor y ESPERAMOS la respuesta (que trae el ID)
    const grupoServidor = await vakaData.createGroup(datosNuevo);

    // 2. Si el servidor nos devuelve el objeto con ID, usamos ese. 
    // Si falla, usamos el local (pero ya sabemos que no tendrá ID).
    const grupoFinal = grupoServidor || datosNuevo;

    // 3. Nos aseguramos de que el creador quede como participante,
    // aunque el backend no lo haya incluido en la respuesta del POST /groups
    if (!grupoFinal.members || Object.keys(grupoFinal.members).length === 0) {
      grupoFinal.members = { [myName]: 0 };
    }

    // 5. Actualizamos la lista global con el grupo que YA tiene ID y participante
    groups.unshift(grupoFinal);

    hideNewGroupForm();
    renderGroupsList();
    toast(t('grupos.grupo_creado', { name }),'s');
    
  } catch(e) {
    console.error("Error al crear:", e);
    toast(textoError(e, t('grupos.no_se_pudo_crear_el_grupo')), 'e');
  } finally { listo(); }
}

// ═══ LISTA DE GRUPOS ═════════════════════════════════════════════════════

function toggleGroupsList() {
  const wrap = document.getElementById('groupsListWrap');
  const chevron = document.getElementById('groupsChevron');
  const open = wrap.style.display === 'block';
  wrap.style.display = open ? 'none' : 'block';
  chevron.style.transform = open ? '' : 'rotate(180deg)';
}
// Formatea una fecha ISO (2026-07-13T00:00:00.000Z) o YYYY-MM-DD a DD/MM/AAAA legible.
// Si la fecha viene vacía o inválida, devuelve el valor original tal cual.
function fmtDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleDateString(idioma.locale(), { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
}
function renderGroupsList() {
  const mon0 = (vakaData && vakaData.settings && vakaData.settings.baseCurrency) || 'EUR';
  const el = document.getElementById('groupsList');
  
  if (!el) return; // Validación de QA para evitar errores si el elemento no existe
  const counter = document.getElementById('groupsCounter');
  if (counter) {
    // Mientras carga por primera vez no se pone «(0)», que parecería que no tienes grupos
    if (cargandoInicial && groups.length === 0) counter.innerHTML = '<span class="sk u-d-inline-block u-w-26 u-h-13 u-va-middle u-r-sm"></span>';
    else counter.textContent = `(${groups.length})`;
  }
  if (!cargandoInicial && !vakaData.cargaFallida) recordarNGrupos(groups.length);
  if (groups.length === 0) {
    if (cargandoInicial) el.innerHTML = skGrupos();
    else if (vakaData.cargaFallida) {
      if (counter) counter.textContent = '';
      el.innerHTML = '<div class="no-items sin-conexion"><div class="ni">'+icono('alerta', 28)+'</div>'
        + `<div class="sc-titulo">${t('grupos.no_se_pudieron_cargar_tus_grupos')}</div>`
        + `<div>${t('grupos.revisa_tu_conexion_a_internet_tus_da')}</div>`
        + '<button type="button" class="btn btn-outline btn-sm" id="btnReintentarCarga" onclick="reintentarCarga()">'+icono('recargar',14)+` ${t('comun.reintentar')}</button></div>`;
    }
    else el.innerHTML = '<div class="no-items"><div class="ni">'+icono('carpeta', 28)+`</div><div>${t('grupos.no_tienes_grupos_creados_aun')}</div></div>`;
    return;
  }

  el.innerHTML = groups.map((g, i) => {
    // Cálculo seguro del total: forzamos a número y manejamos valores nulos
    const total = (g.expenses || []).filter(e => !e.es_pago).reduce((s, e) => {
      const val = Number(e.baseAmt) || 0;
      return s + val;
    }, 0);
    
    const nm = Object.keys(g.members || {}).length;

    return `
      <div class="group-card" data-gid="${g.id}" onclick="openGroup(${i})">
        <div class="gc-icon u-pos-relative">${iconoTipo(g.type, 22)}<span class="chat-dot" title="${t('grupos.mensajes_nuevos_en_el_chat')}" style="display:${(typeof chatNoLeidos !== 'undefined' && chatNoLeidos[g.id] > 0) ? 'block' : 'none'}"></span></div>
        <div class="gc-info">
          <div class="gc-name">${g.name}</div>
          <div class="gc-meta">${nm === 1 ? t('comun.un_participante') : t('comun.n_participantes', { n: nm })} · ${t('grupos.total', { v1: formatoImporte(Number(total || 0), mon0) })}</div>
        </div>
        ${(() => {
          // Lo que le importa a cada uno: su saldo en el grupo
          const yo = miNombreEnGrupo(g);
          const sd = yo ? Number((g.members || {})[yo]) || 0 : 0;
          if (!yo) return '';
          if (sd > 0.05) return `<div class="gc-saldo"><small>${t('comun.te_deben')}</small><b class="verde">${formatoImporte(sd, mon0)}</b></div>`;
          if (sd < -0.05) return `<div class="gc-saldo"><small>${t('comun.debes')}</small><b class="rojo">${formatoImporte(Math.abs(sd), mon0)}</b></div>`;
          return `<div class="gc-saldo"><small>${t('grupos.al_dia')}</small><b class="verde">${icono('check',18)}</b></div>`;
        })()}
        <svg class="gc-flecha" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
      </div>`;
  }).join('');
}

const renderGroups = renderGroupsList;

async function openGroup(idx){
  currentGroupIdx = idx;
  resetMemberAccordions();
  const g = groups[idx];

  pintarTituloGrupo(g);
  document.getElementById('detMeta').textContent = fmtDate(g.start)+' → '+fmtDate(g.end);
  document.getElementById('hbadge').innerHTML = iconoTipo(g.type, 13) + ' ' + escaparHtml(g.name);
  document.getElementById('hbadge').style.display = 'block';
  posicionarBadge();
  if (typeof actualizarNoLeidos === 'function') actualizarNoLeidos();
  _enlaceInvitacion = null;   // cada grupo tiene su propio enlace

  // Cargar datos frescos del backend
  try {
    const res = await fetch(`${API_BASE}/api/v1/groups/${g.id}`, {
      headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
    });
    const fresh = await res.json();
    if (fresh && !fresh.error) {
      groups[idx] = {
          ...groups[idx],
          // Aquí fusionamos lo local con lo que llega del servidor:
          members: (Array.isArray(fresh.members))
            ? { ...groups[idx].members, ...Object.fromEntries(fresh.members.map(m => [m.display_name, m.balance || 0])) }
            : groups[idx].members,
          // Qué participante corresponde a cada cuenta (para saber quién es "yo" en Cuentas finales)
          memberIds: (Array.isArray(fresh.members))
            ? Object.fromEntries(fresh.members.filter(m => m.user_id).map(m => [m.display_name, m.user_id]))
            : groups[idx].memberIds,
          expenses: (fresh.expenses || []).sort((a,b) => new Date(b.created_at) - new Date(a.created_at)).map(e => ({
            ...e,
            desc: e.description || e.desc || t('comun.sin_descripcion'),
            payer: e.payer_name || e.payer || 'Desconocido',
            date: e.expense_date || e.date || t('comun.sin_fecha'),
            baseAmt: Number(e.amount_base || e.baseAmt) || 0,
            cat: e.category || e.cat || 'other',
            involved: e.splits ? e.splits.map(s => s.member_name) : (e.involved || [])
          }))
        };
    }
  } catch(_) {}

  // Recalculamos tras la actualización
  updateBalances();
  renderAll();
  renderFriendPicker();
  
  switchPage('page-detalle', null);
  document.querySelectorAll('.nav-btn').forEach(b=>{if(b.dataset.page==='page-grupos')b.classList.add('active');});
}

let currentExpenseIdx = null;

// Un pago solo lo anulan (o cambian su comprobante) quien pagó, quien cobró
// o quien lo registró (p. ej. al «pagar también por…» otra persona)
function puedoGestionarPago(g, e) {
  if (!e || !e.es_pago) return true;
  const yo = miNombreEnGrupo(g);
  return (!!yo && (yo === e.payer || (e.involved || []).includes(yo))) || (profile.id && Number(e.member_id) === Number(profile.id));
}

// origen: 'gastos' (Lista de gastos) o 'pagos' (Cuentas finales → Pagos realizados), para volver al mismo sitio
let _origenDetalle = 'gastos';
function openGasto(idx, origen) {
  if (origen) _origenDetalle = origen;
  currentExpenseIdx = idx;
  const g = groups[currentGroupIdx];
  const e = g.expenses[idx];
  if (!e) return;
  const puede = puedoGestionarPago(g, e);
  const tieneTicket = !!(e.ticket || e.has_ticket);
  const base = getBase();

  const iconoGasto = e.es_pago ? iconoCat('pago', 20) : iconoCat(e.cat, 20);
  // Pagos: quién pagó por otro («Pagar también por…») y quién lo registró
  const pagoPorPago = e.es_pago ? ((String(e.desc || '').match(/\(pagó ([^)]+)\)$/) || [])[1] || '') : '';
  const registroPago = e.es_pago ? (Object.entries(g.memberIds || {}).find(([, id]) => Number(id) === Number(e.member_id)) || [])[0] || '' : '';
  document.getElementById('gastoTitle').innerHTML = iconoGasto + ' ' + escaparHtml(e.desc);
  document.getElementById('gastoMeta').textContent = e.es_pago
    ? `${fmtDate(e.date)} · ${e.payer} → ${(e.involved || [])[0] || ''}`
    : fmtDate(e.date) + t('grupos.pago') + e.payer;

  const ticketHTML = e.ticket ? `
    <div class="u-mt-12">
      <img class="u-w-100p u-maxh-200 u-fit-contain u-r-md u-b-1-solid-border" src="${e.ticket}" alt="${t('grupos.foto_del_ticket')}">
      <button onclick="downloadTicket(${idx})" class="btn btn-outline btn-full u-mt-8 u-c-gold-text u-bc-gold">
        <svg class="icono" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg> ${t('grupos.descargar_comprobante')}
      </button>
    </div>` : '';

  document.getElementById('gastoDetail').innerHTML = `
    <div class="u-d-flex u-ai-center u-gap-14 u-mb-18">
      <div class="exp-ico ${e.es_pago ? 'c-other' : CAT_CSS[e.cat]} u-w-52 u-h-52">${e.es_pago ? iconoCat('pago', 26) : iconoCat(e.cat, 26)}</div>
      <div>
        <div class="u-fs-lg u-fw-800 u-c-text" translate="no">${escaparHtml(e.desc)}</div>
        <div class="u-fs-sm u-c-muted">${fmtDate(e.date)}</div>
      </div>
    </div>

    <div class="u-d-grid u-cols-1fr-1fr u-gap-10 u-mb-16">
      <div class="card u-p-12 u-t-center">
        <div class="u-fs-xl u-fw-800 u-c-gold-text">${formatoImporte(Number(e.amount), (e.currency || base))}</div>
        <div class="u-fs-2xs u-c-muted u-tt-uppercase u-ls-_5">${t('grupos.monto')}</div>
        ${e.currency !== base ? `<div class="u-fs-xs u-c-muted">≈ ${formatoImporte(Number(e.baseAmt), base)}</div>` : ''}
      </div>
      <div class="card u-p-12 u-t-center">
        <div class="u-fs-lg u-fw-800 u-c-text" translate="no">${e.es_pago ? `${escaparHtml(e.payer)} → ${escaparHtml((e.involved || [])[0] || '')}` : escaparHtml(e.payer)}</div>
        <div class="u-fs-2xs u-c-muted u-tt-uppercase u-ls-_5">${e.es_pago ? (pagoPorPago ? t('grupos.deuda') : t('grupos.pago_cobro')) : t('grupos.pago_2')}</div>
      </div>
    </div>

${e.es_pago ? `
    <div class="card u-p-12 u-mb-16">
      ${(pagoPorPago
          ? [[t('grupos.deuda_de'), e.payer], [t('grupos.pago_2'), pagoPorPago], [t('grupos.cobro'), (e.involved || [])[0] || ''], [t('grupos.registro'), registroPago]]
          : [[t('grupos.pago_2'), e.payer], [t('grupos.cobro'), (e.involved || [])[0] || ''], [t('grupos.registro'), registroPago]])
        .filter(([, v]) => v)
        .map(([k, v]) => `<div class="u-d-flex u-jc-space-between u-gap-10 u-p-8-0 u-bb-1-solid-tint-1 u-fs-base"><span class="u-c-muted">${k}</span><strong class="u-c-text u-t-right" translate="no">${escaparHtml(v)}</strong></div>`).join('')}
    </div>

` : `
    <div class="card u-p-12 u-mb-16">
      <div class="u-fs-xs u-c-text u-tt-uppercase u-ls-_5 u-mb-8"><svg class="u-c-text u-va-middle u-mr-4" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>${t('grupos.participantes')}</div>
      <div class="u-d-flex u-wrap-wrap u-gap-6">
        ${(e.involved || []).map(p => `<div class="chip u-fs-sm u-p-4-10">${htmlAvatar(p, 'av u-w-20 u-h-20 u-fs-2xs')}${escaparHtml(p)}</div>`).join('')}
      </div>
    </div>

    <div class="card u-p-12 u-mb-16">
      <div class="u-fs-xs u-c-text u-tt-uppercase u-ls-_5 u-mb-4"><svg class="u-c-text u-va-middle u-mr-4" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>${t('grupos.categoria')}</div>
      <div class="u-fw-700">${iconoCat(e.cat, 15)} ${{food:t('comun.comida'),transport:t('comun.transporte'),hotel:t('comun.alojamiento'),activity:t('comun.actividad'),other:t('comun.otro')}[e.cat]||e.cat}</div>
    </div>

`}    <div class="card u-p-12 u-mb-16">
      <div class="u-fs-xs u-c-text u-tt-uppercase u-ls-_5 u-mb-8"><svg class="u-c-text u-va-middle u-mr-4" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>${t('grupos.comprobante')}</div>
      <div class="u-d-flex u-gap-8 u-ai-center u-bg-dark3 u-b-1-solid-border u-r-md u-p-8-12">
        ${puede ? `<button class="u-shrink-0 u-bg-xbdf8a u-b-xc194b u-r-sm u-p-6-12 u-cur-pointer u-fs-base u-c-gold-text u-fw-700" type="button" onclick="document.getElementById('gastoTicketFile').click()"
         >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg> ${tieneTicket ? t('comun.cambiar') : t('comun.adjuntar')}
        </button>
        <input type="file" id="gastoTicketFile" accept="image/*" style="display:none" onchange="attachGastoTicket(event,${idx})">` : ''}
        <div class="u-f-1 u-ov-hidden">
          <div class="u-c-muted u-fs-xs u-ws-nowrap u-ov-hidden u-tov-ellipsis">
            ${tieneTicket ? t('grupos.comprobante_adjunto_toca_la_imagen_p') : t('comun.sin_comprobante')}
          </div>
          ${tieneTicket ? `<div class="u-fs-2xs u-c-success">${icono('ok',12)} ${t('comun.guardado')}</div>` : ''}
        </div>
        ${tieneTicket ? `
          <img class="u-w-40 u-h-40 u-fit-cover u-r-sm u-b-1-solid-border u-shrink-0 u-cur-pointer u-bg-dark4" id="gastoTicketThumb" alt="${t('comun.ver_comprobante')}" src="${e.ticket || ''}" onclick="verTicket(${idx})" title="${t('comun.ver_comprobante')}">
          ${puede ? `<button class="u-bg-none u-c-muted u-cur-pointer u-fs-sm u-shrink-0 u-p-2-4 u-b-1-solid-border u-r-sm" onclick="removeGastoTicket(${idx})" title="${t('grupos.quitar_comprobante')}" aria-label="${t('grupos.quitar_comprobante')}">${icono('cerrar',12)}</button>` : ''}
        ` : ''}
      </div>
    </div>

    <div class="u-d-flex u-gap-10 u-mt-18">
      ${e.es_pago ? '' : `<button onclick="openEditModal(${idx})" class="btn btn-gold u-f-1">${t('grupos.editar')}</button>`}
      ${puede
        ? `<button onclick="openDeleteExpenseModal(${idx})" class="btn btn-danger u-f-1"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg> ${e.es_pago ? t('grupos.anular_pago') : t('grupos.eliminar')}</button>`
        : `<div class="u-f-1 u-t-center u-fs-sm u-c-muted u-lh-1_4">${t('grupos.solo_o_pueden_anular_este_pago', { v1: escaparHtml(e.payer), v2: escaparHtml((e.involved || [])[0] || '') })}</div>`}
    </div>
  `;

  switchPage('page-gasto', null);

  // La imagen del comprobante se descarga aparte (no viene en el listado del grupo)
  if (!e.ticket && e.has_ticket) {
    cargarTicket(idx).then(img => {
      const thumb = document.getElementById('gastoTicketThumb');
      if (img && thumb && currentExpenseIdx === idx) thumb.src = img;
    });
  }
}

function goBackToGroup() {
  // Abierto desde Estadísticas: vuelve allí, con la categoría o el pagador que estaba abierto
  if (_origenDetalle === 'stats') {
    _origenDetalle = 'gastos';
    switchPage('page-stats', document.querySelector('.nav-btn[data-page="page-stats"]'));
    renderStats();
    return;
  }
  switchPage('page-detalle', null);
  document.querySelectorAll('.nav-btn').forEach(b => {
    if (b.dataset.page === 'page-grupos') b.classList.add('active');
  });

  // Volver a la sección desde la que se abrió: «Lista de gastos» o «Cuentas finales → Pagos realizados»
  const abrir = (wrapId, chevId, abierta) => {
    const w = document.getElementById(wrapId), c = document.getElementById(chevId);
    if (!w) return;
    w.style.display = abierta ? 'block' : 'none';
    if (c) c.style.transform = abierta ? 'rotate(180deg)' : '';
  };
  const desdePagos = _origenDetalle === 'pagos';
  abrir('gastosListSectionWrap', 'gastosListChevron', !desdePagos);
  if (desdePagos) {
    abrir('pagosSectionWrap', 'pagosChevron', true);
    renderPagosRealizados();
    requestAnimationFrame(() => {
      document.getElementById('secPagos')?.scrollIntoView({ block: 'start', behavior: 'instant' });
      window.scrollBy(0, -150);   // que no quede debajo de la cabecera fija
    });
  }
}

async function deleteGroup(idx) {
  const g = groups[idx];
  if (!g) return;

  const groupId = g.id || g._id;

  try {
    if (groupId) {
      const res = await fetch(`${API_BASE}/api/v1/groups/${groupId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${vakaData.getToken()}` }
      });
      if (res.status === 422) {
        const data = await res.json();
        mostrarAviso(data.titulo || t('grupos.aun_no_puedes_salir_del_grupo'), data.error);
        return;
      }
      if (!res.ok && res.status !== 404) {
        toast(t('grupos.no_se_pudo_salir_del_grupo'), 'e');
        return;
      }
    }

    groups.splice(idx, 1);
    if (typeof currentGroupIdx === 'number' && currentGroupIdx > idx) currentGroupIdx--;

    // Grupos y Amigos al momento (las fichas de amigos dejan de mostrar el grupo);
    // después se vuelve a pedir todo al servidor
    renderGroupsList();
    renderFriends(); renderFriendPicker(); populateFriendGroupSelect();
    updateStats();

    await logActivity('grupo.salir', { grupo: g.name });
    toast(window._grupoSaliendo ? t('grupos.has_salido_del_grupo') : t('grupos.grupo_eliminado'), 's');

    if (currentGroupIdx === idx) {
      goBack();
      const badge = document.getElementById('hbadge');
      if (badge) badge.style.display = 'none';
    }
    refrescarGruposYAmigos();
  } catch (e) {
    console.error("Error al salir del grupo:", e);
    toast(t('grupos.no_se_pudo_salir_del_grupo'), 'e');
  }
}

let groupToDeleteIdx = null;

/* ============================================================
   GESTIÓN DE BORRADO DE GRUPOS (LÓGICA Y MODAL)
   ============================================================ */

/**
 * 1. Abre el modal y prepara los datos del grupo a eliminar.
 */
async function openDeleteGroupModal(idx) {
    groupToDeleteIdx = idx;
    let g = groups[idx];
    // Saldo al día antes de decidir qué ventana mostrar (si alguien acaba de pagar, que cuente)
    if (g.id && typeof recargarGrupoDelServidor === 'function') {
      try { await recargarGrupoDelServidor(g); g = groups[idx]; updateBalances(); } catch (_) {}
    }
    
    // Rellenamos el modal con nombre e icono
    document.getElementById('delete-group-name').textContent = g.name;
    document.getElementById('delete-group-icon').innerHTML = iconoTipo(g.type, 26);
    const volver = document.getElementById('del-grupo-volver'), ok = document.getElementById('del-grupo-ok');

    // Con dinero pendiente no se puede salir: en vez de preguntar «¿Salir?» y luego
    // decir que no, se explica directamente qué falta y se ofrece ir a Cuentas finales.
    const yo = miNombreEnGrupo(g);
    const saldo = yo ? Number(g.members[yo]) || 0 : 0;
    const pagoSinConfirmar = yo ? (g.expenses || []).find(e => e.es_pago && e.por_confirmar && e.payer === yo) : null;
    if (yo && (Math.abs(saldo) > 0.05 || pagoSinConfirmar)) {
      const txs = deudasPendientes(g);
      // Texto corto: con una persona se nombra; con varias, solo cuántas (el detalle está en «Ver cuentas»)
      const debo = txs.filter(tr => tr.from === yo), meDeben = txs.filter(tr => tr.to === yo);
      let texto;
      if (saldo < -0.05) {
        texto = (debo.length === 1 ? t('grupos.debes_a', { v1: formatAmountBase(-saldo), v2: debo[0].to }) : t('grupos.debes_a_personas', { v1: formatAmountBase(-saldo), v2: debo.length }))
          + t('grupos.podras_salir_cuando_hayas_pagado');
      } else if (saldo > 0.05) {
        texto = (meDeben.length === 1 ? t('grupos.te_debe', { v1: meDeben[0].from, v2: formatAmountBase(saldo) }) : t('grupos.aun_te_deben_entre_personas', { v1: formatAmountBase(saldo), v2: meDeben.length }))
          + t('grupos.podras_salir_cuando_te_hayan_pagado');
      } else {
        const para = (pagoSinConfirmar.involved || [])[0] || '';
        texto = t('grupos.tu_pago_de_a_esta_pendiente_de_que_l', { v1: formatAmountBase(Number(pagoSinConfirmar.baseAmt) || 0), para })
          + (pagoSinConfirmar.pago_confirmar_antes ? t('grupos.o_el_si_no_responde', { v1: fechaDiaMes(pagoSinConfirmar.pago_confirmar_antes) }) : '.');
      }
      document.getElementById('del-grupo-titulo').textContent = t('grupos.aun_no_puedes_salir_del_grupo');
      document.getElementById('del-grupo-texto').textContent = texto;
      const conCuentas = Math.abs(saldo) > 0.05;
      volver.className = conCuentas ? 'btn btn-outline' : 'btn btn-gold';
      volver.innerHTML = conCuentas ? t('comun.entendido') : icono('check', 15) + ' ' + t('comun.entendido');
      ok.className = 'btn btn-gold'; ok.style.display = conCuentas ? '' : 'none';
      ok.innerHTML = icono('billete', 15) + t('grupos.ver_cuentas');
      ok.onclick = () => { cerrarModalBorrar(); irASeccion('sec5', toggleCuentasSection, 'cuentasSectionWrap'); };
      document.getElementById('modal-borrar-grupo').style.display = 'flex';
      document.body.style.overflow = 'hidden';
      return;
    }
    // Sin nada pendiente: la ventana de siempre, con sus botones normales
    volver.className = 'btn btn-outline'; ok.className = 'btn btn-peligro'; ok.style.display = ''; ok.onclick = ejecutarBorradoFinal;

    // Misma ventana para los dos casos, con el texto y los iconos de lo que de verdad pasa
    const salir = otrosConCuenta(g) > 0;
    document.getElementById('del-grupo-titulo').textContent = salir ? t('grupos.salir_del_grupo') : t('grupos.eliminar_grupo');
    document.getElementById('del-grupo-texto').textContent = salir
      ? t('grupos.el_grupo_seguira_existiendo_para_los')
      : t('grupos.eres_la_unica_persona_del_grupo_se_e');
    document.getElementById('del-grupo-volver').innerHTML = icono(salir ? 'quedarse' : 'deshacer', 15) + t('grupos.no_volver');
    document.getElementById('del-grupo-ok').innerHTML = icono(salir ? 'salir' : 'papelera', 15) + (salir ? t('grupos.si_salir') : t('grupos.si_eliminar'));
    window._grupoSaliendo = salir;
    document.getElementById('modal-borrar-grupo').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

/**
 * 2. Cierra el modal y libera el índice.
 */
function cerrarModalBorrar() {
    document.getElementById('modal-borrar-grupo').style.display = 'none';
    document.body.style.overflow = '';
    groupToDeleteIdx = null;
	
}

/**
 * 3. Ejecuta la función de borrado técnico y cierra el modal.
 */
function ejecutarBorradoFinal() {
    if (groupToDeleteIdx !== null) {
        deleteGroup(groupToDeleteIdx); 
        cerrarModalBorrar();
    }
}

// ═══ EDITAR GRUPO ═══════════════════════════════════════════════════════════════════════════════════════════════
let editingGroupIdx = null;
let guardandoGrupo = false;

// Ventana «Editar grupo»: tipo, nombre y fechas. Solo quien creó el grupo.
function openEditGroupModal(idx) {
  editingGroupIdx = idx;
  const g = groups[idx];
  document.getElementById('edit-group-name').value = g.name;
  document.getElementById('edit-group-start').value = (g.start || '').slice(0, 10);
  document.getElementById('edit-group-end').value = (g.end || '').slice(0, 10);
  document.querySelectorAll('#edit-group-types .type-btn').forEach(b => {
    const activo = b.dataset.type === g.type;
    b.classList.toggle('active', activo);
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
  });
  document.getElementById('modal-editar-grupo').style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function elegirTipoEdicion(el) {
  document.querySelectorAll('#edit-group-types .type-btn').forEach(b => {
    b.classList.toggle('active', b === el);
    b.setAttribute('aria-pressed', b === el ? 'true' : 'false');
  });
}

function cerrarModalEditar() {
  if (guardandoGrupo) return;   // no se cierra a medias mientras se guarda
  document.getElementById('modal-editar-grupo').style.display = 'none';
  document.body.style.overflow = '';
  editingGroupIdx = null;
}

async function guardarCambiosGrupo() {
  if (editingGroupIdx === null || guardandoGrupo) return;
  const g = groups[editingGroupIdx];
  const nombre = document.getElementById('edit-group-name').value.trim();
  const ini = document.getElementById('edit-group-start').value;
  const fin = document.getElementById('edit-group-end').value;
  const tipo = document.querySelector('#edit-group-types .type-btn.active')?.dataset.type || g.type;

  if (!nombre) { toast(t('grupos.el_nombre_del_grupo_no_puede_estar_v'), 'e'); return; }
  if (!ini || !fin) { toast(t('grupos.elige_la_fecha_de_inicio_y_la_de_fin'), 'e'); return; }
  if (fin < ini) { toast(t('grupos.la_fecha_de_fin_no_puede_ser_anterio'), 'e'); return; }

  // Solo se envía lo que cambió
  const cambios = {};
  if (nombre !== g.name) cambios.name = nombre;
  if (tipo !== g.type) cambios.type = tipo;
  if (ini !== (g.start || '').slice(0, 10)) cambios.date_start = ini;
  if (fin !== (g.end || '').slice(0, 10)) cambios.date_end = fin;
  if (!Object.keys(cambios).length) { cerrarModalEditar(); return; }

  // Mientras se guarda: «Guardando…» y la ventana entera quieta
  const soltarBoton = bloquearBoton(document.getElementById('btnGuardarGrupo'), t('comun.guardando'));
  if (!soltarBoton) return;
  const soltarVentana = bloquearZona(document.querySelector('#modal-editar-grupo .ventana'));
  guardandoGrupo = true;
  let ok = false;
  try {
    await vakaData.updateGroup(editingGroupIdx, cambios);
    ok = true;
  } catch (err) {
    toast(err.status === 404 ? t('grupos.solo_quien_creo_el_grupo_puede_cambi') : textoError(err, t('grupos.no_se_pudieron_guardar_los_cambios')), 'e');
  } finally {
    guardandoGrupo = false;
    soltarVentana();
    soltarBoton();
  }
  if (!ok) return;

  const idx = editingGroupIdx;
  cerrarModalEditar();
  if (typeof renderGroupsList === 'function') renderGroupsList();
  if (currentGroupIdx === idx) {
    // Cabecera del grupo abierto: título, tipo y fechas nuevos
    const g2 = groups[idx];
    pintarTituloGrupo(g2);
    document.getElementById('detMeta').textContent = fmtDate(g2.start) + ' → ' + fmtDate(g2.end);
    const badge = document.getElementById('hbadge');
    if (badge) badge.innerHTML = iconoTipo(g2.type, 13) + ' ' + escaparHtml(g2.name);
    if (typeof renderAll === 'function') renderAll();
  }
  toast(t('grupos.grupo_actualizado'), 's');
  if (typeof refrescarActividad === 'function') refrescarActividad();   // el servidor anotó qué cambió
}
