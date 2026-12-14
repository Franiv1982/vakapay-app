// Detalles de aspecto que ya fallaron una vez
const { test, expect, api, crearUsuario, crearGrupo, entrar, CLAVE } = require('./ayudas');

test('tema claro: «Descargar» del visor del comprobante se ve (texto claro sobre negro)', async ({ page, request }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const ana = await crearUsuario(request);
  await entrar(page, ana);
  await page.evaluate(() => { document.getElementById('visorTicketModal').style.display = 'flex'; });
  const color = await page.locator('#visorTicketModal .btn-outline').evaluate(b => getComputedStyle(b).color);
  expect(color).toBe('rgb(242, 242, 242)');
});

test('el selector de grupo queda centrado en la cabecera de Estadísticas', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await crearGrupo(request, ana);
  await entrar(page, ana);
  await page.click('[data-page="page-stats"]');
  await page.waitForTimeout(300);
  const [centroSel, centroCab] = await page.evaluate(() => {
    const b = document.getElementById('hbadge').getBoundingClientRect(), d = document.querySelector('.page.active .det-bar').getBoundingClientRect();
    return [b.top + b.height / 2, d.top + d.height / 2];
  });
  expect(Math.abs(centroSel - centroCab)).toBeLessThanOrEqual(1);
});

test('tras cerrar sesión, la carga muestra tantas tarjetas grises como grupos', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await crearGrupo(request, ana, { nombre: 'Uno' });
  await crearGrupo(request, ana, { nombre: 'Dos' });
  await entrar(page, ana);                                   // la app recuerda que son 2
  await page.evaluate(() => confirmLogout());
  await page.waitForURL(/login\.html/);
  // Servidor lento para ver la carga
  await page.route('**/api/v1/groups', async route => { await new Promise(r => setTimeout(r, 2500)); await route.fallback(); });
  // Cerrar sesión anula esa sesión en el servidor: se vuelve a entrar con una nueva
  const { datos } = await api(request, 'POST', '/auth/login', { email: ana.email, password: CLAVE });
  await page.evaluate(t => localStorage.setItem('vp_token', t), datos.token);
  await page.goto('https://vakapay-app.vercel.app/index.html');
  await expect(page.locator('#groupsList .sk-card')).toHaveCount(2);
});

test('Cuenta: tocar la foto de perfil la muestra en grande; se cierra tocando, con Escape o con atrás', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  const fs = require('fs'), path = require('path');
  const foto = fs.readFileSync(path.join(__dirname, '../../public/logo_vakapay.png'));
  await request.put(`${process.env.VP_API_PRUEBAS}/api/v1/users/me/avatar`, {
    headers: { Authorization: `Bearer ${ana.token}` },
    multipart: { avatar: { name: 'foto.png', mimeType: 'image/png', buffer: foto } },
  });
  await entrar(page, ana);
  await page.click('[data-page="page-cuenta"]');
  const capa = page.locator('#fotoPerfilModal');
  await page.locator('#avatarDisplay').click();
  await expect(capa).toBeVisible();
  await capa.click({ position: { x: 10, y: 10 } });
  await expect(capa).toBeHidden();
  await page.locator('#avatarDisplay').click();
  await page.keyboard.press('Escape');
  await expect(capa).toBeHidden();
  await page.locator('#avatarDisplay').click();
  await page.evaluate(() => manejarAtras());
  await expect(capa).toBeHidden();
  await expect(page.locator('.page.active')).toHaveId('page-cuenta');
});

test('Amigos: en la ficha, tocar la foto del amigo la amplía; atrás la cierra y la ficha sigue abierta', async ({ page, request }) => {
  const { api } = require('./ayudas');
  const ana = await crearUsuario(request);
  const { datos: amigo } = await api(request, 'POST', '/friends', { name: 'Pepe' }, ana.token);
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  await api(request, 'PATCH', `/friends/${amigo.id}`, { avatar_url: PNG }, ana.token);
  await entrar(page, ana);
  await page.click('[data-page="page-amigos"]');
  await page.evaluate(() => openFriendModal(friends.findIndex(f => f.name === 'Pepe')));
  const foto = page.locator('#friendModalAvatar');
  await expect(foto).toHaveAttribute('aria-label', 'Ver la foto en grande');
  await foto.click();
  await expect(page.locator('#fotoPerfilModal')).toBeVisible();
  await page.evaluate(() => manejarAtras());
  await expect(page.locator('#fotoPerfilModal')).toBeHidden();
  await expect(page.locator('#friendModal')).toBeVisible();
});
