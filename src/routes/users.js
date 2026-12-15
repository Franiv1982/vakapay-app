// src/routes/users.js — PostgreSQL
const express  = require('express');
const multer   = require('multer');
const { validarTextoPerfil } = require('../utils/perfil');
const path     = require('path');
const fs       = require('fs');
const db       = require('../db/database');
const { ponerNombreDeCuentaEnTodos } = require('../utils/nombres');
const { requireAuth, quitarCookie } = require('../middleware/auth');
const { normalizarBizum, normalizarIban } = require('../utils/cobro');
const { normalizarTelefono } = require('../utils/telefono');

const router = express.Router();

// Almacenamiento de avatares
const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads/avatars');
let storage;

if (process.env.NODE_ENV === 'production') {
  // En Vercel (Producción), guardamos temporalmente el archivo en memoria
  storage = multer.memoryStorage();
} else {
  // En local (Desarrollo), seguimos creando la carpeta y guardando en disco
  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
  } catch (error) {
    console.log("Ignorando la creación del directorio local de subidas.");
  }

  storage = multer.diskStorage({
    destination: UPLOADS_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
      cb(null, `user_${req.user.id}${ext}`);
    },
  });
}

// Solo fotos: un archivo de otro tipo (por ejemplo HTML) no se acepta
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];
const upload = multer({
  storage, limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => TIPOS_FOTO.includes(file.mimetype)
    ? cb(null, true)
    : cb(Object.assign(new Error('Solo se admiten fotos (JPG, PNG, WEBP o GIF)'), { status: 400 })),
});


// ── GET /users/me ────────────────────────────────────────────────
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT id, nombre, apellido, email, tel, bio, avatar_url, (avatar_mini IS NOT NULL) AS tiene_mini, pago_bizum, pago_iban, idioma, created_at, updated_at
      FROM users WHERE id = $1
    `, [req.user.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Usuario no encontrado' });
    await recordarIdiomaApp(req);
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

// Idioma con el que se usa la app (cabecera X-Idioma): los avisos push y los correos
// van en este idioma cuando en Cuenta está «Automático». Las APK antiguas no la envían.
async function recordarIdiomaApp(req) {
  const i = String(req.get('X-Idioma') || '').slice(0, 2).toLowerCase();
  if (!['es', 'en'].includes(i)) return;
  await db.query('UPDATE users SET idioma_app = $1 WHERE id = $2 AND idioma_app IS DISTINCT FROM $1', [i, req.user.id]);
}

// ── PATCH /users/me ──────────────────────────────────────────────
router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const { email, tel } = req.body;
    // Textos del perfil: tipo y longitud comprobados aquí, no solo en el formulario
    // Solo se valida lo que cambia: la app reenvía el perfil completo al arrancar y no
    // debe fallar por datos guardados antes de existir estos límites
    const guardado = (await db.query('SELECT nombre, apellido, bio FROM users WHERE id = $1', [req.user.id])).rows[0] || {};
    const textos = {};
    for (const campo of ['nombre', 'apellido', 'bio']) {
      const v = req.body[campo];
      if (typeof v === 'string' && v.trim() === String(guardado[campo] ?? '').trim()) { textos[campo] = undefined; continue; }
      const r = validarTextoPerfil(campo, v);
      if (!r.ok) return res.status(400).json({ error: r.error, campo });
      textos[campo] = r.valor;
    }
    const { nombre, apellido, bio } = textos;
    // Datos para cobrar (opcionales); cadena vacía = quitar
    const bizum = normalizarBizum(req.body.pago_bizum);
    if (!bizum.ok) return res.status(400).json({ error: bizum.error });
    const iban = normalizarIban(req.body.pago_iban);
    if (!iban.ok) return res.status(400).json({ error: iban.error });
    const fields = [], values = [];
    let i = 1;
    if (bizum.valor !== undefined) { fields.push(`pago_bizum = $${i++}`); values.push(bizum.valor); }
    if (iban.valor  !== undefined) { fields.push(`pago_iban = $${i++}`);  values.push(iban.valor); }
    // Idioma de la app (#72): 'es', 'en' o null (el del dispositivo)
    if (req.body.idioma !== undefined) {
      const idioma = req.body.idioma === null || req.body.idioma === '' ? null : String(req.body.idioma);
      if (idioma !== null && !['es', 'en'].includes(idioma)) return res.status(400).json({ error: 'Idioma no válido' });
      fields.push(`idioma = $${i++}`); values.push(idioma);
    }
    if (nombre   !== undefined) { fields.push(`nombre = $${i++}`);   values.push(nombre); }
    if (apellido !== undefined) { fields.push(`apellido = $${i++}`); values.push(apellido); }
    if (email !== undefined) {
      // El email es con lo que se entra en la cuenta: válido y que no sea de otra persona
      const nuevo = String(email || '').trim().toLowerCase();
      const actual = (await db.query('SELECT email FROM users WHERE id = $1', [req.user.id])).rows[0];
      if (nuevo !== String((actual && actual.email) || '').trim().toLowerCase()) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nuevo) || nuevo.length > 254) return res.status(400).json({ error: 'El email no es válido' });
        const ocupado = await db.query('SELECT 1 FROM users WHERE LOWER(TRIM(email)) = $1 AND id <> $2', [nuevo, req.user.id]);
        if (ocupado.rows[0]) return res.status(409).json({ error: 'Ese email ya está en uso' });
        fields.push(`email = $${i++}`); values.push(nuevo);
      }
    }
    if (tel !== undefined) {
      // Solo se valida si cambia: la app reenvía el perfil completo al arrancar y
      // no debe fallar por teléfonos guardados antes de existir esta validación
      const actual = (await db.query('SELECT tel FROM users WHERE id = $1', [req.user.id])).rows[0];
      if (String(tel || '').trim() !== String((actual && actual.tel) || '').trim()) {
        if (String(tel || '').trim() === '') { fields.push(`tel = $${i++}`); values.push(''); }
        else {
          const telefono = normalizarTelefono(tel);
          if (!telefono.ok) return res.status(400).json({ error: telefono.error, campo: 'tel' });
          fields.push(`tel = $${i++}`); values.push(telefono.valor);
        }
      }
    }
    if (bio      !== undefined) { fields.push(`bio = $${i++}`);      values.push(bio); }
    await recordarIdiomaApp(req);
    if (!fields.length) {   // nada cambia (p. ej. el reenvío del perfil al arrancar): se devuelve tal cual
      const actual = await db.query('SELECT id, nombre, apellido, email, tel, bio, avatar_url, pago_bizum, pago_iban, created_at, updated_at FROM users WHERE id = $1', [req.user.id]);
      return res.json(actual.rows[0]);
    }

    fields.push(`updated_at = NOW()`);
    values.push(req.user.id);

    const result = await db.query(`
      UPDATE users SET ${fields.join(', ')} WHERE id = $${i} RETURNING id, nombre, apellido, email, tel, bio, avatar_url, pago_bizum, pago_iban, idioma, created_at, updated_at
    `, values);
    // Si cambió su nombre, en sus grupos pasa a aparecer con el nuevo
    if (nombre !== undefined || apellido !== undefined) await ponerNombreDeCuentaEnTodos(req.user.id);
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

// ── Notificaciones push (#68) ────────────────────────────────────
const { TIPOS: TIPOS_AVISO } = require('../utils/push');
const TOKEN_MOVIL = /^[\w:.-]{20,4096}$/;

// POST /users/me/dispositivos { token } — la APK registra este móvil para recibir avisos
router.post('/me/dispositivos', requireAuth, async (req, res, next) => {
  try {
    const token = String(req.body.token || '');
    if (!TOKEN_MOVIL.test(token)) return res.status(400).json({ error: 'Identificador de móvil no válido' });
    // Si el móvil era de otra cuenta (se cambió de sesión), pasa a esta
    await db.query(`
      INSERT INTO dispositivos (token, user_id, plataforma) VALUES ($1, $2, 'android')
      ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id, actualizado = NOW()`, [token, req.user.id]);
    res.status(204).end();
  } catch (err) { next(err); }
});

// DELETE /users/me/dispositivos/:token — al cerrar sesión, este móvil deja de recibir avisos
router.delete('/me/dispositivos/:token', requireAuth, async (req, res, next) => {
  try {
    await db.query('DELETE FROM dispositivos WHERE token = $1 AND user_id = $2', [req.params.token, req.user.id]);
    res.status(204).end();
  } catch (err) { next(err); }
});

// GET /users/me/avisos — qué avisos tiene activados ({ pagos: true, chat: false, … })
async function leerAvisos(userId) {
  const r = await db.query('SELECT avisos FROM users WHERE id = $1', [userId]);
  const guardado = (r.rows[0] && r.rows[0].avisos) || {};
  return Object.fromEntries(TIPOS_AVISO.map(t => [t, guardado[t] !== false]));
}
router.get('/me/avisos', requireAuth, async (req, res, next) => {
  try { res.json(await leerAvisos(req.user.id)); } catch (err) { next(err); }
});

// PUT /users/me/avisos { chat: false, … } — activar o desactivar tipos de aviso
router.put('/me/avisos', requireAuth, async (req, res, next) => {
  try {
    const cambios = {};
    for (const t of TIPOS_AVISO) if (typeof req.body[t] === 'boolean') cambios[t] = req.body[t];
    if (!Object.keys(cambios).length) return res.status(400).json({ error: 'Nada que cambiar' });
    await db.query('UPDATE users SET avisos = avisos || $1::jsonb WHERE id = $2', [JSON.stringify(cambios), req.user.id]);
    res.json(await leerAvisos(req.user.id));
  } catch (err) { next(err); }
});

// ── PUT /users/me/avatar ─────────────────────────────────────────
// La foto se guarda en base64 en la columna. Con ella puede llegar «mini»: la misma
// foto en pequeño (la hace la app), que es la que ven los grupos y los amigos.
router.put('/me/avatar', requireAuth, upload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No se recibió ningún archivo' });
    const buffer = req.file.buffer || fs.readFileSync(req.file.path);
    const avatarUrl = `data:${req.file.mimetype || 'image/jpeg'};base64,${buffer.toString('base64')}`;
    const mini = miniValida(req.body && req.body.mini);
    await db.query('UPDATE users SET avatar_url = $1, avatar_mini = $2, updated_at = NOW() WHERE id = $3', [avatarUrl, mini, req.user.id]);
    res.json({ avatar_url: avatarUrl, tiene_mini: !!mini });
  } catch (err) { next(err); }
});

// Miniatura: JPEG o PNG en base64, pequeña (la app la hace de 96 px, ~5 KB)
function miniValida(v) {
  return typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 40000 ? v : null;
}

// ── PUT /users/me/avatar-mini ── para fotos subidas antes de existir la miniatura
router.put('/me/avatar-mini', requireAuth, async (req, res, next) => {
  try {
    const mini = miniValida(req.body && req.body.mini);
    if (!mini) return res.status(400).json({ error: 'Miniatura no válida' });
    await db.query('UPDATE users SET avatar_mini = $1 WHERE id = $2 AND avatar_url IS NOT NULL', [mini, req.user.id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── DELETE /users/me/avatar ── quitar la foto (deja de verse en todas partes)
router.delete('/me/avatar', requireAuth, async (req, res, next) => {
  try {
    await db.query('UPDATE users SET avatar_url = NULL, avatar_mini = NULL, updated_at = NOW() WHERE id = $1', [req.user.id]);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── GET /users/:id/foto ── foto en grande de otra persona, para ampliarla.
// Solo si compartís un grupo, o si la tienes en tus amigos (mismo email o teléfono).
router.get('/:id(\\d+)/foto', requireAuth, async (req, res, next) => {
  try {
    const r = await db.query(`
      SELECT u.avatar_url FROM users u
      WHERE u.id = $1 AND u.avatar_url IS NOT NULL AND (
        u.id = $2
        OR EXISTS (SELECT 1 FROM group_members a JOIN group_members b ON a.group_id = b.group_id
                   WHERE a.user_id = $2 AND b.user_id = u.id)
        OR EXISTS (SELECT 1 FROM friends f WHERE f.owner_id = $2 AND (
                     (f.email <> '' AND LOWER(TRIM(f.email)) = LOWER(TRIM(u.email)))
                     OR (f.phone <> '' AND u.tel IS NOT NULL AND LENGTH(REGEXP_REPLACE(f.phone, '\\D', '', 'g')) >= 9 AND RIGHT(REGEXP_REPLACE(f.phone, '\\D', '', 'g'), 9) = RIGHT(REGEXP_REPLACE(u.tel, '\\D', '', 'g'), 9))))
      )`, [req.params.id, req.user.id]);
    if (!r.rows[0]) return res.status(404).json({ error: 'Foto no disponible' });
    res.json({ avatar: r.rows[0].avatar_url });
  } catch (err) { next(err); }
});

// ── Borrar datos / eliminar cuenta ───────────────────────────────
// Reglas en src/utils/borrado.js. Si hay saldos pendientes en grupos
// compartidos se responde 409 con la lista y no se borra nada.
const { previsualizar, borrarDatosUsuario } = require('../utils/borrado');
const MSG_PENDIENTES = 'Tienes cuentas pendientes en grupos compartidos. Sáldalas antes de continuar.';

// GET /users/me/borrado — qué pasaría al borrar (vista previa)
router.get('/me/borrado', requireAuth, async (req, res, next) => {
  try { res.json(await previsualizar(req.user.id)); } catch (err) { next(err); }
});

// DELETE /users/me/datos — borra grupos propios, sale de los compartidos, amigos y actividad
router.delete('/me/datos', requireAuth, async (req, res, next) => {
  try {
    const r = await borrarDatosUsuario(req.user.id);
    if (r.pendientes) return res.status(409).json({ error: MSG_PENDIENTES, pendientes: r.pendientes });
    res.json(r);
  } catch (err) { next(err); }
});

// DELETE /users/me — lo mismo que /me/datos y además elimina la cuenta
router.delete('/me', requireAuth, async (req, res, next) => {
  try {
    const r = await borrarDatosUsuario(req.user.id, { eliminarCuenta: true });
    if (r.pendientes) return res.status(409).json({ error: MSG_PENDIENTES, pendientes: r.pendientes });
    quitarCookie(res);
    res.json(r);
  } catch (err) { next(err); }
});

module.exports = router;
