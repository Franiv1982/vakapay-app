// scripts/comprobar.js — Comprobaciones de la web que ESLint no puede hacer solo
// ================================================================
// La web son scripts clásicos: todo lo que se declara arriba en un archivo es
// global y lo usan los demás, y el HTML llama a funciones con onclick="…".
// ESLint revisa cada archivo por separado; esto mira cada página entera:
//
//   1. Todos los .js de public/ se pueden leer (sin errores de sintaxis).
//   2. En cada página (index.html, login.html) no hay dos funciones o variables
//      globales con el mismo nombre en archivos distintos (la segunda pisaría
//      a la primera sin avisar).
//   3. Cada onclick="…", oninput="…", etc. (en el HTML y en las plantillas de
//      JS) llama a funciones que existen en esa página.
//   4. Cada clase u-… que se usa existe en css/utilidades.css.
//   5. Los archivos que cargan las páginas (<script src>, <link href>) existen.
//   6. www/ es copia exacta de public/ (si no: «node scripts/sync-www.js»).
//   7. Textos (idiomas/es.js y en.js): cada clave que usa el HTML (data-i18n…)
//      o el JS (t('clave')) existe en los dos idiomas, con las mismas {variables};
//      el texto del HTML es idéntico al de es.js, y no sobran claves sin usar.
//
// Uso: npm run comprobar   (sale con error si algo falla)
// ================================================================
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const globals = require('globals');

const RAIZ = path.join(__dirname, '..');
const PUBLIC = path.join(RAIZ, 'public');
const TERCEROS = new Set(['jspdf.umd.min.js', 'libphonenumber-min.js']);
const errores = [];
const fallo = (msg) => errores.push(msg);
const leer = (f) => fs.readFileSync(f, 'utf8');
const rel = (f) => path.relative(RAIZ, f);

function parsear(codigo, origen) {
  try { return acorn.parse(codigo, { ecmaVersion: 2022, sourceType: 'script', locations: true }); }
  catch (e) { fallo(`${origen}: error de sintaxis (${e.message})`); return null; }
}

// Nombres que un script declara arriba del todo (y los window.x = …)
function globalesDe(ast) {
  const nombres = [];
  if (!ast) return nombres;
  for (const n of ast.body) {
    if ((n.type === 'FunctionDeclaration' || n.type === 'ClassDeclaration') && n.id) nombres.push([n.id.name, n.loc.start.line]);
    if (n.type === 'VariableDeclaration') for (const d of n.declarations) if (d.id.type === 'Identifier') nombres.push([d.id.name, n.loc.start.line]);
  }
  return nombres;
}
function asignadosAWindow(codigo) {
  return [...codigo.matchAll(/\bwindow\.([A-Za-z_$][\w$]*)\s*=(?!=)/g)].map(m => m[1]);
}

// ── 1. Sintaxis de todos los .js propios ─────────────────────────
function jsPropios(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...jsPropios(f));
    else if (e.name.endsWith('.js') && !TERCEROS.has(e.name)) out.push(f);
  }
  return out;
}
const astDe = new Map();
for (const f of jsPropios(PUBLIC)) astDe.set(f, parsear(leer(f), rel(f)));

// ── 2, 3 y 5. Cada página ────────────────────────────────────────
const NAVEGADOR = new Set([...Object.keys(globals.browser), ...Object.keys(globals.builtin)]);
const PALABRAS = new Set(['if', 'for', 'while', 'switch', 'return', 'typeof', 'function', 'new', 'catch', 'await', 'async', 'void', 'delete', 'in', 'of', 'do', 'else']);

// Llamadas «nombre(» que no van detrás de un punto (las de objeto no se pueden comprobar)
function llamadasEn(codigo) {
  const sinTextos = codigo.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g, "''");
  return [...sinTextos.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[2]).filter(n => !PALABRAS.has(n));
}

function comprobarPagina(nombreHtml) {
  const fHtml = path.join(PUBLIC, nombreHtml);
  const html = leer(fHtml);
  const definidos = new Map();          // nombre → dónde
  const window_ = new Set();
  // Scripts en el orden de la página: externos e internos
  const reScript = /<script(?:\s+src="([^"]+)")?[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = reScript.exec(html))) {
    let codigo, origen, desfase = 0;
    if (m[1]) {
      if (/^https?:/.test(m[1])) continue;
      const f = path.join(PUBLIC, m[1]);
      if (!fs.existsSync(f)) { fallo(`${nombreHtml}: carga «${m[1]}», que no existe`); continue; }
      if (TERCEROS.has(path.basename(f))) continue;
      codigo = leer(f); origen = m[1];
    } else {
      codigo = m[2];
      desfase = html.slice(0, m.index).split('\n').length - 1;   // para dar la línea real del .html
      origen = nombreHtml;
    }
    const ast = astDe.get(path.join(PUBLIC, m[1] || '')) || parsear(codigo, origen);
    for (const [n, l] of globalesDe(ast)) {
      if (definidos.has(n)) fallo(`${nombreHtml}: «${n}» está declarado dos veces: ${definidos.get(n)} y ${origen}:${l + desfase} (el segundo pisa al primero)`);
      else definidos.set(n, `${origen}:${l + desfase}`);
    }
    asignadosAWindow(codigo).forEach(n => window_.add(n));
  }
  // <link href> propios
  for (const [, href] of html.matchAll(/<link[^>]+href="([^"]+)"/g)) {
    if (/^https?:/.test(href)) continue;
    if (!fs.existsSync(path.join(PUBLIC, href))) fallo(`${nombreHtml}: enlaza «${href}», que no existe`);
  }
  // Manejadores on…="…": en el HTML y, para index.html, en las plantillas de js/
  const fuentes = [[nombreHtml, html]];
  if (nombreHtml === 'index.html') for (const f of astDe.keys()) if (f.includes(`${path.sep}js${path.sep}`)) fuentes.push([rel(f), leer(f)]);
  const existe = (n) => definidos.has(n) || window_.has(n) || NAVEGADOR.has(n);
  for (const [origen, texto] of fuentes) {
    for (const mm of texto.matchAll(/\son[a-z]+="([^"]*)"/g)) {
      const linea = texto.slice(0, mm.index).split('\n').length;
      for (const n of llamadasEn(mm[1].replace(/\$\{[^}]*\}/g, '0'))) {
        if (!existe(n)) fallo(`${origen}:${linea}: el HTML llama a «${n}()», que no existe en ${nombreHtml}`);
      }
    }
  }
  return definidos;
}
comprobarPagina('index.html');
comprobarPagina('login.html');

// ── 4. Clases u-… ────────────────────────────────────────────────
const utilidades = new Set([...leer(path.join(PUBLIC, 'css/utilidades.css')).matchAll(/\.(u-[\w-]+)\{/g)].map(m => m[1]));
const usoUtil = (f) => {
  for (const mm of leer(f).matchAll(/class="([^"]*)"/g)) {
    for (const c of mm[1].replace(/\$\{[^}]*\}/g, ' ').split(/\s+/)) {
      if (c.startsWith('u-') && !utilidades.has(c)) fallo(`${rel(f)}: usa la clase «${c}», que no está en css/utilidades.css`);
    }
  }
};
['index.html', 'login.html'].forEach(h => usoUtil(path.join(PUBLIC, h)));
for (const f of astDe.keys()) usoUtil(f);

// ── 6. www/ igual que public/ ────────────────────────────────────
const WWW = path.join(RAIZ, 'www');
function archivos(dir, base = dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...archivos(f, base)); else out.push(path.relative(base, f));
  }
  return out;
}
if (fs.existsSync(WWW)) {
  const enWww = new Set(archivos(WWW));
  for (const f of archivos(PUBLIC)) {
    if (!enWww.has(f)) fallo(`www/ no tiene «${f}» (ejecuta: node scripts/sync-www.js)`);
    else if (!fs.readFileSync(path.join(PUBLIC, f)).equals(fs.readFileSync(path.join(WWW, f)))) fallo(`www/${f} no es igual que public/${f} (ejecuta: node scripts/sync-www.js)`);
  }
}

// ── 7. Textos en los dos idiomas ─────────────────────────────────
const vm = require('vm');
const TEXTOS = {};
for (const id of ['es', 'en']) {
  const caja = { window: {} };
  vm.runInNewContext(leer(path.join(PUBLIC, `idiomas/${id}.js`)), caja);
  TEXTOS[id] = caja.window.TEXTOS[id];
}
const normal = (x) => String(x).replace(/\s+/g, ' ').trim();
const desHtml = (x) => x.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, '\u00a0');
const usadas = new Set();
const prefijosDinamicos = new Set();
for (const h of ['index.html', 'login.html']) {
  const html = leer(path.join(PUBLIC, h));
  // Texto de elementos con data-i18n: tiene que ser el de es.js
  for (const m of html.matchAll(/<[a-z][^>]*\sdata-i18n="([\w.]+)"[^>]*>([^<]*)</g)) {
    usadas.add(m[1]);
    if (TEXTOS.es[m[1]] !== undefined && normal(desHtml(m[2])) !== normal(TEXTOS.es[m[1]])) fallo(`${h}: el texto de data-i18n="${m[1]}" no es el de es.js («${normal(m[2]).slice(0, 50)}»)`);
  }
  // Atributos traducibles
  for (const tag of html.matchAll(/<[a-z][^>]*>/g)) {
    for (const m of tag[0].matchAll(/\sdata-i18n-(placeholder|aria-label|title|alt)="([\w.]+)"/g)) {
      usadas.add(m[2]);
      const val = (tag[0].match(new RegExp(`\\s${m[1]}="([^"]*)"`)) || [])[1];
      if (TEXTOS.es[m[2]] !== undefined && normal(desHtml(val || '')) !== normal(TEXTOS.es[m[2]])) fallo(`${h}: el ${m[1]} de «${m[2]}» no es el de es.js`);
    }
  }
}
const codigoJs = [...astDe.keys()].map(f => [f, leer(f)]);
for (const h of ['index.html', 'login.html']) codigoJs.push([path.join(PUBLIC, h), [...leer(path.join(PUBLIC, h)).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n')]);
for (const [f, codigo] of codigoJs) {
  if (/idiomas[\\/]/.test(f) || f.endsWith('idioma.js')) continue;
  for (const m of codigo.matchAll(/\bt\('([\w.]+)'(\s*\+)?/g)) {
    if (m[2] || m[1].endsWith('.')) { prefijosDinamicos.add(m[1]); continue; }
    usadas.add(m[1]);
    if (TEXTOS.es[m[1]] === undefined) fallo(`${rel(f)}: usa t('${m[1]}'), que no está en idiomas/es.js`);
  }
}
const vars = (x) => new Set([...String(x).matchAll(/\{(\w+)\}/g)].map(m => m[1]));
for (const k of usadas) if (TEXTOS.es[k] === undefined && !k.startsWith('idioma.')) fallo(`El HTML usa la clave «${k}», que no está en idiomas/es.js`);
for (const [k, v] of Object.entries(TEXTOS.es)) {
  if (TEXTOS.en[k] === undefined) { fallo(`idiomas/en.js: falta «${k}»`); continue; }
  const ve = vars(v);
  for (const x of vars(TEXTOS.en[k])) if (!ve.has(x)) fallo(`idiomas/en.js: «${k}» usa {${x}}, que no existe en español`);
  if (!usadas.has(k) && ![...prefijosDinamicos].some(p => k.startsWith(p))) fallo(`idiomas/es.js: la clave «${k}» no se usa en ningún sitio`);
}
for (const k of Object.keys(TEXTOS.en)) if (TEXTOS.es[k] === undefined) fallo(`idiomas/en.js: sobra «${k}» (no está en es.js)`);

// ── Resultado ────────────────────────────────────────────────────
if (errores.length) {
  console.error(`✗ ${errores.length} problema(s):\n` + errores.map(e => '  · ' + e).join('\n'));
  process.exit(1);
}
console.log(`✓ Todo bien: ${astDe.size} archivos JS, 2 páginas, ${utilidades.size} clases de utilidad, ${Object.keys(TEXTOS.es).length} textos en es y en, www/ al día.`);
