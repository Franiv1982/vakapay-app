// public/js/estadisticas.js — Pantalla Estadísticas: dona, barras y desglose
// (antes dentro de index.html; el orden de carga está en index.html)

// ═══ ESTADÍSTICAS ════════════════════════════════════════════════════════
const CAT_COLORS = { food:'#FFA032', transport:'#64B4FF', hotel:'#B464FF', activity:'#50DC96', other:'#F5C800' };

function renderStats() {
  const pane = document.getElementById('page-stats');
  const mainContent = pane.querySelector('main');
  const base = getBase();
  const g = groups[currentGroupIdx];

  // 1. GESTIÓN DEL MENSAJE (SIN BORRAR EL <MAIN>)
  let warning = document.getElementById('stats-warning');

  if (!g || currentGroupIdx === -1 || currentGroupIdx === null) {
    if (mainContent) mainContent.style.display = 'none';

    let warning = document.getElementById('stats-warning');
    if (!warning) { warning = document.createElement('div'); pane.appendChild(warning); }
    {
      warning.id = 'stats-warning';
      warning.style = 'text-align:center; padding:60px 20px; color:var(--muted);';
      warning.innerHTML = `
        <div class="u-mb-14 u-c-gold-text">
          <svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="20" x2="18" y2="10"></line>
            <line x1="12" y1="20" x2="12" y2="4"></line>
            <line x1="6" y1="20" x2="6" y2="14"></line>
          </svg>
        </div>
        <h2 class="u-c-gold-text u-mb-10">${t('estadisticas.aqui_no_hay_nada_aun')}</h2>
        <p class="u-c-text">${groups.length
          ? t('estadisticas.abre_uno_de_tus_grupos_y_vuelve_aqui')
          : t('estadisticas.cuando_crees_un_grupo_y_apuntes_gast')}</p>
      `;
    }
    warning.style.display = 'block';
    return;
  }

  const warning2 = document.getElementById('stats-warning');
  if (warning2) warning2.style.display = 'none';

  // 2. SI HAY GRUPO: Mostramos el contenido y quitamos el aviso
  if (mainContent) mainContent.style.display = 'block';
  if (warning) warning.remove();

  // 3. FILTRADO DE GASTOS
  let allExp = [];
  if (g.expenses) {
    g.expenses.forEach((e, idx) => {
      if (e.es_pago) return;                              // los pagos no son gastos
      const baseAmt = convertToBase(e.amount, e.currency || base);
      allExp.push({...e, baseAmt, idx});
    });
  }

  const total = allExp.reduce((s, e) => s + (Number(e.baseAmt) || 0), 0);
  const count = allExp.length;
  const avg = count ? total / count : 0;
  const maxE = allExp.reduce((m, e) => (Number(e.baseAmt) || 0) > m ? (Number(e.baseAmt) || 0) : m, 0);

  // 4. ACTUALIZACIÓN DE TEXTOS Y KPIs
  // Usamos comprobaciones para no romper el código si el usuario cambia de página rápido
  const sub = document.getElementById('statsSubtitle');
  if (sub) sub.textContent = count + t('estadisticas.gastos_en_este_grupo')
  
  if (document.getElementById('skpi1')) {
    document.getElementById('skpi1').textContent = formatoImporte(total, base);
    document.getElementById('skpi2').textContent = count;
    document.getElementById('skpi3').textContent = formatoImporte(avg, base);
    document.getElementById('skpi4').textContent = formatoImporte(maxE, base);
  }

  // 5. LLAMADA A TUS FUNCIONES DE DIBUJO
  // Lo elegido se mantiene al volver de un gasto, pero no al cambiar de grupo
  if (_statSel.grupo !== g.id) _statSel = { grupo: g.id, cat: null, payer: null };
  _statGastos = allExp;
  const catMap = {};
  allExp.forEach(e => { catMap[e.cat] = (catMap[e.cat] || 0) + (Number(e.baseAmt) || 0); });
  renderDonut(catMap, total, base);

  const payerMap = {};
  allExp.forEach(e => { payerMap[e.payer] = (payerMap[e.payer] || 0) + (Number(e.baseAmt) || 0); });
  renderPayerBars(payerMap, total, base);
}

function renderDonut(catMap, total, base) {
  const svg = document.getElementById('donutSvg');
  const legend = document.getElementById('catLegend');
  document.getElementById('donutCenter').textContent = formatoImporte(total, base);
  const cx=80, cy=80, r=58, strokeW=22;
  const circumference = 2 * Math.PI * r;
  const cats = Object.entries(catMap).sort((a,b)=>b[1]-a[1]);
  let offset = -circumference/4; // start at top
  let svgContent = '';
  let legendContent = '';
  if(total === 0) {
    svgContent = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="${strokeW}"/>`;
  } else {
    cats.forEach(([cat, amt]) => {
      const pct = amt/total;
      const dashLen = pct * circumference;
      const color = CAT_COLORS[cat] || '#F5C800';
      const icon = iconoCat(cat, 14);
      const sel = _statSel.cat, esta = sel === cat;
      svgContent += `<circle data-cat="${cat}" onclick="elegirStatCat('${cat}')" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${esta ? strokeW + 6 : strokeW}" stroke-dasharray="${dashLen} ${circumference-dashLen}" stroke-dashoffset="${-offset}" stroke-linecap="butt" style="transform:rotate(-90deg);transform-origin:${cx}px ${cy}px;opacity:${sel && !esta ? .25 : 1}"/>`;
      offset += dashLen;
      const catLabel = catNombre(cat) || cat;
      const n = _statGastos.filter(e => e.cat === cat).length;
      legendContent += `<button type="button" class="legend-item stat-sel" onclick="elegirStatCat('${cat}')" aria-expanded="${esta}" aria-label="${catLabel}, ${formatoImporte(amt, base)}, ${(pct*100).toFixed(0)}%, ${nGastosTexto(n)}"><div class="legend-dot" style="background:${color}"></div><span>${icon} ${catLabel}</span><span class="u-ml-auto u-fw-700 u-fs-sm">${formatoImporte(amt, base)}</span><span class="legend-pct u-ml-0 u-minw-34 u-t-right">${(pct*100).toFixed(0)}%</span><span class="stat-chev">${icono('abajo', 16)}</span></button>`;
      if (esta) legendContent += detalleStat(_statGastos.filter(e => e.cat === cat), base, 'cat', catLabel);
    });
  }
  if(cats.length===0) legendContent = `<div class="u-c-muted u-fs-sm u-t-center u-p-8">${t('estadisticas.sin_gastos_aun')}</div>`;
  svg.innerHTML = svgContent;
  svg.setAttribute('aria-hidden', 'true');   // la lista de debajo hace lo mismo y se lee mejor
  legend.innerHTML = legendContent;
  legend.classList.toggle('stats-con-sel', !!_statSel.cat);
  // En el centro, lo de la categoría elegida
  const centro = document.getElementById('donutCenter'), rotulo = centro.nextElementSibling;
  if (_statSel.cat && catMap[_statSel.cat] != null) {
    centro.textContent = formatoImporte(catMap[_statSel.cat], base);
    if (rotulo) rotulo.textContent = catNombre(_statSel.cat) || _statSel.cat;
  } else if (rotulo) rotulo.textContent = t('estadisticas.total');
  ajustarCentroDona();
}

// ── Estadísticas: desglose al tocar una categoría o un pagador ──
let _statSel = { grupo: null, cat: null, payer: null };
let _statGastos = [];
const catNombre = c => ({ food: t('comun.comida'), transport: t('comun.transporte'), hotel: t('comun.alojamiento'), activity: t('comun.actividad'), other: t('comun.otro') })[c];
function elegirStatCat(cat) { _statSel.cat = _statSel.cat === cat ? null : cat; renderStats(); }
function elegirStatPagador(i) {
  const nombre = (_statPagadores[i] || [])[0];
  _statSel.payer = _statSel.payer === nombre ? null : nombre; renderStats();
}
let _statPagadores = [];
function detalleStat(lista, base, tipo, titulo) {
  const orden = [...lista].sort((a, b) => (b.baseAmt || 0) - (a.baseAmt || 0));
  const total = orden.reduce((acc, e) => acc + (Number(e.baseAmt) || 0), 0);
  const filas = orden.map(e => {
    const nombre = escaparHtml(e.desc || e.description || t('comun.sin_descripcion'));
    const meta = tipo === 'cat'
      ? `${escaparHtml(e.payer || e.payer_name || '')} · ${fmtDate(e.date || e.expense_date)}`
      : `${catNombre(e.cat) || t('comun.otro')} · ${fmtDate(e.date || e.expense_date)}`;
    return `<button type="button" class="stat-gasto" onclick="openGasto(${e.idx},'stats')">
      <span class="exp-ico ${CAT_CSS[e.cat] || 'c-other'}">${iconoCat(e.cat, 15)}</span>
      <span class="stat-gasto-info"><span class="stat-gasto-nombre u-d-block">${nombre}</span><span class="stat-gasto-meta u-d-block">${meta}</span></span>
      <span class="stat-gasto-imp">${formatoImporte((Number(e.baseAmt) || 0), base)}</span></button>`;
  }).join('');
  const n = orden.length;
  return `<div class="stat-detalle" role="region" aria-label="${t('estadisticas.gastos_de', { titulo: escaparHtml(titulo) })}">
    <div class="stat-det-cab">${nGastosTexto(n)} · ${formatoImporte(total, base)}</div>${filas}</div>`;
}

function renderPayerBars(payerMap, total, base) {
  const el = document.getElementById('payerBars');
  const sorted = Object.entries(payerMap).sort((a,b)=>b[1]-a[1]);
  if(sorted.length===0){el.innerHTML=`<div class="u-c-muted u-fs-sm u-t-center u-p-8">${t('estadisticas.sin_gastos_aun')}</div>`;return;}
  const max = sorted[0][1];
  _statPagadores = sorted;
  el.classList.toggle('stats-con-sel', !!_statSel.payer);
  el.innerHTML = sorted.map(([name,amt],i)=>{
    const esta = _statSel.payer === name;
    const suyos = _statGastos.filter(e => (e.payer || e.payer_name) === name);
    return `<button type="button" class="bar-row stat-sel" onclick="elegirStatPagador(${i})" aria-expanded="${esta}" aria-label="${t('estadisticas.pago_aria', { name: escaparHtml(name), importe: formatoImporte(amt, base) })}, ${nGastosTexto(suyos.length)}">
      <div class="bar-name">${escaparHtml(name)}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${max?((amt/max)*100).toFixed(1):0}%"></div></div>
      <div class="bar-val">${formatoImporte(amt, base)}</div>
      <span class="stat-chev">${icono('abajo', 16)}</span>
    </button>${esta ? detalleStat(suyos, base, 'payer', name) : ''}`;
  }).join('');
}

// El importe del centro de la dona se encoge si es largo, para no salirse del anillo
function ajustarCentroDona() {
  const c = document.getElementById('donutCenter'); if (!c) return;
  const n = c.textContent.length;
  c.classList.toggle('largo', n > 8 && n <= 11);
  c.classList.toggle('muy-largo', n > 11);
}
