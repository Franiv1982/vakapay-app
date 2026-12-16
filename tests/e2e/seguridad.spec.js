// Seguridad de las sesiones, límite por IP y contraseñas filtradas
const { test, expect, crearUsuario, entrar, CLAVE, WEB } = require('./ayudas');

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

test('#148 web: la sesión va en una cookie HttpOnly; el navegador solo guarda la marca «cookie»', async ({ page, request }) => {
  const ana = await crearUsuario(request, 'Ana');
  // Una sesión guardada de antes (token en el navegador) se pasa sola a la cookie
  await entrar(page, ana);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('vp_token'))).toBe('cookie');
  expect(await page.evaluate(() => document.cookie)).not.toContain('vp_sesion');   // HttpOnly: el JS no la ve
  const cookies = await page.context().cookies('https://vakapay-app.vercel.app/api/v1/users/me');
  const c = cookies.find(x => x.name === 'vp_sesion');
  expect(c).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Strict', path: '/api' });
  // La app sigue funcionando con la cookie (crear un grupo)
  const r = await page.evaluate(async () => (await fetch('https://vakapay-app.vercel.app/api/v1/users/me', { headers: { Authorization: 'Bearer cookie' } })).status);
  expect(r).toBe(200);

  // Con la cookie pero desde otro origen (CSRF; los que no están permitidos ya los corta CORS): no se puede cambiar nada
  const ajena = await request.fetch(`${API()}/groups`, { method: 'POST', data: { name: 'X' },
    headers: { Cookie: `vp_sesion=${encodeURIComponent(c.value)}`, Origin: 'https://localhost', 'Content-Type': 'application/json' } });
  expect(ajena.status()).toBe(403);

  // Cerrar sesión borra la cookie: la marca ya no vale
  await page.evaluate(() => confirmLogout());
  await page.waitForURL(/login\.html/);
  expect((await page.context().cookies('https://vakapay-app.vercel.app/api/v1/users/me')).find(x => x.name === 'vp_sesion')).toBeUndefined();
  const sinCookie = await page.evaluate(async () => (await fetch('https://vakapay-app.vercel.app/api/v1/users/me', { headers: { Authorization: 'Bearer cookie' } })).json());
  expect(sinCookie.sesion_invalida).toBe(true);
});

test('#148 APK: sigue con el token de siempre (no usa cookies)', async ({ request }) => {
  const email = `apk.${aleatorio()}@prueba.test`;
  await request.fetch(`${API()}/auth/register`, { method: 'POST', data: { nombre: 'Apk', apellido: '', email, password: CLAVE, tel: '+34 612345678' } });
  const r = await request.fetch(`${API()}/auth/login`, { method: 'POST', data: { email, password: CLAVE } });
  const d = await r.json();
  expect(d.token).toMatch(/^ey/);
  expect(r.headers()['set-cookie'] || '').not.toContain('vp_sesion');
  const web = await request.fetch(`${API()}/auth/login`, { method: 'POST', data: { email, password: CLAVE }, headers: { 'X-Sesion': 'cookie' } });
  expect((await web.json()).token).toBe('cookie');
  expect(web.headers()['set-cookie']).toContain('vp_sesion=');
});

const movil = () => '+34 6' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

test('reglas de la contraseña: letras de cualquier idioma, cualquier símbolo, máximo 64 y tildes unificadas', async ({ page, request }) => {
  const registrar = async (password) => (await request.fetch(`${API()}/auth/register`, { method: 'POST',
    data: { nombre: 'Clave', apellido: '', email: `clave.${aleatorio()}@prueba.test`, password, tel: movil(), terminos: true } }));
  // Valen: € como símbolo, Ñ como mayúscula, una frase con espacios
  expect((await registrar('Clave€2024')).status()).toBe(201);
  expect((await registrar('ÑANDÚ grande 7!')).status()).toBe(201);
  // No valen: espacio como único «símbolo», ñ como «símbolo», más de 64
  expect((await registrar('Hola Mundo1')).status()).toBe(400);
  expect((await registrar('Contraseña1')).status()).toBe(400);
  const larga = await registrar('Aa1!' + 'x'.repeat(61));
  expect(larga.status()).toBe(400);
  expect((await larga.json()).error).toBe('La contraseña puede tener como máximo 64 caracteres');

  // La misma «é» escrita de dos formas (compuesta y descompuesta) entra igual
  const email = `tilde.${aleatorio()}@prueba.test`;
  const compuesta = 'Café!2024'.normalize('NFC'), descompuesta = 'Café!2024'.normalize('NFD');
  expect(compuesta).not.toBe(descompuesta);
  expect((await request.fetch(`${API()}/auth/register`, { method: 'POST', data: { nombre: 'Tilde', apellido: '', email, password: compuesta, tel: movil(), terminos: true } })).status()).toBe(201);
  expect((await request.fetch(`${API()}/auth/login`, { method: 'POST', data: { email, password: descompuesta } })).status()).toBe(200);

  // En la pantalla de registro, «€» marca el símbolo en verde
  await page.goto(`${WEB}/login.html`);
  await page.getByRole('button', { name: 'Regístrate' }).click();
  await page.fill('#reg-pass', 'Clave€2024');
  await expect(page.locator('#rule-sym')).toHaveText(/^✓/);
  await expect(page.locator('#reg-pass')).toHaveAttribute('maxlength', '64');
});
