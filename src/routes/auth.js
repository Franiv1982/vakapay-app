// src/routes/auth.js — PostgreSQL
const express  = require('express');
const bcrypt   = require('bcryptjs');
const { normalizarTelefono } = require('../utils/telefono');
const db       = require('../db/database');
const crypto   = require('crypto');
const { signToken, requireAuth, textoBloqueo, olvidarEstado, firmarBillete, leerBillete, revocarSesion } = require('../middleware/auth');
const seg = require('../utils/seguridad');

const router = express.Router();

// Emails siempre en minúsculas y sin espacios: "Ana@X.com " y "ana@x.com" son la misma cuenta
const normEmail = e => String(e || '').trim().toLowerCase();
const emailValido = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
// Las mismas reglas que pide la app al registrarse o cambiar la contraseña:
// mínimo 8 caracteres, con mayúscula, minúscula, número y símbolo. El servidor
// las comprueba también, para que nadie se las salte llamando directamente a la API.
const MIN_PASSWORD = 8;
const passwordValida = p => typeof p === 'string' && p.length >= MIN_PASSWORD && p.length <= 200
  && /[a-z]/.test(p) && /[A-Z]/.test(p) && /\d/.test(p) && /[^A-Za-z0-9]/.test(p);
const ERROR_PASSWORD = `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres, con una mayúscula, una minúscula, un número y un símbolo`;
const { validarTextoPerfil } = require('../utils/perfil');
const escHtml = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── POST /auth/register ──────────────────────────────────────────
router.post('/register', async (req, res, next) => {
  try {
    const { password } = req.body;
    const vNombre = validarTextoPerfil('nombre', req.body.nombre ?? '');
    if (!vNombre.ok) return res.status(400).json({ error: vNombre.error, campo: 'nombre' });
    const vApellido = validarTextoPerfil('apellido', req.body.apellido ?? '');
    if (!vApellido.ok) return res.status(400).json({ error: vApellido.error, campo: 'apellido' });
    const nombre = vNombre.valor, apellido = vApellido.valor;
    const email = normEmail(req.body.email);
    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }
    if (!emailValido(email)) return res.status(400).json({ error: 'El email no es válido' });
    if (!passwordValida(password)) return res.status(400).json({ error: ERROR_PASSWORD });
    if (await seg.vecesFiltrada(password)) return res.status(400).json({ error: seg.ERROR_FILTRADA, campo: 'password' });
    // Teléfono obligatorio, con prefijo y válido para su país
    const telefono = normalizarTelefono(req.body.tel);
    if (!telefono.ok) return res.status(400).json({ error: telefono.error, campo: 'tel' });
    const tel = telefono.valor;

    const existing = await db.query('SELECT id FROM users WHERE LOWER(TRIM(email)) = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email' });
    }

    const hash = bcrypt.hashSync(password, 10);

    const result = await db.query(`
      INSERT INTO users (nombre, apellido, email, password_hash, tel, terminos_aceptados_en)
      VALUES ($1, $2, $3, $4, $5, NOW()) RETURNING id, nombre, apellido, email, tel, created_at
    `, [nombre, apellido, email, hash, tel]);

    const user  = result.rows[0];
    const token = signToken(user);
    res.status(201).json({ token, user });
  } catch (err) { next(err); }
});

// ── POST /auth/login ─────────────────────────────────────────────
// Límite de intentos en dos niveles:
//  · Por dispositivo/conexión (IP): 5 fallos seguidos → esa conexión espera 15 min.
//    Así un desconocido que prueba tu email solo se bloquea a sí mismo, no a ti.
//  · Por cuenta: 30 fallos seguidos desde cualquier sitio → la cuenta espera 15 min.
//    Frena a quien pruebe contraseñas desde muchas conexiones distintas.
const MAX_FALLOS        = 5;
const MAX_FALLOS_CUENTA = 30;
const BLOQUEO_MIN       = 15;
// IP del cliente. En Vercel la pone la propia plataforma (no se puede falsificar)
const ipCliente = seg.ipCliente;
const textoEspera = m => `Demasiados intentos fallidos. Vuelve a intentarlo en ${m} minuto${m === 1 ? '' : 's'} o restablece tu contraseña.`;

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email y contraseña son obligatorios' });
    }
    const correo = normEmail(email);
    const ip = ipCliente(req);

    // ¿Esta conexión ha fallado demasiadas veces, con cualquier cuenta?
    const esperaIp = await seg.esperaIp(ip, 'login');
    if (esperaIp > 0) return res.status(429).json({ error: seg.textoEsperaIp(esperaIp), minutos: esperaIp });

    // ¿Esta conexión está esperando por fallos anteriores con este email?
    const intento = (await db.query(
      `SELECT fallos, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (bloqueado_hasta - NOW())) / 60))::int AS minutos
       FROM login_intentos WHERE email = $1 AND ip = $2`, [correo, ip])).rows[0];
    if (intento && intento.minutos > 0) {
      return res.status(429).json({ error: textoEspera(intento.minutos), minutos: intento.minutos });
    }

    const result = await db.query(
      `SELECT *, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (login_bloqueado_hasta - NOW())) / 60))::int AS minutos_bloqueo
       FROM users WHERE LOWER(TRIM(email)) = $1 ORDER BY id LIMIT 1`, [correo]);
    const user   = result.rows[0];

    // Bloqueo de toda la cuenta (muchos fallos desde sitios distintos, o puesto a mano en Supabase)
    if (user && user.minutos_bloqueo > 0) {
      return res.status(429).json({ error: textoEspera(user.minutos_bloqueo), minutos: user.minutos_bloqueo });
    }

    // Una cuenta sin contraseña guardada no puede entrar con ninguna
    const valid = !!user && !!user.password_hash && bcrypt.compareSync(String(password), user.password_hash);
    if (!valid) {
      // Fallo de esta conexión (también si el email no existe: así no se distingue)
      const r = await db.query(`
        INSERT INTO login_intentos (email, ip, fallos, actualizado) VALUES ($1, $2, 1, NOW())
        ON CONFLICT (email, ip) DO UPDATE SET
          fallos = CASE WHEN login_intentos.bloqueado_hasta IS NOT NULL OR login_intentos.actualizado < NOW() - INTERVAL '1 day'
                        THEN 1 ELSE login_intentos.fallos + 1 END,
          bloqueado_hasta = NULL, actualizado = NOW()
        RETURNING fallos`, [correo, ip]);
      const fallos = r.rows[0].fallos;
      const bloqueoIp = await seg.falloIp(ip, 'login');
      if (bloqueoIp) return res.status(429).json({ error: seg.textoEsperaIp(bloqueoIp), minutos: bloqueoIp });
      if (user) {
        const totales = (user.login_fallos || 0) + 1;
        if (totales >= MAX_FALLOS_CUENTA) {
          await db.query(`UPDATE users SET login_fallos = 0, login_bloqueado_hasta = NOW() + INTERVAL '${BLOQUEO_MIN} minutes' WHERE id = $1`, [user.id]);
          return res.status(429).json({ error: textoEspera(BLOQUEO_MIN), minutos: BLOQUEO_MIN });
        }
        await db.query('UPDATE users SET login_fallos = $1 WHERE id = $2', [totales, user.id]);
      }
      if (fallos >= MAX_FALLOS) {
        await db.query(`UPDATE login_intentos SET bloqueado_hasta = NOW() + INTERVAL '${BLOQUEO_MIN} minutes' WHERE email = $1 AND ip = $2`, [correo, ip]);
        return res.status(429).json({ error: textoEspera(BLOQUEO_MIN), minutos: BLOQUEO_MIN });
      }
      return res.status(401).json({ error: 'Credenciales incorrectas', intentos_restantes: MAX_FALLOS - fallos });
    }

    // Contraseña correcta: se olvidan los fallos de esta conexión y los de la cuenta
    if (intento) await db.query('DELETE FROM login_intentos WHERE email = $1 AND ip = $2', [correo, ip]);
    if (user.login_fallos || user.login_bloqueado_hasta) {
      await db.query('UPDATE users SET login_fallos = 0, login_bloqueado_hasta = NULL WHERE id = $1', [user.id]);
    }
    if (user.bloqueado) {
      return res.status(403).json({ error: textoBloqueo(user.bloqueo_motivo), cuenta_bloqueada: true });
    }

    const token = signToken(user);
    // No se devuelven datos internos (contraseña, códigos de recuperación, contadores)
    const { password_hash, reset_otp, reset_otp_expires, reset_attempts, login_fallos, login_bloqueado_hasta, minutos_bloqueo, bloqueado, bloqueo_motivo,
            sesiones_desde, reset_pedidos, reset_pedidos_desde, ocr_usos, ocr_dia, ...safeUser } = user;
    res.json({ token, user: safeUser });
  } catch (err) { next(err); }
});

// Datos del usuario que se pueden devolver a la app (sin contraseña, códigos, contadores…)
function usuarioSeguro(user) {
  const { password_hash, reset_otp, reset_otp_expires, reset_attempts, login_fallos, login_bloqueado_hasta, minutos_bloqueo, bloqueado, bloqueo_motivo,
          sesiones_desde, reset_pedidos, reset_pedidos_desde, ocr_usos, ocr_dia, google_sub, avisos, ...seguro } = user;
  return seguro;
}

// ══ INICIAR SESIÓN CON GOOGLE (#69) ══════════════════════════════
// La app (web o APK) abre la ventana de Google y recibe un «ID token» firmado
// por Google. Aquí se comprueba esa firma y que el token es para VakaPay
// (GOOGLE_CLIENT_ID en Vercel; varios separados por comas si hiciera falta).
//  · Si ya hay cuenta con ese email (o vinculada a ese Google) → se entra.
//  · Si no → { registro_pendiente, billete }: la app pide teléfono y aceptar
//    Términos y Privacidad, y termina con POST /auth/google/registro.
const clientesGoogle = () => String(process.env.GOOGLE_CLIENT_ID || '').split(',').map(s => s.trim()).filter(Boolean);
let _verificadorGoogle = null;
async function identidadGoogle(credencial) {
  // En las pruebas automáticas no se llama a Google: «prueba:<json en base64>»
  if (process.env.NODE_ENV === 'test' && String(credencial).startsWith('prueba:')) {
    return JSON.parse(Buffer.from(String(credencial).slice(7), 'base64').toString('utf8'));
  }
  if (!clientesGoogle().length) throw Object.assign(new Error('El acceso con Google no está configurado'), { status: 503 });
  if (!_verificadorGoogle) { const { OAuth2Client } = require('google-auth-library'); _verificadorGoogle = new OAuth2Client(); }
  try {
    const ticket = await _verificadorGoogle.verifyIdToken({ idToken: String(credencial), audience: clientesGoogle() });
    return ticket.getPayload();
  } catch (_) {
    throw Object.assign(new Error('Google no ha confirmado tu identidad. Inténtalo de nuevo.'), { status: 401 });
  }
}

// GET /auth/google-config — si el botón de Google está disponible y con qué ID de cliente
router.get('/google-config', (req, res) => {
  const [id] = clientesGoogle();
  res.json({ disponible: !!id, client_id: id || null });
});

// POST /auth/google { credential }
router.post('/google', async (req, res, next) => {
  try {
    if (!req.body.credential) return res.status(400).json({ error: 'Falta la identificación de Google' });
    const g = await identidadGoogle(req.body.credential);
    const email = normEmail(g.email);
    if (!g.sub || !email || g.email_verified === false || g.email_verified === 'false') {
      return res.status(400).json({ error: 'Tu cuenta de Google no tiene un email verificado.' });
    }
    const r = await db.query(
      'SELECT * FROM users WHERE google_sub = $1 OR LOWER(TRIM(email)) = $2 ORDER BY (google_sub = $1) DESC NULLS LAST, id LIMIT 1',
      [g.sub, email]);
    const user = r.rows[0];
    if (user) {
      if (user.bloqueado) return res.status(403).json({ error: textoBloqueo(user.bloqueo_motivo), cuenta_bloqueada: true });
      // Misma persona: Google ha verificado que el email es suyo. Se vincula para la próxima vez.
      if (!user.google_sub) await db.query('UPDATE users SET google_sub = $1 WHERE id = $2', [g.sub, user.id]);
      return res.json({ token: signToken(user), user: usuarioSeguro(user) });
    }
    const nombre = String(g.name || [g.given_name, g.family_name].filter(Boolean).join(' ') || '').trim().slice(0, 40);
    res.json({
      registro_pendiente: true,
      billete: firmarBillete({ google_sub: g.sub, email, nombre }),
      nombre, email,
    });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    next(err);
  }
});

// POST /auth/google/registro { billete, nombre, tel, acepta } — primera vez con Google
router.post('/google/registro', async (req, res, next) => {
  try {
    const b = leerBillete(req.body.billete);
    if (!b || !b.google_sub) return res.status(400).json({ error: 'Han pasado demasiados minutos. Vuelve a pulsar «Seguir con Google».' });
    if (req.body.acepta !== true) return res.status(400).json({ error: 'Para crear la cuenta tienes que aceptar los Términos y la Política de privacidad.', campo: 'acepta' });
    const nom = validarTextoPerfil('nombre', req.body.nombre);
    if (!nom.ok || !String(nom.valor || '').trim()) return res.status(400).json({ error: nom.error || 'Escribe tu nombre', campo: 'nombre' });
    const telefono = normalizarTelefono(req.body.tel);
    if (!telefono.ok) return res.status(400).json({ error: telefono.error, campo: 'tel' });

    const existe = await db.query('SELECT id FROM users WHERE google_sub = $1 OR LOWER(TRIM(email)) = $2', [b.google_sub, b.email]);
    if (existe.rows[0]) return res.status(409).json({ error: 'Ya existe una cuenta con ese email. Vuelve a pulsar «Seguir con Google» para entrar.' });

    const result = await db.query(`
      INSERT INTO users (nombre, apellido, email, password_hash, tel, google_sub, terminos_aceptados_en)
      VALUES ($1, '', $2, NULL, $3, $4, NOW()) RETURNING id, nombre, apellido, email, tel, created_at
    `, [nom.valor, b.email, telefono.valor, b.google_sub]);
    const user = result.rows[0];
    res.status(201).json({ token: signToken(user), user });
  } catch (err) { next(err); }
});

// ── POST /auth/logout ────────────────────────────────────────────
// Cerrar sesión: esta sesión deja de valer en el servidor (no solo en el móvil)
router.post('/logout', requireAuth, async (req, res, next) => {
  try { await revocarSesion(req.user); res.status(204).end(); } catch (err) { next(err); }
});

// Cerrar sesión en todos los dispositivos (móvil perdido, ordenador ajeno…):
// todas las sesiones anteriores a este momento dejan de valer
router.post('/logout-todos', requireAuth, async (req, res, next) => {
  try {
    await db.query('UPDATE users SET sesiones_desde = NOW() WHERE id = $1', [req.user.id]);
    olvidarEstado(req.user.id);
    res.status(204).end();
  } catch (err) { next(err); }
});

// ── POST /auth/send-confirmation ────────────────────────────────
// Solo con sesión iniciada y siempre al email de la propia cuenta: así nadie
// puede usar VakaPay para enviar correos a quien quiera.
router.post('/send-confirmation', requireAuth, async (req, res, next) => {
  try {
    const u = (await db.query('SELECT email, nombre FROM users WHERE id = $1', [req.user.id])).rows[0];
    if (!u || !u.email) return res.status(404).json({ error: 'Usuario no encontrado' });
    const email = u.email, nombre = escHtml(u.nombre || 'usuario');

    const { Resend } = require('resend');
    const resend = new Resend(process.env.RESEND_API_KEY);

    await resend.emails.send({
      from: 'VakaPay <onboarding@resend.dev>',
      to: email,
      subject: '¡Bienvenido a VakaPay!',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#121212;color:#F2F2F2;border-radius:12px;overflow:hidden;">
          <div style="background:#1a1a1a;padding:24px;text-align:center;border-bottom:2px solid #F5C800;">
            <h1 style="color:#F5C800;letter-spacing:3px;margin:0;font-size:2rem;">VAKAPAY</h1>
            <p style="color:#aaa;font-size:.8rem;margin:4px 0 0;">Divide gastos, no amistades</p>
          </div>
          <div style="padding:32px 24px;">
            <h2 style="color:#F2F2F2;margin-bottom:8px;">¡Hola, ${nombre}! 👋</h2>
            <p style="color:#ccc;line-height:1.6;">Tu cuenta en VakaPay ha sido creada correctamente. Ya puedes empezar a crear grupos, registrar gastos y dividir cuentas con tus amigos.</p>
            <div style="background:#1e1e1e;border:1px solid #333;border-radius:8px;padding:16px;margin:24px 0;text-align:center;">
              <p style="color:#aaa;font-size:.85rem;margin:0 0 4px;">Registrado con</p>
              <p style="color:#F5C800;font-weight:bold;margin:0;">${escHtml(email)}</p>
            </div>
            <p style="color:#ccc;line-height:1.6;">Si no has creado esta cuenta, puedes ignorar este mensaje.</p>
          </div>
          <div style="background:#1a1a1a;padding:16px;text-align:center;border-top:1px solid #333;">
            <p style="color:#555;font-size:.75rem;margin:0;">© 2026 VakaPay · Divide gastos, no amistades</p>
          </div>
        </div>
      `
    });

    res.json({ ok: true });
  } catch (err) { next(err); }
});

// ── POST /auth/forgot-password ──────────────────────────────────
router.post('/forgot-password', async (req, res, next) => {
  try {
    const email = normEmail(req.body.email);
    if (!email) return res.status(400).json({ error: 'El email es obligatorio' });

    // 1. Verificar si el usuario existe
    const result = await db.query(
      `SELECT id, nombre, email, reset_pedidos,
              (reset_pedidos_desde IS NULL OR reset_pedidos_desde < NOW() - INTERVAL '1 hour') AS ventana_nueva
       FROM users WHERE LOWER(TRIM(email)) = $1 ORDER BY id LIMIT 1`, [email]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'No existe una cuenta con ese correo' });
    }

    const user = result.rows[0];

    // Máximo de códigos por hora. Sin este límite, alguien podría pedir códigos
    // sin parar (cada uno con 5 intentos) hasta adivinar uno, y llenar de
    // correos el buzón de la víctima.
    const MAX_CODIGOS_HORA = 5;
    if (!user.ventana_nueva && (user.reset_pedidos || 0) >= MAX_CODIGOS_HORA) {
      return res.status(429).json({ error: 'Has pedido demasiados códigos. Espera una hora o usa el último que recibiste.' });
    }

    // 2. Generar un código aleatorio de 6 dígitos (generador seguro)
    const otpCode = String(crypto.randomInt(100000, 1000000));

    // 3. Guardar el código en la base de datos con expiración
    await db.query(
      `UPDATE users SET reset_otp = $1, reset_otp_expires = NOW() + INTERVAL '3 minutes', reset_attempts = 0,
              reset_pedidos = CASE WHEN $3 THEN 1 ELSE reset_pedidos + 1 END,
              reset_pedidos_desde = CASE WHEN $3 THEN NOW() ELSE reset_pedidos_desde END
       WHERE id = $2`,
      [otpCode, user.id, user.ventana_nueva]
    );

    // 4. Enviar el correo usando Resend 
    // Resend no lanza error si rechaza el envío: devuelve { error }. Hay que comprobarlo,
    // si no la app diría "código enviado" y el usuario esperaría un correo que no llega.
    let envio;
    try {
      const { Resend } = require('resend');
      const resend = new Resend(process.env.RESEND_API_KEY);
      envio = await resend.emails.send({
      from: 'VakaPay <onboarding@resend.dev>',
      to: user.email,
      subject: 'Código de recuperación de contraseña - VakaPay',
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#121212;color:#F2F2F2;border-radius:12px;overflow:hidden;">
          <div style="background:#1a1a1a;padding:24px;text-align:center;border-bottom:2px solid #F5C800;">
            <h1 style="color:#F5C800;letter-spacing:3px;margin:0;font-size:2rem;">VAKAPAY</h1>
            <p style="color:#aaa;font-size:.8rem;margin:4px 0 0;">Recuperación de acceso</p>
          </div>
          <div style="padding:32px 24px;text-align:center;">
            <h2 style="color:#F2F2F2;margin-bottom:8px;">Hola, ${escHtml(user.nombre || 'usuario')}</h2>
            <p style="color:#ccc;line-height:1.6;">Has solicitado restablecer tu contraseña. Utiliza el siguiente código de 6 dígitos:</p>
            <div style="background:#1e1e1e;border:1px solid #F5C800;border-radius:8px;padding:20px;margin:24px 0;">
              <span style="color:#F5C800;font-size:2rem;font-weight:bold;letter-spacing:6px;">${otpCode}</span>
            </div>
            <p style="color:#aaa;font-size:.85rem;">Este código expira en 3 minutos.</p>
          </div>
          <div style="background:#1a1a1a;padding:16px;text-align:center;border-top:1px solid #333;">
            <p style="color:#555;font-size:.75rem;margin:0;">© 2026 VakaPay · Divide gastos, no amistades</p>
          </div>
        </div>
      `
    });
    } catch (e) {
      envio = { error: e };
    }
    if (!envio || envio.error) {
      console.error('No se pudo enviar el correo de recuperación:', envio && envio.error && (envio.error.message || envio.error));
      // El código sigue siendo válido, y durante más tiempo (30 min), para que
      // soporte pueda facilitárselo al usuario y este lo escriba en la app
      await db.query('UPDATE users SET reset_otp_expires = NOW() + INTERVAL \'30 minutes\' WHERE id = $1', [user.id]);
      return res.status(502).json({
        error: 'No hemos podido enviarte el correo con el código. Contacta con soporte para que te lo facilite y pulsa «Tengo un código» para escribirlo.',
        email_no_enviado: true,
      });
    }


    res.json({ ok: true, message: 'Código enviado correctamente' });
  } catch (err) { next(err); }
});

// ── Comprobación del código de recuperación ───────────────────────
// Máximo 5 intentos por código: después hay que pedir uno nuevo.
// Evita que alguien pruebe los 6 dígitos uno a uno hasta acertar.
const MAX_INTENTOS_CODIGO = 5;
async function comprobarCodigo(email, codigo, ip) {
  // Quien prueba códigos de muchas personas desde la misma conexión también espera
  const espera = await seg.esperaIp(ip, 'codigo');
  if (espera > 0) return { status: 429, error: seg.textoEsperaIp(espera) };
  const r = await db.query(
    'SELECT id, reset_otp, reset_attempts, (reset_otp_expires > NOW()) AS vigente FROM users WHERE LOWER(TRIM(email)) = $1 ORDER BY id LIMIT 1',
    [normEmail(email)]
  );
  const u = r.rows[0];
  if (!u || !u.reset_otp || !u.vigente) {
    await seg.falloIp(ip, 'codigo');
    return { status: 400, error: 'El código no es válido o ha expirado. Solicita uno nuevo.' };
  }
  if ((u.reset_attempts || 0) >= MAX_INTENTOS_CODIGO) {
    return { status: 429, error: 'Demasiados intentos. Solicita un código nuevo.' };
  }
  if (String(codigo) !== String(u.reset_otp)) {
    await db.query('UPDATE users SET reset_attempts = COALESCE(reset_attempts, 0) + 1 WHERE id = $1', [u.id]);
    await seg.falloIp(ip, 'codigo');
    return { status: 400, error: 'El código ingresado no es válido o ha expirado' };
  }
  return { user: { id: u.id } };
}

// ── POST /auth/verify-reset-code ─────────────────────────────────
router.post('/verify-reset-code', async (req, res, next) => {
  try {
    const { email, codigo } = req.body;
    if (!email || !codigo) return res.status(400).json({ error: 'Email y código son obligatorios' });

    // Validar el código, su expiración y el número de intentos
    const check = await comprobarCodigo(email, codigo, ipCliente(req));
    if (check.error) return res.status(check.status).json({ error: check.error });

    res.json({ ok: true, message: 'Código verificado correctamente' });
  } catch (err) { next(err); }
});

// ── POST /auth/reset-password ────────────────────────────────────
router.post('/reset-password', async (req, res, next) => {
  try {
    const { email, codigo, newPassword } = req.body;
    if (!email || !codigo || !newPassword) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios' });
    }

    // 1. Verificar nuevamente que el código sea válido y no haya expirado
    if (!passwordValida(newPassword)) return res.status(400).json({ error: ERROR_PASSWORD });
    if (await seg.vecesFiltrada(newPassword)) return res.status(400).json({ error: seg.ERROR_FILTRADA });
    const check = await comprobarCodigo(email, codigo, ipCliente(req));
    if (check.error) return res.status(check.status).json({ error: check.error });
    const user = check.user;

    // 2. Cifrar la nueva contraseña con bcrypt
    const hash = bcrypt.hashSync(newPassword, 10);

    // 3. Actualizar la contraseña en la base de datos y limpiar los campos de OTP
    await db.query(
      'UPDATE users SET password_hash = $1, reset_otp = NULL, reset_otp_expires = NULL, reset_attempts = 0, login_fallos = 0, login_bloqueado_hasta = NULL, sesiones_desde = NOW() WHERE id = $2',
      [hash, user.id]
    );
    await db.query('DELETE FROM login_intentos WHERE email = (SELECT LOWER(TRIM(email)) FROM users WHERE id = $1)', [user.id]);
    // Las sesiones abiertas antes del cambio dejan de valer (por si alguien entró con la contraseña antigua)
    olvidarEstado(user.id);

    res.json({ ok: true, message: 'Contraseña actualizada correctamente' });
  } catch (err) { next(err); }
});

module.exports = router;
