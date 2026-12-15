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

  // Inglés: se guarda y la app se vuelve a cargar en inglés
  await ventana.locator('[data-idioma-opcion="en"]').click();
  await expect(page.locator('.nav-btn[data-page="page-cuenta"]')).toContainText('ACCOUNT');
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe('en');

  await page.click('[data-page="page-cuenta"]');
  await page.click('#btnIdioma');
  await page.locator('#modalIdioma [data-idioma-opcion="auto"]').click();
  await expect(page.locator('.nav-btn[data-page="page-cuenta"]')).toContainText('CUENTA');
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe(null);
  expect((await api(request, 'PATCH', '/users/me', { idioma: 'fr' }, ana.token)).status).toBe(400);
});
