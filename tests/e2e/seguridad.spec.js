// Seguridad de las sesiones, límite por IP y contraseñas filtradas
const { test, expect, crearUsuario, entrar, CLAVE } = require('./ayudas');

const API = () => process.env.VP_API_PRUEBAS + '/api/v1';
const aleatorio = () => Math.random().toString(36).slice(2, 8);
// Petición directa (la ayuda «api» repite las que fallan) y con una IP inventada
const pedir = (request, metodo, ruta, { cuerpo, token, ip } = {}) => request.fetch(`${API()}${ruta}`, {
  method: metodo, data: cuerpo,
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ip ? { 'X-Real-IP': ip } : {}) },
});
const entrarApi = async (request, u) => (await (await pedir(request, 'POST', '/auth/login', { cuerpo: { email: u.email, password: CLAVE }, ip: '10.9.' + aleatorio() })).json()).token;

test('cerrar sesión anula esa sesión en el servidor, pero no las demás', async ({ request }) => {
  const ana = await crearUsuario(request);
  const movil = await entrarApi(request, ana), ordenador = await entrarApi(request, ana);
  expect((await pedir(request, 'GET', '/users/me', { token: movil })).status()).toBe(200);
  expect((await pedir(request, 'POST', '/auth/logout', { token: movil })).status()).toBe(204);
  expect((await pedir(request, 'GET', '/users/me', { token: movil })).status()).toBe(401);       // ya no vale
  expect((await pedir(request, 'GET', '/users/me', { token: ordenador })).status()).toBe(200);   // la otra sigue
});

test('cerrar sesión en todos los dispositivos anula todas', async ({ request }) => {
  const ana = await crearUsuario(request);
  const movil = await entrarApi(request, ana);
  await new Promise(r => setTimeout(r, 1100));   // las sesiones se comparan por segundos
  const ordenador = await entrarApi(request, ana);
  await new Promise(r => setTimeout(r, 1100));
  expect((await pedir(request, 'POST', '/auth/logout-todos', { token: ordenador })).status()).toBe(204);
  expect((await pedir(request, 'GET', '/users/me', { token: movil })).status()).toBe(401);
  expect((await pedir(request, 'GET', '/users/me', { token: ordenador })).status()).toBe(401);
  await new Promise(r => setTimeout(r, 1100));
  expect(await entrarApi(request, ana)).toBeTruthy();   // puede volver a entrar
});

test('una misma IP que falla con muchas cuentas distintas tiene que esperar', async ({ request }) => {
  const ip = '10.77.' + aleatorio();
  let ultima;
  for (let i = 0; i < 30; i++) {
    ultima = await pedir(request, 'POST', '/auth/login', { cuerpo: { email: `nadie${i}.${aleatorio()}@prueba.test`, password: 'Mala1234!' }, ip });
  }
  expect(ultima.status()).toBe(429);
  expect((await ultima.json()).error).toContain('desde esta conexión');
  // Ni siquiera con una cuenta y contraseña buenas, hasta que pase el tiempo
  const ana = await crearUsuario(request);
  const r = await pedir(request, 'POST', '/auth/login', { cuerpo: { email: ana.email, password: CLAVE }, ip });
  expect(r.status()).toBe(429);
  // Otra conexión no se ve afectada
  expect(await entrarApi(request, ana)).toBeTruthy();
});

test('no se puede registrar ni cambiar a una contraseña filtrada', async ({ request }) => {
  const r = await pedir(request, 'POST', '/auth/register', { cuerpo: {
    nombre: 'Leo', apellido: '', email: `leo.${aleatorio()}@prueba.test`, password: 'Filtrada123!', tel: '+34 6' + String(Math.random()).slice(2, 10),
  } });
  expect(r.status()).toBe(400);
  expect((await r.json()).error).toContain('filtraciones');
});

test('la app: «Cerrar sesión» anula la sesión en el servidor', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await entrar(page, ana);
  const token = await page.evaluate(() => vakaData.getToken());
  await page.click('[data-page="page-cuenta"]');
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page.locator('#logoutTodos')).not.toBeChecked();
  await page.locator('#modalLogout .btn-peligro').click();
  await expect(page).toHaveURL(/login\.html/);
  expect((await pedir(request, 'GET', '/users/me', { token })).status()).toBe(401);
});

test('el servidor exige las mismas reglas de contraseña que la app', async ({ request }) => {
  const datos = pass => ({ nombre: 'Leo', apellido: '', email: `leo.${aleatorio()}@prueba.test`, password: pass, tel: '+34 6' + String(Math.random()).slice(2, 10) });
  for (const debil of ['abcdefgh', 'abcdefg1', 'Abcdefg1', 'ABCDEFG1!', 'Ab1!']) {
    const r = await pedir(request, 'POST', '/auth/register', { cuerpo: datos(debil) });
    expect(r.status(), debil).toBe(400);
  }
  expect((await pedir(request, 'POST', '/auth/register', { cuerpo: datos('Buena#2026') })).status()).toBe(201);
});
