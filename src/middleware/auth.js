// src/middleware/auth.js
// ================================================================
// Verifica la sesión (un JWT) y pone req.user = { id, email } si es válida.
// Dónde viaja la sesión (#148):
//   · Web: en una cookie HttpOnly (vp_sesion) que el JavaScript de la página no
//     puede leer. La app guarda solo la marca «cookie» y envía «Bearer cookie».
//   · APK (y versiones antiguas): en la cabecera Authorization: Bearer <token>.
// ================================================================

const jwt = require('jsonwebtoken');
const db  = require('../db/database');

// La clave de las sesiones tiene que venir de las variables de entorno.
// En Vercel o en producción, sin ella el servidor no arranca: el repositorio es
// público y una clave escrita aquí permitiría a cualquiera fabricar sesiones.
// En local, si falta, se usa una aleatoria (las sesiones caducan al reiniciar).
const JWT_SECRET = process.env.JWT_SECRET || (() => {
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('Falta la variable de entorno JWT_SECRET');
  }
  console.warn('⚠️  JWT_SECRET no definida: se usa una clave temporal solo para desarrollo local.');
  return require('crypto').randomBytes(32).toString('hex');
})();

// Mensaje para una cuenta bloqueada (con el motivo, si se ha escrito en Supabase)
function textoBloqueo(motivo) {
  const m = String(motivo || '').trim().replace(/\.+$/, '');
  return 'Tu cuenta está desactivada' + (m ? `: ${m}.` : '.') + ' Si crees que es un error, contacta con el soporte de VakaPay.';
}

// Estado de la cuenta (existe / bloqueada). Se guarda 20 s en memoria para no
// consultar la base de datos en cada petición seguida de la misma persona.
const _estado = new Map();
async function estadoCuenta(userId) {
  const c = _estado.get(userId);
  if (c && Date.now() - c.t < 20000) return c;
  const r = await db.query('SELECT bloqueado, bloqueo_motivo, FLOOR(EXTRACT(EPOCH FROM sesiones_desde))::bigint AS desde FROM users WHERE id = $1', [userId]);
  const e = { t: Date.now(), existe: !!r.rows[0], bloqueado: !!(r.rows[0] && r.rows[0].bloqueado), motivo: r.rows[0] && r.rows[0].bloqueo_motivo,
              desde: r.rows[0] && r.rows[0].desde ? Number(r.rows[0].desde) : 0 };
  _estado.set(userId, e);
  return e;
}

// ¿Esta sesión se cerró? (cada sesión lleva un identificador, «jti», que se
// apunta en sesiones_revocadas al cerrar sesión). También 20 s en memoria.
const _revocadas = new Map();
async function sesionRevocada(jti) {
  if (!jti) return false;   // sesiones de antes de este cambio: valen hasta que caduquen
  const c = _revocadas.get(jti);
  if (c && (c.revocada || Date.now() - c.t < 20000)) return c.revocada;
  const r = await db.query('SELECT 1 FROM sesiones_revocadas WHERE jti = $1', [jti]);
  const revocada = !!r.rows[0];
  _revocadas.set(jti, { t: Date.now(), revocada });
  if (_revocadas.size > 5000) _revocadas.clear();
  return revocada;
}

// ── Sesión en cookie (solo la web) ───────────────────────────────
const COOKIE = 'vp_sesion';
const MARCA = 'cookie';   // lo que guarda la web en lugar del token
const DIAS = 30;
const WEB_PROPIA = 'https://vakapay-app.vercel.app';
function leerCookie(req) {
  const m = String(req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : null;
}
function ponerCookie(res, token) {
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${DIAS * 86400}`);
}
function quitarCookie(res) {
  res.append('Set-Cookie', `${COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
}
// Al iniciar sesión: la web (cabecera X-Sesion: cookie) recibe la sesión en la cookie
// y en la respuesta solo la marca; la APK, el token como siempre.
function entregarSesion(req, res, token) {
  if (req.get('X-Sesion') !== MARCA) return token;
  ponerCookie(res, token);
  return MARCA;
}
// Con cookie, las peticiones que cambian datos tienen que venir de la propia web
// (además de SameSite=Strict): protección contra CSRF
function origenPropio(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const origen = req.get('Origin') || req.get('Referer') || '';
  if (!origen) return false;
  try {
    const u = new URL(origen);
    return u.origin === WEB_PROPIA || u.host === req.get('Host');
  } catch (_) { return false; }
}

async function requireAuth(req, res, next) {
  const header = req.headers['authorization'] || '';
  let token  = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token || token === MARCA) {
    const deCookie = leerCookie(req);
    if (deCookie) {
      if (!origenPropio(req)) return res.status(403).json({ error: 'Petición no permitida' });
      token = deCookie;
    } else if (token === MARCA) {
      // La web cree tener sesión, pero la cookie ya no está (caducó o se borró)
      return res.status(401).json({ error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.', sesion_invalida: true });
    } else token = null;
  }

  if (!token) {
    return res.status(401).json({ error: 'No autenticado. Incluye Authorization: Bearer <token>' });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido o expirado', sesion_invalida: true });
  }
  try {
    const e = await estadoCuenta(payload.sub);
    if (!e.existe) return res.status(401).json({ error: 'Esta cuenta ya no existe.', sesion_invalida: true });
    if (e.bloqueado) return res.status(403).json({ error: textoBloqueo(e.motivo), cuenta_bloqueada: true });
    // Sesiones anteriores a un cambio de contraseña ya no valen
    if (e.desde && (payload.iat || 0) < e.desde) return res.status(401).json({ error: 'Tu sesión ha caducado. Vuelve a iniciar sesión.', sesion_invalida: true });
    // Sesión cerrada con «Cerrar sesión»
    if (await sesionRevocada(payload.jti)) return res.status(401).json({ error: 'Esta sesión se cerró. Vuelve a iniciar sesión.', sesion_invalida: true });
  } catch (err) {
    return next(err);
  }
  req.user = { id: payload.sub, email: payload.email, jti: payload.jti || null, exp: payload.exp || null };
  req.token = token;
  next();
}

// Cada sesión lleva un identificador propio (jti) para poder cerrarla sola
function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email },
    JWT_SECRET,
    { expiresIn: '30d', jwtid: require('crypto').randomUUID() }
  );
}

// Cerrar ESTA sesión: su identificador queda anulado hasta que habría caducado
async function revocarSesion(user) {
  if (!user || !user.jti) return;
  const expira = user.exp ? new Date(user.exp * 1000) : new Date(Date.now() + 30 * 864e5);
  await db.query('INSERT INTO sesiones_revocadas (jti, user_id, expira) VALUES ($1, $2, $3) ON CONFLICT (jti) DO NOTHING', [user.jti, user.id, expira]);
  _revocadas.set(user.jti, { t: Date.now(), revocada: true });
  // De paso, se limpian las anuladas que ya habrían caducado
  await db.query('DELETE FROM sesiones_revocadas WHERE expira < NOW()').catch(() => {});
}

// Olvida el estado guardado de una cuenta (tras cambiar la contraseña, por ejemplo)
const olvidarEstado = userId => _estado.delete(userId);

// Billete de corta duración para terminar un registro (p. ej. el de Google):
// prueba que el servidor ya verificó la identidad, sin crear todavía la cuenta.
const jwtBillete = require('jsonwebtoken');
const firmarBillete = (datos, minutos = 15) => jwtBillete.sign({ ...datos, uso: 'registro' }, JWT_SECRET, { expiresIn: `${minutos}m` });
function leerBillete(billete) {
  try { const d = jwtBillete.verify(String(billete || ''), JWT_SECRET); return d.uso === 'registro' ? d : null; }
  catch (_) { return null; }
}

module.exports = { requireAuth, signToken, entregarSesion, ponerCookie, quitarCookie, MARCA, textoBloqueo, olvidarEstado, firmarBillete, leerBillete, revocarSesion };
