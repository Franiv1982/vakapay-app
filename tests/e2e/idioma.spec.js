// Idioma de la app (#72, fase 1): base de traducciones, detección y Cuenta → Idioma
const { test, expect, api, crearUsuario, entrar, WEB } = require('./ayudas');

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

test('móvil en inglés: se detecta, pero de momento sigue en español (el inglés llega en la fase 2)', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { get: () => ['en-GB', 'en'] });
    Object.defineProperty(navigator, 'language', { get: () => 'en-GB' });
  });
  await page.goto(`${WEB}/login.html`);
  expect(await page.evaluate(() => ({ disp: idioma.delDispositivo(), actual: idioma.actual() }))).toEqual({ disp: 'en', actual: 'es' });
});

test('Cuenta → Idioma: elegir se guarda en la cuenta; el inglés aparece como «Muy pronto»', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await entrar(page, ana);
  await page.click('[data-page="page-cuenta"]');
  await expect(page.locator('#resumenIdioma')).toHaveText('Automático (Español)');
  await page.click('#btnIdioma');
  const ventana = page.locator('#modalIdioma');
  await expect(ventana).toHaveClass(/open/);
  await expect(ventana.locator('[data-idioma-opcion="auto"]')).toHaveAttribute('aria-checked', 'true');
  await expect(ventana.locator('[data-idioma-opcion="en"]')).toBeDisabled();
  await expect(ventana.locator('[data-idioma-opcion="en"]')).toContainText('Muy pronto');

  await ventana.locator('[data-idioma-opcion="es"]').click();
  await expect(page.locator('#toast')).toContainText('Idioma guardado');
  await expect(page.locator('#resumenIdioma')).toHaveText('Español');
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe('es');

  await ventana.locator('[data-idioma-opcion="auto"]').click();
  await expect.poll(async () => (await api(request, 'GET', '/users/me', null, ana.token)).datos.idioma).toBe(null);
  expect((await api(request, 'PATCH', '/users/me', { idioma: 'fr' }, ana.token)).status).toBe(400);
});
