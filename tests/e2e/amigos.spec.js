// Ficha del amigo: los grupos marcados se guardan solo al pulsar «Guardar»
const { test, expect, api, crearUsuario, crearGrupo, entrar } = require('./ayudas');

test('ficha del amigo: sin «Eliminar»; los grupos se aplican al guardar, con la ficha bloqueada mientras', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await api(request, 'POST', '/friends', { name: 'Pepe' }, ana.token);
  const g = await crearGrupo(request, ana, { nombre: 'Viaje a Roma', miembros: [] });
  await entrar(page, ana);
  await page.click('[data-page="page-amigos"]');
  await page.evaluate(() => openFriendModal(friends.findIndex(f => f.name === 'Pepe')));
  const ficha = page.locator('#friendModal');
  await expect(ficha.getByRole('button', { name: 'Eliminar' })).toHaveCount(0);   // se borra desde la lista

  // Marcar el grupo no guarda nada todavía
  const peticiones = [];
  page.on('request', r => { if (r.method() !== 'GET' && r.url().includes(`/groups/${g.id}/members`)) peticiones.push(r.url()); });
  const chip = page.locator('#editFriendGroups .modal-chip', { hasText: 'Viaje a Roma' });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
  expect(peticiones).toEqual([]);
  await expect(page.locator('#toast')).not.toContainText('añadido');

  // Guardar: «Guardando…» con la ficha quieta; después un solo aviso con todo
  let soltar;
  const espera = new Promise(r => { soltar = r; });
  await page.route('**/friends/*', async (route) => { if (route.request().method() === 'PATCH') await espera; await route.fallback(); });
  await page.click('#btnGuardarAmigo');
  await expect(page.locator('#btnGuardarAmigo')).toHaveText('Guardando…');
  expect(await page.locator('#friendModal .modal-sheet').evaluate(e => e.inert)).toBe(true);
  await page.evaluate(() => closeFriendModal());
  await expect(ficha).toHaveClass(/open/);
  soltar();
  await expect(ficha).not.toHaveClass(/open/);
  await expect(page.locator('#toast')).toContainText('Amigo actualizado · añadido a «Viaje a Roma»');
  const { datos } = await api(request, 'GET', `/groups/${g.id}`, null, ana.token);
  expect(datos.members.map(m => m.display_name)).toContain('Pepe');
});

test('añadir amigo: «Limpiar» vacía el formulario y al salir de Amigos se vacía solo', async ({ page, request }) => {
  const ana = await crearUsuario(request);
  await entrar(page, ana);
  await page.click('[data-page="page-amigos"]');
  const limpiar = page.locator('#btnLimpiarAmigo');
  await expect(limpiar).toBeHidden();
  await page.fill('#friendName', 'Marta');
  await page.fill('#friendEmail', 'marta@correo.es');
  await expect(limpiar).toBeVisible();
  await limpiar.click();
  await expect(page.locator('#friendName')).toHaveValue('');
  await expect(page.locator('#friendEmail')).toHaveValue('');
  await expect(limpiar).toBeHidden();

  // A medias y se va a otra pantalla: al volver está vacío
  await page.fill('#friendName', 'Marta');
  await page.click('[data-page="page-cuenta"]');
  await page.click('[data-page="page-amigos"]');
  await expect(page.locator('#friendName')).toHaveValue('');
  // Las notas ya no existen
  await expect(page.locator('#editFriendNotes')).toHaveCount(0);
});

test('#150: al eliminar un grupo, Amigos deja de mostrarlo; y la otra persona lo ve al volver a Amigos', async ({ page, request }) => {
  const ana = await crearUsuario(request, 'Ana');
  const luis = await crearUsuario(request, 'Luis');
  // Grupo solo de Ana con Bea (sin cuenta) y grupo compartido con Luis (con cuenta)
  const solo = await crearGrupo(request, ana, { nombre: 'Playa', miembros: ['Bea'] });
  await api(request, 'POST', '/friends', { name: 'Bea' }, ana.token);
  const compartido = await crearGrupo(request, ana, { nombre: 'Piso', miembros: ['Luis'] });
  const { datos: enlace } = await api(request, 'POST', `/groups/${compartido.id}/share-link`, {}, ana.token);
  await api(request, 'POST', `/invite/${enlace.token}/join`, { reclamar: 'Luis' }, luis.token);

  // 1) Ana elimina «Playa» desde la app: la ficha de Bea deja de mostrarlo sin recargar
  await entrar(page, ana);
  await page.click('[data-page="page-amigos"]');
  const fichaBea = page.locator('.friend-item', { hasText: 'Bea' });
  await expect(fichaBea).toContainText('Playa');
  await page.evaluate(nombre => deleteGroup(groups.findIndex(g => g.name === nombre)), 'Playa');
  await expect(page.locator('#toast')).toContainText(/eliminado|salido/);
  await expect(fichaBea).not.toContainText('Playa');
  expect(solo.id).toBeTruthy();

  // 2) Luis tiene a Ana en Amigos con «Piso»; Ana sale del grupo desde otro dispositivo
  await entrar(page, luis);
  await page.click('[data-page="page-amigos"]');
  const fichaAna = page.locator('.friend-item', { hasText: 'Ana' });
  await expect(fichaAna).toContainText('Piso');
  await page.click('[data-page="page-grupos"]');
  await api(request, 'DELETE', `/groups/${compartido.id}`, null, ana.token);
  await page.evaluate(() => { _ultimoRefresco = 0; });   // sin esperar los 20 s entre refrescos
  await page.click('[data-page="page-amigos"]');
  await expect(fichaAna).not.toContainText('Piso');
});
