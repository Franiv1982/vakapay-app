// src/routes/activity.js — PostgreSQL
const express = require('express');
const db      = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { texto, idiomaDe } = require('../utils/eventos');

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
router.delete('/', requireAuth, async (req, res, next) => {
  try {
    await db.query('DELETE FROM activity_log WHERE user_id = $1', [req.user.id]);
    res.status(204).end();
  } catch (err) { next(err); }
});

module.exports = router;
