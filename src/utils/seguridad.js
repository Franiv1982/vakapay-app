// src/utils/seguridad.js — Contraseñas filtradas y límite de intentos por IP
// ================================================================
const crypto = require('crypto');
const db = require('../db/database');

// ── Contraseñas filtradas (Have I Been Pwned, «Pwned Passwords») ──
// No se envía la contraseña: solo los 5 primeros caracteres de su huella SHA-1
// (k-anonimato). El servicio devuelve todas las huellas que empiezan así y
// aquí se mira si está la nuestra. Si el servicio no responde en 3 s, se deja
// pasar (no se bloquea el registro por un fallo ajeno).
const FILTRADAS_PRUEBA = new Set(['Filtrada123!']);   // solo en las pruebas automáticas
async function vecesFiltrada(password) {
  if (process.env.NODE_ENV === 'test') return FILTRADAS_PRUEBA.has(password) ? 1 : 0;
  const sha1 = crypto.createHash('sha1').update(String(password)).digest('hex').toUpperCase();
  const prefijo = sha1.slice(0, 5), resto = sha1.slice(5);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 3000);
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${prefijo}`, {
      headers: { 'Add-Padding': 'true', 'User-Agent': 'VakaPay' }, signal: ctl.signal,
    });
    if (!r.ok) return 0;
    for (const linea of (await r.text()).split('\n')) {
      const [h, n] = linea.trim().split(':');
      if (h === resto) return Number(n) || 0;
    }
    return 0;
  } catch (_) {
    return 0;
  } finally { clearTimeout(t); }
}
const ERROR_FILTRADA = 'Esa contraseña aparece en filtraciones de datos conocidas y es fácil de adivinar. Elige otra distinta.';

// ── Límite por IP (contra cualquier cuenta) ──────────────────────
// Frena a quien prueba una contraseña común contra muchas cuentas, o códigos de
// recuperación de muchas personas, desde la misma conexión. Es generoso porque
// varias personas pueden compartir IP (wifi de una oficina, datos móviles).
const LIMITE_IP = { login: 30, codigo: 15 };   // fallos en 15 minutos
const VENTANA_MIN = 15, BLOQUEO_IP_MIN = 15;

function ipCliente(req) {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return String(req.headers['x-real-ip'] || xff || req.socket?.remoteAddress || 'desconocida').slice(0, 64);
}

// Minutos que le quedan de espera a esta IP (0 = puede seguir)
async function esperaIp(ip, tipo) {
  const r = await db.query(
    `SELECT GREATEST(0, CEIL(EXTRACT(EPOCH FROM (bloqueado_hasta - NOW())) / 60))::int AS minutos
     FROM intentos_ip WHERE ip = $1 AND tipo = $2`, [ip, tipo]);
  return r.rows[0] ? r.rows[0].minutos : 0;
}

// Apunta un fallo; si llega al límite, bloquea la IP. Devuelve los minutos de espera (0 si no)
async function falloIp(ip, tipo) {
  const r = await db.query(`
    INSERT INTO intentos_ip (ip, tipo, fallos, desde) VALUES ($1, $2, 1, NOW())
    ON CONFLICT (ip, tipo) DO UPDATE SET
      fallos = CASE WHEN intentos_ip.desde < NOW() - INTERVAL '${VENTANA_MIN} minutes' THEN 1 ELSE intentos_ip.fallos + 1 END,
      desde  = CASE WHEN intentos_ip.desde < NOW() - INTERVAL '${VENTANA_MIN} minutes' THEN NOW() ELSE intentos_ip.desde END
    RETURNING fallos`, [ip, tipo]);
  if (r.rows[0].fallos < LIMITE_IP[tipo]) return 0;
  await db.query(`UPDATE intentos_ip SET fallos = 0, desde = NOW(), bloqueado_hasta = NOW() + INTERVAL '${BLOQUEO_IP_MIN} minutes' WHERE ip = $1 AND tipo = $2`, [ip, tipo]);
  return BLOQUEO_IP_MIN;
}
const textoEsperaIp = m => `Demasiados intentos desde esta conexión. Vuelve a intentarlo en ${m} minuto${m === 1 ? '' : 's'}.`;

module.exports = { vecesFiltrada, ERROR_FILTRADA, ipCliente, esperaIp, falloIp, textoEsperaIp, LIMITE_IP };
