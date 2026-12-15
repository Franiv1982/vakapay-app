// Idioma de la app (#72): traducciones, detección, Cuenta → Idioma y la app en inglés
const { test, expect, api, crearUsuario, crearGrupo, entrar, WEB } = require('./ayudas');

test('t(): texto en el idioma actual, variables y vuelta al español si falta', async ({ page }) => {
  await page.goto(`${WEB}/login.html`);
  const r = await page.evaluate(() => ({
    idioma: idioma.actual(),
    titulo: t('idioma.titulo'),
    variable: t('idioma.auto_resumen', { idioma: 'Español' }),
    falta: t('no.existe'),
    lang: document.documentElement.lang,
  }));
  expect(r).toEqual({ idioma: 'es', titulo: 'Idioma', variable: 'Automático (Español)', falta: 'no.existe', lang: 'es' });
});

const movilEnIngles = page => page.addInitScript(() => {
  Object.defineProperty(navigator, 'languages', { get: () => ['en-GB', 'en'] });
  Object.defineProperty(navigator, 'language', { get: () => 'en-GB' });
});

test('móvil en inglés: el acceso sale en inglés (textos, placeholders, países)', async ({ page }) => {
  await movilEnIngles(page);
  await page.goto(`${WEB}/login.html`);
  expect(await page.evaluate(() => ({ disp: idioma.delDispositivo(), actual: idioma.actual(), lang: document.documentElement.lang }))).toEqual({ disp: 'en', actual: 'en', lang: 'en' });
  await expect(page.getByRole('button', { name: 'Sign up' })).toBeVisible();
  await page.getByRole('button', { name: 'Log in' }).first().click();
  await expect(page.locator('#login-email')).toHaveAttribute('placeholder', 'e.g. your.email@gmail.com');
  // Los nombres de los países los da el navegador
  expect(await page.evaluate(() => PAISES.find(p => p.code === '+34').name)).toBe('Spain');
});

test('app en inglés: textos, importes (€1,234.50), fechas, categorías y mensajes', async ({ page, request }) => {
  await movilEnIngles(page);
  const ana = await crearUsuario(request, 'Ana');
  await crearGrupo(request, ana, { nombre: 'Trip', miembros: ['Bea'], gasto: { desc: 'Hotel', importe: 1234.5, cat: 'hotel' } });
  await entrar(page, ana);
  await expect(page.locator('.nav-btn[data-page="page-grupos"]')).toContainText('GROUPS');
  await expect(page.locator('#groupsList')).toContainText('€1,234.50');
  await expect(page.locator('#groupsList')).toContainText('2 members');
  await page.locator('#groupsList .group-card').first().click();
  await expect(page.locator('#resumenSaldo')).toContainText('You’re owed');
  await expect(page.locator('#resumenSaldo')).toContainText('€617.25');
  await page.click('[data-page="page-cuenta"]');
  await expect(page.locator('#resumenIdioma')).toHaveText('Automatic (English)');
  await expect(page.locator('#versionApp')).toHaveText('VakaPay · web version');
  expect(await page.evaluate(() => [fmtDate('2026-03-05'), formatoImporte(-3, 'USD'), t('no.existe')])).toEqual(['05/03/2026', '−US$3.00', 'no.existe']);
});

test('Cuenta → Idioma: elegir se guarda en la cuenta y cambia la app', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await entrar(page, ana);
  await page.click('[data-page="page-cuenta"]');
  await expect(page.locator('#resumenIdioma')).toHaveText('Automático (Español)');
  await page.click('#btnIdioma');
  const ventana = page.locator('#modalIdioma');
  await expect(ventana).toHaveClass(/open/);
  await expect(ventana.locator('[data-idioma-opcion="auto"]')).toHaveAttribute('aria-checked', 'true');
  await expect(ventana.locator('[data-idioma-opcion="en"]')).toBeEnabled();

  await ventana.locator('[data-idioma-opcion="es"]').click();
  await expect(page.locator('#toast')).toContainText('Idioma guardado');
  await expect(page.locator('#resumenIdioma')).toHaveText('Español');
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe('es');

  // Inglés: la app se traduce al momento, sin recargar, y la ventana sigue abierta
  await page.evaluate(() => { window.sinRecargar = true; });
  await ventana.locator('[data-idioma-opcion="en"]').click();
  await expect(page.locator('#toast')).toContainText('Language saved');
  await expect(page.locator('.nav-btn[data-page="page-cuenta"]')).toContainText('ACCOUNT');
  await expect(ventana).toHaveClass(/open/);
  await expect(ventana.locator('.modal-title')).toContainText('Language');
  await expect(page.locator('#resumenIdioma')).toHaveText('English');
  await expect(page.locator('#resumenTema')).toHaveText('Automatic');
  await expect(page.locator('#groupsList')).toContainText('You don’t have any groups yet');
  // Los nombres de los idiomas no se dejan traducir al navegador
  await expect(ventana.locator('[data-idioma-opcion="en"] [translate="no"]')).toHaveText('English');
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe('en');

  // Y de vuelta a español (automático), también sin recargar
  await ventana.locator('[data-idioma-opcion="auto"]').click();
  await expect(page.locator('.nav-btn[data-page="page-cuenta"]')).toContainText('CUENTA');
  await expect(ventana.locator('.modal-title')).toContainText('Idioma');
  await expect(page.locator('#resumenIdioma')).toHaveText('Automático (Español)');
  expect(await page.evaluate(() => window.sinRecargar)).toBe(true);
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe(null);
  expect((await api(request, 'PATCH', '/users/me', { idioma: 'fr' }, ana.token)).status).toBe(400);
});

test('actividad y avisos del chat: se guardan como evento y cada uno los lee en su idioma', async ({ page, request }) => {
  const ana = await crearUsuario(request, 'Ana');
  await crearGrupo(request, ana, { nombre: 'Viaje', miembros: ['Bea'], gasto: { desc: 'Cena', importe: 1234.5, cat: 'food' } });
  const API = process.env.VP_API_PRUEBAS || 'http://localhost:3999';
  const pedir = async (ruta, idioma) => (await request.fetch(`${API}/api/v1${ruta}`, {
    headers: { Authorization: `Bearer ${ana.token}`, ...(idioma ? { 'X-Idioma': idioma } : {}) } })).json();
  // Sin idioma (versiones antiguas de la app): en español, como siempre
  expect((await pedir('/activity')).map(a => a.message)).toContain('Ana registró "Cena" · 1.234,50 € (pagó Ana) en "Viaje"');
  const en = (await pedir('/activity', 'en')).map(a => a.message);
  expect(en).toContain('Ana added "Cena" · €1,234.50 (paid by Ana) in "Viaje"');
  expect(en).toContain('You added Bea to the group "Viaje"');
  expect(en).toContain('Group "Viaje" created');
  const grupos = await pedir('/groups');
  const g = (grupos.groups || grupos)[0];
  const chat = (await pedir(`/groups/${g.id}/chat`, 'en')).mensajes.filter(m => m.tipo === 'sistema').map(m => m.texto);
  expect(chat).toContain('➕ Ana added Bea to the group');
  expect(chat).toContain('🧾 Ana added "Cena" · €1,234.50 (paid by Ana)');

  // En la app: al cambiar a inglés, la actividad se vuelve a pedir y sale en inglés
  await entrar(page, ana);
  await page.click('[data-page="page-cuenta"]'); await page.click('#btnIdioma');
  await page.locator('#modalIdioma [data-idioma-opcion="en"]').click();
  await expect(page.locator('#toast')).toContainText('Language saved');
  await page.evaluate(() => cerrarVentanaCuenta());
  await page.click('[data-page="page-actividad"]');
  await expect(page.locator('#activityList')).toContainText('You added Bea to the group "Viaje"');
});

test('mensajes del servidor en el idioma de la app', async ({ request }) => {
  const ana = await crearUsuario(request, 'Ana');
  const API = process.env.VP_API_PRUEBAS || 'http://localhost:3999';
  const pedir = async (ruta, idioma, cuerpo) => (await request.fetch(`${API}/api/v1${ruta}`, {
    method: cuerpo ? 'POST' : 'GET', ...(cuerpo ? { data: cuerpo } : {}),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ana.token}`, ...(idioma ? { 'X-Idioma': idioma } : {}) } })).json();
  expect((await pedir('/groups/999999/chat', 'en')).error).toBe('Group not found');
  expect((await pedir('/groups/999999/chat')).error).toBe('Grupo no encontrado');
  expect((await pedir('/groups', 'en', { name: '' })).error).toBe('Enter the group name and pick the start and end dates');
  const login = await (await request.fetch(`${API}/api/v1/auth/login`, { method: 'POST', data: { email: ana.email, password: 'mal' },
    headers: { 'Content-Type': 'application/json', 'X-Idioma': 'en' } })).json();
  expect(login.error).not.toMatch(/[áéíóú]|contraseña|correo/);
});
