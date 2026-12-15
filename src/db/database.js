// src/db/database.js — PostgreSQL
const { Pool, types } = require('pg');
types.setTypeParser(1082, (valor) => valor);

if (!process.env.DATABASE_URL) {
  console.error("❌ Error: La variable de entorno DATABASE_URL no está configurada.");
}

// Forzar la lectura de variables de entorno si existiera un archivo .env
require('dotenv').config();

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error("❌ Error grave: DATABASE_URL no está definida en el entorno.");
}

const pool = new Pool({
  connectionString: connectionString,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Seguridad en Supabase: RLS activado y SIN políticas en todas las tablas.
// Así la API pública de Supabase (URL del proyecto + clave anon) no puede leer ni
// modificar nada. La app no se ve afectada: el servidor se conecta como dueño de
// las tablas, y RLS no se aplica al dueño. Se repite en cada arranque para que
// las tablas nuevas también queden protegidas.
async function activarRLS() {
  try {
    await pool.query('CREATE TABLE IF NOT EXISTS migraciones (nombre TEXT PRIMARY KEY, aplicada TIMESTAMP NOT NULL DEFAULT NOW())');
    const t = await pool.query(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity
    `);
    for (const { relname } of t.rows) {
      await pool.query(`ALTER TABLE public."${relname.replace(/"/g, '""')}" ENABLE ROW LEVEL SECURITY`);
      console.log(`🔒 RLS activado en ${relname}`);
    }
  } catch (err) {
    console.error('❌ No se pudo activar RLS:', err.message);
  }
}

// Una sola vez: quita de los datos ya guardados los caracteres que podrían colar
// código en la app (mismo cambio que hace src/utils/texto.js con los datos nuevos)
const COLUMNAS_TEXTO = {
  users: ['nombre', 'apellido', 'bio'],
  groups: ['name', 'type'],
  group_members: ['display_name'],
  expenses: ['description', 'payer_name', 'category', 'currency', 'pagado_por'],
  expense_splits: ['member_name'],
  friends: ['name', 'email', 'phone'],
  activity_log: ['message', 'group_name', 'type'],
  mensajes: ['autor'],
};
async function limpiarTextosGuardados() {
  try {
    const r = await pool.query("INSERT INTO migraciones (nombre) VALUES ('textos_seguros_v1') ON CONFLICT DO NOTHING RETURNING nombre");
    if (!r.rows[0]) return; // ya se hizo
    const { DE, A } = require('../utils/texto');
    let total = 0;
    for (const [tabla, cols] of Object.entries(COLUMNAS_TEXTO)) {
      for (const col of cols) {
        try {
          const u = await pool.query(
            `UPDATE ${tabla} SET ${col} = translate(${col}, $1, $2) WHERE ${col} ~ $3`, [DE, A, '[<>"\'`\\\\&]']);
          total += u.rowCount;
        } catch (e) {
          if (e.code !== '42703') console.error(`No se pudo limpiar ${tabla}.${col}:`, e.message); // 42703: la columna no existe
        }
      }
    }
    console.log(`🧹 Textos revisados: ${total} cambiados`);
  } catch (err) {
    console.error('❌ Error limpiando textos guardados:', err.message);
  }
}

const initSchema = async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id             SERIAL PRIMARY KEY,
        nombre         TEXT    NOT NULL DEFAULT '',
        apellido       TEXT    NOT NULL DEFAULT '',
        email          TEXT    UNIQUE,
        password_hash TEXT,
        tel            TEXT,
        bio            TEXT,
        avatar_url     TEXT,
        created_at     TIMESTAMP NOT NULL DEFAULT NOW(),
        updated_at     TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS groups (
        id         SERIAL PRIMARY KEY,
        owner_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
        name       TEXT    NOT NULL,
        type       TEXT    NOT NULL DEFAULT 'viaje'
                   CHECK (type IN ('viaje','casa','pareja','otros')),
        date_start TEXT    NOT NULL,
        date_end   TEXT    NOT NULL,
        closed_at  TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS group_members (
        id           SERIAL PRIMARY KEY,
        group_id     INTEGER NOT NULL REFERENCES groups(id)  ON DELETE CASCADE,
        user_id      INTEGER          REFERENCES users(id)   ON DELETE SET NULL,
        display_name TEXT    NOT NULL,
        balance      REAL    NOT NULL DEFAULT 0.0,
        joined_at    TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE (group_id, display_name)
      );

      CREATE TABLE IF NOT EXISTS friends (
        id         SERIAL PRIMARY KEY,
        owner_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name       TEXT    NOT NULL,
        email      TEXT,
        phone      TEXT,
        avatar_url TEXT,
        added_at   TIMESTAMP NOT NULL DEFAULT NOW(),
        UNIQUE (owner_id, name)
      );

      CREATE TABLE IF NOT EXISTS expenses (
        id           SERIAL PRIMARY KEY,
        group_id     INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        description  TEXT    NOT NULL,
        amount       REAL    NOT NULL CHECK (amount > 0),
        currency     TEXT    NOT NULL DEFAULT 'EUR',
        amount_base  REAL    NOT NULL,
        category     TEXT    NOT NULL DEFAULT 'other'
                     CHECK (category IN ('food','transport','hotel','activity','other')),
        payer_name   TEXT    NOT NULL,
        expense_date TEXT    NOT NULL,
        created_at   TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS expense_splits (
        id          SERIAL PRIMARY KEY,
        expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
        member_name TEXT    NOT NULL,
        share       REAL    NOT NULL
      );

      CREATE TABLE IF NOT EXISTS activity_log (
        id         SERIAL PRIMARY KEY,
        user_id    INTEGER REFERENCES users(id) ON DELETE CASCADE,
        type       TEXT    NOT NULL DEFAULT 'other',
        message    TEXT    NOT NULL,
        group_name TEXT,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS share_tokens (
        id         SERIAL PRIMARY KEY,
        group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        token      TEXT    NOT NULL UNIQUE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_group_members_group ON group_members(group_id);
      CREATE INDEX IF NOT EXISTS idx_expenses_group      ON expenses(group_id);
      CREATE INDEX IF NOT EXISTS idx_expense_splits_exp  ON expense_splits(expense_id);
      CREATE INDEX IF NOT EXISTS idx_activity_user       ON activity_log(user_id);
      CREATE INDEX IF NOT EXISTS idx_friends_owner       ON friends(owner_id);

      ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS group_name TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_otp TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_otp_expires TIMESTAMP;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_attempts INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS ticket TEXT;
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS member_id INTEGER;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_mini TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS terminos_aceptados_en TIMESTAMP;   -- cuándo aceptó los Términos y la Política (al registrarse)   -- foto de perfil pequeña (96 px) para mostrarla a grupos y amigos   -- en producción ya existía (creada a mano); así una base nueva también la tiene
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS es_pago BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS pago_bizum TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS pago_iban TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS login_fallos INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS login_bloqueado_hasta TIMESTAMP;

      -- Chat de cada grupo
      CREATE TABLE IF NOT EXISTS mensajes (
        id         SERIAL PRIMARY KEY,
        group_id   INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
        autor      TEXT,
        texto      TEXT    NOT NULL,
        tipo       TEXT    NOT NULL DEFAULT 'usuario',   -- 'usuario' | 'sistema'
        borrado    BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_mensajes_grupo ON mensajes(group_id, id);
      ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS respuesta_a INTEGER REFERENCES mensajes(id) ON DELETE SET NULL;
      -- Bloqueo de cuentas: se marca a mano en Supabase (users → bloqueado = true)
      ALTER TABLE users ADD COLUMN IF NOT EXISTS bloqueado BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS bloqueo_motivo TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS sesiones_desde TIMESTAMPTZ;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_pedidos INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_pedidos_desde TIMESTAMPTZ;
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS pago_estado TEXT;
      ALTER TABLE expenses ADD COLUMN IF NOT EXISTS pago_confirmar_antes TIMESTAMPTZ;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS ocr_usos INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS ocr_dia DATE;
      CREATE TABLE IF NOT EXISTS login_intentos (
        email           TEXT NOT NULL,
        ip              TEXT NOT NULL,
        fallos          INTEGER NOT NULL DEFAULT 0,
        bloqueado_hasta TIMESTAMPTZ,
        actualizado     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (email, ip)
      );
      DELETE FROM login_intentos WHERE actualizado < NOW() - INTERVAL '2 days';
      ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS imagen TEXT;   -- foto (data:image/jpeg;base64,...)
      ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS gif TEXT;      -- URL del GIF (GIPHY)
      -- Actividad y mensajes automáticos como evento + datos (cada uno los lee en su idioma: utils/eventos.js)
      ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS evento TEXT;
      ALTER TABLE activity_log ADD COLUMN IF NOT EXISTS datos JSONB;
      ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS evento TEXT;
      ALTER TABLE mensajes ADD COLUMN IF NOT EXISTS datos JSONB;
      CREATE TABLE IF NOT EXISTS reacciones (
        mensaje_id INTEGER NOT NULL REFERENCES mensajes(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        emoji      TEXT    NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT NOW(),
        PRIMARY KEY (mensaje_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS chat_lecturas (
        group_id     INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
        user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        ultimo_leido INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (group_id, user_id)
      );
      -- Notificaciones push (#68): móviles de cada usuario y avisos que desactivó
      CREATE TABLE IF NOT EXISTS dispositivos (
        token       TEXT PRIMARY KEY,                 -- identificador del móvil en Firebase
        user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plataforma  TEXT NOT NULL DEFAULT 'android',
        actualizado TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS dispositivos_usuario ON dispositivos (user_id);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avisos JSONB NOT NULL DEFAULT '{}'::jsonb;  -- {"chat": false} = desactivado
      -- Sesiones cerradas con «Cerrar sesión» (se borran solas cuando habrían caducado)
      CREATE TABLE IF NOT EXISTS sesiones_revocadas (
        jti     TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expira  TIMESTAMPTZ NOT NULL
      );
      -- Intentos fallidos por IP (contra cualquier cuenta), para frenar a quien prueba muchas
      CREATE TABLE IF NOT EXISTS intentos_ip (
        ip             TEXT NOT NULL,
        tipo           TEXT NOT NULL,              -- 'login' · 'codigo'
        fallos         INTEGER NOT NULL DEFAULT 0,
        desde          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        bloqueado_hasta TIMESTAMPTZ,
        PRIMARY KEY (ip, tipo)
      );
      ALTER TABLE users ADD COLUMN IF NOT EXISTS idioma TEXT;   -- 'es' · 'en' · NULL = el del dispositivo (#72)
      ALTER TABLE users ADD COLUMN IF NOT EXISTS idioma_app TEXT;   -- el último con el que se usó la app (para avisos y correos si idioma es NULL)
      ALTER TABLE users ADD COLUMN IF NOT EXISTS google_sub TEXT;   -- cuenta de Google vinculada (#69)
      CREATE UNIQUE INDEX IF NOT EXISTS users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;
      ALTER TABLE friends DROP COLUMN IF EXISTS notes;   -- las notas de amigos se quitaron (solo las veía su dueño)
    `);
    console.log('✅ Schema PostgreSQL inicializado u optimizado');
    await activarRLS();
    await limpiarTextosGuardados();
    // Se carga aquí (y no arriba) porque contactos.js usa este mismo módulo
    await require('../utils/contactos').migrarAmigosDeGrupos();
    await require('../utils/nombres').migrarNombresDeCuenta();
  } catch (err) {
    console.error('❌ Error inicializando schema:', err.message);
  }
};

// Ejecutar de forma asíncrona controlada sin colgar el hilo principal
initSchema();

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};