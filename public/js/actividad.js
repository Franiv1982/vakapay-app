// public/js/actividad.js — Pantalla Actividad
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ ACTIVIDAD ═══════════════════════════════════════════════════════════
// Recarga la actividad desde el servidor (incluye los cambios de otros participantes)
async function refrescarActividad() {
  try {
    activity = (await vakaData.getActivity() || []).map(a => ({ ...a, groupName: a.groupName || a.group_name || null }));
    renderActivity();
  } catch (_) {}
}

// Avisos que crea la propia app: evento + datos (el servidor los guarda así y cada
// uno los lee en su idioma). Aquí se muestra al momento con el texto de la app.
async function logActivity(evento, datos = {}) {
  const groupName = (currentGroupIdx !== null && currentGroupIdx >= 0 && groups[currentGroupIdx])
    ? groups[currentGroupIdx].name
    : null;
  const msg = t('evento.' + evento, datos);
  const entry = { msg, time: new Date().toISOString(), groupName };
  activity.unshift(entry);
  if (activity.length > 100) activity.pop();
  await vakaData.logActivity(msg, groupName, evento, datos);
}

function renderActivity() {
  const el = document.getElementById('activityList');
  const sub = document.getElementById('activitySubtitle');
  if (!el) return;

  const filterGroup = currentGroupIdx !== null && currentGroupIdx >= 0 && groups[currentGroupIdx];
  const filtered = filterGroup
    ? activity.filter(a => a.groupName === groups[currentGroupIdx].name)
    : activity;

  // «Limpiar» solo si hay algo que limpiar
  const filaLimpiar = document.querySelector('#page-actividad .fila-limpiar');
  if (filaLimpiar) filaLimpiar.hidden = !activity.length;

  if (sub) sub.innerHTML = filterGroup
    ? t('actividad.grupo') + groups[currentGroupIdx].name
    : `<span class="u-c-text">${t('actividad.todas_las_acciones')}</span>`;

  if (filtered.length === 0 && cargandoInicial) { el.innerHTML = skFilas(5, false); return; }
  if (filtered.length === 0) {
    el.innerHTML = `<div class="no-items"><div class="ni"><svg class="u-c-text" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div><div class="u-c-text">${t('actividad.sin_actividad')}` + (filterGroup ? t('actividad.en_este_grupo') : t('actividad.reciente')) + '</div></div>';
    return;
  }

  const byDate = {};
  filtered.forEach(a => {
    const d = new Date(a.time || a.created_at);
    const hoy = new Date();
    const ayer = new Date(); ayer.setDate(hoy.getDate() - 1);
    let fecha;
    if (d.toDateString() === hoy.toDateString()) {
      fecha = t('comun.hoy');
    } else if (d.toDateString() === ayer.toDateString()) {
      fecha = t('comun.ayer');
    } else {
      fecha = d.toLocaleDateString(idioma.locale(), { weekday: 'long', day: 'numeric', month: 'long' });
    }
    if (!byDate[fecha]) byDate[fecha] = [];
    byDate[fecha].push(a);
  });

  el.innerHTML = Object.entries(byDate).map(([fecha, items], idx) => {
    const id = 'actDay_' + idx;
    const isHoy = fecha === t('comun.hoy');
    return `
    <div class="u-ai-center u-jc-space-between u-cur-pointer u-m-14-0-6-0" style="display:flex" onclick="toggleActDay('${id}')" data-controla="${id}">
      <div class="u-fs-xs u-c-gold-text u-tt-uppercase u-ls-_8 u-fw-700">${fecha} <span class="u-c-muted u-fw-400">(${items.length})</span></div>
      <svg id="${id}_chv" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="transition:transform .25s;transform:${isHoy ? 'rotate(180deg)' : ''}"><polyline points="6 9 12 15 18 9"/></svg>
    </div>
    <div id="${id}" style="display:${isHoy ? 'block' : 'none'}">
      <div class="card u-mb-4">
        ${items.map(a => `
          <div class="act-item">
            <div class="act-dot"></div>
            <div class="act-txt">${escaparHtml(a.msg || a.message || '')}
              <div class="act-time">${formatRelTime(new Date(a.time || a.created_at))}${a.groupName && !filterGroup ? ' · ' + escaparHtml(a.groupName) : ''}</div>
            </div>
          </div>`).join('')}
      </div>
    </div>`;
  }).join('');
}

function toggleActDay(id) {
  const wrap = document.getElementById(id);
  const chv = document.getElementById(id + '_chv');
  if (!wrap) return;
  const open = wrap.style.display === 'block';
  wrap.style.display = open ? 'none' : 'block';
  if (chv) chv.style.transform = open ? '' : 'rotate(180deg)';
}

function formatRelTime(d){
  const diff=Date.now()-d.getTime();
  if(diff<60000)return t('actividad.ahora_mismo');
  if(diff<3600000)return t('actividad.hace_min', { n: Math.floor(diff/60000) });
  if(diff<86400000)return t('actividad.hace_h', { n: Math.floor(diff/3600000) });
  return d.toLocaleDateString(idioma.locale());
}

// ═══ LIMPIAR ACTIVIDAD ═══════════════════════════════════════════════════
// Borra solo la actividad propia: lo antiguo, lo de un grupo o todo.
// Las cantidades las da el servidor (la app solo tiene los últimos avisos).
let _limpieza = null;
function _grupoFiltrado() {
  return currentGroupIdx !== null && currentGroupIdx >= 0 && groups[currentGroupIdx] ? groups[currentGroupIdx].name : null;
}
const _nAvisos = x => (x === 1 ? t('actividad.un_aviso') : t('actividad.n_avisos', { n: x }));
// Grupos que se pueden limpiar: los tuyos y los que salen en tu actividad (aunque ya no estés)
function _gruposParaLimpiar() {
  const nombres = new Set(groups.map(g => g.name));
  activity.forEach(a => { if (a.groupName) nombres.add(a.groupName); });
  return [...nombres].sort((a, b) => a.localeCompare(b));
}
async function abrirLimpiarActividad() {
  const lista = _gruposParaLimpiar();
  const sel = document.getElementById('limpiarGrupo');
  sel.innerHTML = '';
  lista.forEach(n => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
  const elegido = _grupoFiltrado();
  if (elegido && lista.includes(elegido)) sel.value = elegido;
  document.querySelector('[data-limpiar="grupo"]').hidden = !lista.length;
  ['Antiguos', 'Grupo', 'Todo'].forEach(k => { document.getElementById('limpiarCuantos' + k).textContent = '…'; });
  // Desde un grupo, lo natural es limpiar ese grupo; desde la vista general, lo antiguo
  elegirLimpieza(elegido && lista.includes(elegido) ? 'grupo' : 'antiguos');
  document.getElementById('modalLimpiarActividad').classList.add('open');
  document.body.style.overflow = 'hidden';
  setTimeout(() => document.querySelector('#modalLimpiarActividad .opciones-tema .activa')?.focus({ preventScroll: true }), 50);
  try {
    const c = await vakaData.cuantosActividad(sel.value || null);
    document.getElementById('limpiarCuantosAntiguos').textContent = _nAvisos(c.antiguos);
    document.getElementById('limpiarCuantosGrupo').textContent = sel.value ? _nAvisos(c.del_grupo) : '';
    document.getElementById('limpiarCuantosTodo').textContent = _nAvisos(c.total);
  } catch (_) {
    ['Antiguos', 'Grupo', 'Todo'].forEach(k => { document.getElementById('limpiarCuantos' + k).textContent = ''; });
  }
}
async function contarLimpiezaGrupo() {
  const g = document.getElementById('limpiarGrupo').value;
  const el = document.getElementById('limpiarCuantosGrupo');
  el.textContent = '…';
  try { el.textContent = _nAvisos((await vakaData.cuantosActividad(g)).del_grupo); } catch (_) { el.textContent = ''; }
}
function elegirLimpieza(op) {
  _limpieza = op;
  document.querySelectorAll('[data-limpiar]').forEach(b => {
    const si = b.dataset.limpiar === op;
    b.classList.toggle('activa', si);
    b.setAttribute('aria-checked', si ? 'true' : 'false');
  });
  // La lista de grupos solo se ve con «Solo de un grupo»
  document.getElementById('limpiarGrupoCampo').hidden = op !== 'grupo';
}
function cerrarLimpiarActividad() {
  document.getElementById('modalLimpiarActividad').classList.remove('open');
  document.body.style.overflow = '';
  document.getElementById('btnLimpiarActividad')?.focus({ preventScroll: true });
}
async function confirmarLimpieza() {
  const btn = document.getElementById('btnConfirmarLimpieza');
  const grupo = document.getElementById('limpiarGrupo').value;
  if (_limpieza === 'grupo' && !grupo) return;
  const opciones = _limpieza === 'antiguos' ? { dias: 30 } : _limpieza === 'grupo' ? { grupo } : {};
  const fin = bloquearBoton(btn, t('actividad.limpiando'));
  if (!fin) return;
  try {
    const r = await vakaData.limpiarActividad(opciones);
    cerrarLimpiarActividad();
    const n = r && typeof r.borrados === 'number' ? r.borrados : null;
    toast(n === 0 ? t('actividad.nada_que_limpiar') : n === 1 ? t('actividad.limpiada_1') : n ? t('actividad.limpiada_n', { n }) : t('actividad.limpiada'), n === 0 ? 'i' : 's');
    await refrescarActividad();
  } catch (e) {
    toast(textoError(e, t('actividad.no_se_pudo_limpiar')), 'e');
  } finally { fin(); }
}
