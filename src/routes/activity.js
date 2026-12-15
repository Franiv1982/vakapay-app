// src/routes/activity.js — PostgreSQL
const express = require('express');
const db      = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { texto, idiomaDe } = require('../utils/eventos');

// La actividad se borra sola a los 6 meses (lo dice la Política de privacidad).
// Se hace aquí, al pedir la actividad, como mucho una vez cada 12 h por servidor:
// así no hace falta una tarea programada aparte.
const DIAS_ACTIVIDAD = 180;
let ultimaLimpieza = 0;
function limpiarActividadAntigua() {
  if (Date.now() - ultimaLimpieza < 12 * 3600 * 1000) return;
  ultimaLimpieza = Date.now();
  db.query('DELETE FROM activity_log WHERE created_at < NOW() - make_interval(days => $1)', [DIAS_ACTIVIDAD])
    .catch(err => { ultimaLimpieza = 0; console.error('Limpieza de actividad antigua:', err.message); });
}

// Avisos que escribe la propia app (el resto los crea el servidor)
const EVENTOS_APP = ['perfil.actualizado', 'amigo.actualizado', 'grupo.salir'];
// Cada aviso en el idioma de quien lo lee (los antiguos, sin evento, tal cual se guardaron)
const enIdioma = (fila, idioma) => {
  const { evento, datos, ...resto } = fila;
  return evento ? { ...resto, message: texto(evento, datos, idioma) || resto.message } : resto;
};

const router = express.Router();

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT id, type, message, group_name, created_at, evento, datos
      FROM activity_log
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 40
    `, [req.user.id]);
    const idioma = idiomaDe(req);
    res.json(result.rows.map(f => enIdioma(f, idioma)));
    limpiarActividadAntigua();
  } catch (err) { next(err); }
});
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { type = 'other', group_name = null } = req.body;
    // La app nueva manda evento + datos; las versiones antiguas, el texto ya escrito
    const evento = EVENTOS_APP.includes(req.body.evento) ? req.body.evento : null;
    const datos = {};
    if (evento && req.body.datos && typeof req.body.datos === 'object') {
      for (const k of ['nombre', 'grupo']) if (typeof req.body.datos[k] === 'string') datos[k] = req.body.datos[k].slice(0, 100);
    }
    const message = evento ? texto(evento, datos, 'es') : req.body.message;
    if (!message) return res.status(400).json({ error: 'Escribe un mensaje' });
    const result = await db.query(
      `INSERT INTO activity_log (user_id, message, type, group_name, created_at, evento, datos)
       VALUES ($1, $2, $3, $4, NOW(), $5, $6)
       RETURNING id, type, message, group_name, created_at, evento, datos`,
      [req.user.id, message, type, group_name, evento, evento ? JSON.stringify(datos) : null]
    );
    res.status(201).json(enIdioma(result.rows[0], idiomaDe(req)));
  } catch (err) { next(err); }
});
// ── Limpiar la actividad (solo la propia: los demás conservan la suya) ──
// Qué se borra: ?dias=30 → lo de hace más de 30 días · ?grupo=Nombre → lo de ese
// grupo · sin nada → todo (como hacían las versiones antiguas de la app).
function filtroLimpieza(req) {
  const where = ['user_id = $1'], valores = [req.user.id];
  const dias = parseInt(req.query.dias, 10);
  if (req.query.dias !== undefined) {
    if (!(dias >= 1 && dias <= 3650)) return null;
    valores.push(dias); where.push(`created_at < NOW() - make_interval(days => $${valores.length})`);
  }
  if (req.query.grupo !== undefined) {
    const g = String(req.query.grupo).slice(0, 100);
    if (!g) return null;
    valores.push(g); where.push(`group_name = $${valores.length}`);
  }
  return { where: where.join(' AND '), valores };
}

// Cuántos avisos borraría cada opción (para la ventana «Limpiar actividad»)
router.get('/cuantos', requireAuth, async (req, res, next) => {
  try {
    const dias = 30;
    const grupo = req.query.grupo ? String(req.query.grupo).slice(0, 100) : null;
    const r = await db.query(`
      SELECT COUNT(*)::int AS total,
             COUNT(*) FILTER (WHERE created_at < NOW() - make_interval(days => $2))::int AS antiguos,
             COUNT(*) FILTER (WHERE $3::text IS NOT NULL AND group_name = $3)::int AS del_grupo
      FROM activity_log WHERE user_id = $1`, [req.user.id, dias, grupo]);
    res.json({ ...r.rows[0], dias });
  } catch (err) { next(err); }
});

router.delete('/', requireAuth, async (req, res, next) => {
  try {
    const f = filtroLimpieza(req);
    if (!f) return res.status(400).json({ error: 'Opción de limpieza no válida' });
    const r = await db.query(`DELETE FROM activity_log WHERE ${f.where}`, f.valores);
    res.json({ borrados: r.rowCount });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.DIAS_ACTIVIDAD = DIAS_ACTIVIDAD;
