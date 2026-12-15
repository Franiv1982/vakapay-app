// Pantalla Actividad: limpiar la actividad propia (lo antiguo, lo de un grupo o todo)
const { test, expect, api, crearUsuario, crearGrupo, entrar } = require('./ayudas');

test('limpiar actividad: lo de un grupo y luego todo; los demás conservan la suya', async ({ page, request }) => {
  const ana = await crearUsuario(request, 'Ana');
  const luis = await crearUsuario(request, 'Luis');
  const viaje = await crearGrupo(request, ana, { nombre: 'Viaje', miembros: ['Luis'], gasto: { desc: 'Cena', importe: 30, cat: 'food' } });
  await crearGrupo(request, ana, { nombre: 'Piso', miembros: ['Bea'] });
  const { datos: enlace } = await api(request, 'POST', `/groups/${viaje.id}/share-link`, {}, ana.token);
  await api(request, 'POST', `/invite/${enlace.token}/join`, { reclamar: 'Luis' }, luis.token);
  const deLuisAntes = (await api(request, 'GET', '/activity', null, luis.token)).datos.length;

  await entrar(page, ana);
  // Dentro de «Viaje», la actividad se filtra por ese grupo: se ofrece limpiar solo ese
  await page.locator('#groupsList .group-card', { hasText: 'Viaje' }).click();
  await page.click('[data-page="page-actividad"]');
  await expect(page.locator('#activityList')).toContainText('Cena');
  await page.click('#btnLimpiarActividad');
  const v = page.locator('#modalLimpiarActividad');
  await expect(v).toHaveClass(/open/);
  // Desde un grupo viene elegido «Solo de un grupo» con ese grupo
  await expect(v.locator('[data-limpiar="grupo"]')).toHaveAttribute('aria-checked', 'true');
  await expect(v.locator('#limpiarGrupo')).toBeVisible();
  await expect(v.locator('#limpiarGrupo')).toHaveValue('Viaje');
  await expect(v.locator('#limpiarCuantosAntiguos')).toHaveText('0 avisos');
  await expect(v.locator('#limpiarCuantosGrupo')).not.toHaveText('…');
  await page.click('#btnConfirmarLimpieza');
  await expect(page.locator('#toast')).toContainText(/Se borraron \d+ avisos/);
  const tras = (await api(request, 'GET', '/activity', null, ana.token)).datos;
  expect(tras.some(a => a.group_name === 'Viaje')).toBe(false);
  expect(tras.some(a => a.group_name === 'Piso')).toBe(true);

  // Sin grupo elegido: no aparece la opción de grupo; «Toda la actividad» lo deja vacío
  await page.click('[data-page="page-grupos"]');
  await page.evaluate(() => { currentGroupIdx = -1; });
  await page.click('[data-page="page-actividad"]');
  await page.click('#btnLimpiarActividad');
  // Vista general: de entrada «más de 30 días»; también se puede elegir cualquier grupo
  await expect(v.locator('[data-limpiar="antiguos"]')).toHaveAttribute('aria-checked', 'true');
  await expect(v.locator('#limpiarGrupoCampo')).toBeHidden();
  await v.locator('[data-limpiar="grupo"]').click();
  await expect(v.locator('#limpiarGrupo option')).toHaveText(['Piso', 'Viaje']);
  await v.locator('[data-limpiar="todo"]').click();
  await page.click('#btnConfirmarLimpieza');
  await expect(page.locator('#activityList')).toContainText('Sin actividad reciente');
  expect((await api(request, 'GET', '/activity', null, ana.token)).datos).toHaveLength(0);
  // Luis no pierde nada
  expect((await api(request, 'GET', '/activity', null, luis.token)).datos.length).toBe(deLuisAntes);
  // Opción no válida
  expect((await api(request, 'DELETE', '/activity?dias=0', null, ana.token)).status).toBe(400);
});
