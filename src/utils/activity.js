// src/utils/activity.js — Actividad y mensajes automáticos del chat (PostgreSQL)
// Cada aviso se guarda como evento + datos (utils/eventos.js) para que cada persona
// lo lea en su idioma. En «message»/«texto» se guarda también la frase en español,
// que es la que ven las versiones antiguas de la app.
const db = require('../db/database');
const { texto, textoChat } = require('./eventos');

const json = d => JSON.stringify(d || {});

// Aviso solo para una persona (amigos, grupo creado…)
async function logActivity(userId, type, evento, datos = {}, groupName = null) {
  try {
    await db.query(
      'INSERT INTO activity_log (user_id, type, message, group_name, evento, datos) VALUES ($1, $2, $3, $4, $5, $6)',
      [userId, type, texto(evento, datos, 'es'), groupName, evento, json(datos)]
    );
  } catch (err) {
    console.error('Error logging activity:', err.message);
  }
}

// Nombre visible de quien hace el cambio (nombre del perfil o, si no, su nombre en el grupo)
async function actorName(groupId, userId) {
  try {
    const u = await db.query('SELECT nombre FROM users WHERE id = $1', [userId]);
    if (u.rows[0] && u.rows[0].nombre) return u.rows[0].nombre;
    const m = await db.query(
      'SELECT display_name FROM group_members WHERE group_id = $1 AND user_id = $2',
      [groupId, userId]
    );
    if (m.rows[0]) return m.rows[0].display_name;
  } catch (_) {}
  return null;   // «Alguien», en el idioma de quien lo lee
}

// Personas con cuenta del grupo (y su creador)
async function personasDelGrupo(groupId) {
  const g = (await db.query('SELECT name, owner_id FROM groups WHERE id = $1', [groupId])).rows[0];
  if (!g) return null;
  const m = await db.query('SELECT DISTINCT user_id FROM group_members WHERE group_id = $1 AND user_id IS NOT NULL', [groupId]);
  const ids = new Set(m.rows.map(r => r.user_id));
  if (g.owner_id) ids.add(g.owner_id);
  return { nombre: g.name, ids };
}

// Gastos y pagos: el mismo aviso para TODOS los del grupo con cuenta y, en el
// chat, el mismo sin «en "Grupo"». datos.quien y datos.grupo se añaden aquí.
async function logGroupActivity(groupId, actorId, type, evento, datos = {}) {
  try {
    const g = await personasDelGrupo(groupId);
    if (!g) return;
    g.ids.add(actorId);
    const d = { ...datos, quien: await actorName(groupId, actorId), grupo: g.nombre };
    for (const uid of g.ids) {
      await db.query(
        'INSERT INTO activity_log (user_id, type, message, group_name, evento, datos) VALUES ($1, $2, $3, $4, $5, $6)',
        [uid, type, texto(evento, d, 'es'), g.nombre, evento, json(d)]
      );
    }
    await mensajeSistema(groupId, evento, d);
  } catch (err) {
    console.error('Error logging group activity:', err.message);
  }
}

// Aviso en la actividad de todos los del grupo con cuenta (y del creador).
// eventoPara(userId, nombreDelGrupo) devuelve [evento, datos] para esa persona, o null
// para no avisarle; así quien lo hizo lee «Añadiste a…» y los demás «Ana añadió a…».
async function registrarEnGrupo(groupId, type, eventoPara) {
  try {
    const g = await personasDelGrupo(groupId);
    if (!g) return;
    for (const uid of g.ids) {
      const r = eventoPara(uid, g.nombre);
      if (!r) continue;
      const [evento, datos] = r;
      const d = { ...datos, grupo: g.nombre };
      await db.query('INSERT INTO activity_log (user_id, type, message, group_name, evento, datos) VALUES ($1, $2, $3, $4, $5, $6)',
        [uid, type, texto(evento, d, 'es'), g.nombre, evento, json(d)]);
    }
  } catch (err) {
    console.error('Error registrando actividad del grupo:', err.message);
  }
}

// Mensaje automático en el chat del grupo (gastos, pagos, altas y bajas)
async function mensajeSistema(groupId, evento, datos = {}, cliente = db) {
  try {
    await cliente.query("INSERT INTO mensajes (group_id, texto, tipo, evento, datos) VALUES ($1, $2, 'sistema', $3, $4)",
      [groupId, textoChat(evento, datos, 'es'), evento, json(datos)]);
  } catch (err) {
    console.error('Error en mensaje de sistema del chat:', err.message);
  }
}

module.exports = { logActivity, logGroupActivity, mensajeSistema, registrarEnGrupo, actorName };
