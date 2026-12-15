// src/routes/groups.js — PostgreSQL
const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db      = require('../db/database');
const { requireAuth } = require('../middleware/auth');
const { logActivity, registrarEnGrupo, actorName, mensajeSistema } = require('../utils/activity');
const { agregarAmigoSiNoExiste, sincronizarAmigosGrupo } = require('../utils/contactos');
const { recalcBalances } = require('./expenses');
const { pagosSinConfirmar, textoPagoPendiente, porConfirmar } = require('../utils/pagos');
const { formatoNumero } = require('../utils/importe');
const { renombrarParticipante } = require('../utils/nombres');

const router = express.Router();

// Tipos de grupo (los mismos que al crearlo) y fechas para los mensajes
const TIPOS_GRUPO = { viaje: 'Viaje', casa: 'Casa', pareja: 'Pareja', otros: 'Otros' };
const isoDia = d => (d instanceof Date ? d.toISOString() : String(d || '')).slice(0, 10);
const fechaLarga = d => { const [a, m, dd] = isoDia(d).split('-'); return `${dd}/${m}/${a}`; };

// Restos de redondeo de hasta 5 céntimos se consideran saldados
const MARGEN_SALDO = 0.05;

function computeDebts(members) {
  const pos = [], neg = [];
  members.forEach(m => {
    if (m.balance > MARGEN_SALDO)  pos.push({ name: m.display_name, amt:  m.balance });
    if (m.balance < -MARGEN_SALDO) neg.push({ name: m.display_name, amt: -m.balance });
  });
  pos.sort((a, b) => b.amt - a.amt);
  neg.sort((a, b) => b.amt - a.amt);
  const txns = [];
  let pi = 0, ni = 0;
  while (pi < pos.length && ni < neg.length) {
    const p = pos[pi], n = neg[ni];
    const amt = Math.min(p.amt, n.amt);
    txns.push({ from: n.name, to: p.name, amount: +amt.toFixed(2) });
    p.amt -= amt; n.amt -= amt;
    if (p.amt <= MARGEN_SALDO) pi++;
    if (n.amt <= MARGEN_SALDO) ni++;
  }
  return txns;
}

async function ownsGroup(groupId, userId) {
  const r = await db.query('SELECT id FROM groups WHERE id = $1 AND owner_id = $2', [groupId, userId]);
  return r.rows[0];
}

// ── GET /groups ───────────────────────────────────────────────────
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT g.*,
        (SELECT COUNT(*)::int FROM group_members WHERE group_id = g.id) AS member_count,
        (SELECT COUNT(*)::int FROM expenses WHERE group_id = g.id) AS expense_count,
        COALESCE((SELECT SUM(amount_base) FROM expenses WHERE group_id = g.id AND NOT es_pago), 0)::float AS total
      FROM groups g
      LEFT JOIN group_members gm ON gm.group_id = g.id
      WHERE gm.user_id = $1
      GROUP BY g.id
      ORDER BY g.created_at DESC
    `, [req.user.id]);
    res.json(result.rows);
  } catch (err) { next(err); }
});

// ── GET /groups/chat/no-leidos ────────────────────────────────────
// Mensajes del chat sin leer en cada uno de tus grupos (para los avisos)
router.get('/chat/no-leidos', requireAuth, async (req, res, next) => {
  try {
    const r = await db.query(`
      SELECT gm.group_id,
        (SELECT COUNT(*)::int FROM mensajes m
          WHERE m.group_id = gm.group_id AND NOT m.borrado
            AND (m.user_id IS NULL OR m.user_id <> $1)
            AND m.id > COALESCE((SELECT ultimo_leido FROM chat_lecturas l WHERE l.group_id = gm.group_id AND l.user_id = $1), 0)
        ) AS no_leidos
      FROM group_members gm WHERE gm.user_id = $1
    `, [req.user.id]);
    res.json(Object.fromEntries(r.rows.map(x => [x.group_id, x.no_leidos])));
  } catch (err) { next(err); }
});

// ── POST /groups ──────────────────────────────────────────────────
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { name, type = 'viaje', date_start, date_end } = req.body;
    if (!name || !date_start || !date_end) {
      return res.status(400).json({ error: 'Escribe el nombre del grupo y elige las fechas de inicio y fin' });
    }
    if (date_end < date_start) {
      return res.status(400).json({ error: 'La fecha de fin no puede ser anterior a la de inicio' });
    }
    const result = await db.query(`
      INSERT INTO groups (owner_id, name, type, date_start, date_end)
      VALUES ($1, $2, $3, $4, $5) RETURNING *
    `, [req.user.id, name, type, date_start, date_end]);

    const groupId = result.rows[0].id;
    const userRes = await db.query('SELECT nombre FROM users WHERE id = $1', [req.user.id]);
    // Quien crea el grupo entra con su primer nombre (como todos los que tienen cuenta)
    const ownerName = String(userRes.rows[0]?.nombre || '').trim().split(/\s+/)[0] || req.user.email.split('@')[0];
    await db.query(`
      INSERT INTO group_members (group_id, user_id, display_name)
      VALUES ($1, $2, $3)
    `, [groupId, req.user.id, ownerName]);
    logActivity(req.user.id, 'group', 'grupo.creado', { grupo: name }, name);
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
});

// Participantes con la foto pequeña de su cuenta (si la han subido)
const SQL_MIEMBROS_CON_FOTO = `
  SELECT gm.*, u.avatar_mini AS foto
  FROM group_members gm LEFT JOIN users u ON u.id = gm.user_id
  WHERE gm.group_id = $1 ORDER BY gm.joined_at`;

// ── GET /groups/:id ───────────────────────────────────────────────
router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const gRes = await db.query(`
      SELECT g.* FROM groups g
      LEFT JOIN group_members gm ON gm.group_id = g.id
      WHERE g.id = $1 AND gm.user_id = $2
      LIMIT 1
    `, [req.params.id, req.user.id]);
    const group = gRes.rows[0];
    if (!group) return res.status(404).json({ error: 'Grupo no encontrado' });

    const membersRes  = await db.query(SQL_MIEMBROS_CON_FOTO, [group.id]);
    const expensesRes = await db.query('SELECT * FROM expenses WHERE group_id = $1 ORDER BY expense_date DESC', [group.id]);

    // La imagen del comprobante no se envía en el listado (pesa mucho): solo si existe.
    // Se descarga aparte, al abrir el gasto.
    const expenses = expensesRes.rows.map(({ ticket, ...ex }) => ({ ...ex, has_ticket: !!ticket, por_confirmar: porConfirmar(ex) }));
    for (const ex of expenses) {
      const splits = await db.query('SELECT * FROM expense_splits WHERE expense_id = $1', [ex.id]);
      ex.splits = splits.rows;
    }

    res.json({ ...group, members: membersRes.rows, expenses });
  } catch (err) { next(err); }
});

// ── PATCH /groups/:id ─────────────────────────────────────────────
router.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const actual = (await db.query('SELECT * FROM groups WHERE id = $1', [req.params.id])).rows[0];
    const { closed_at } = req.body;
    const cambios = {};

    if (req.body.name !== undefined) {
      const name = String(req.body.name || '').trim();
      if (!name) return res.status(400).json({ error: 'El nombre del grupo no puede estar vacío' });
      if (name.length > 20) return res.status(400).json({ error: 'El nombre del grupo no puede superar 20 caracteres' });
      cambios.name = name;
    }
    if (req.body.type !== undefined) {
      if (!TIPOS_GRUPO[req.body.type]) return res.status(400).json({ error: 'Tipo de grupo no válido' });
      cambios.type = req.body.type;
    }
    for (const k of ['date_start', 'date_end']) {
      if (req.body[k] === undefined) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(req.body[k])) || isNaN(new Date(req.body[k]))) {
        return res.status(400).json({ error: 'Fecha no válida' });
      }
      cambios[k] = req.body[k];
    }
    if (cambios.date_start || cambios.date_end) {
      const ini = cambios.date_start || isoDia(actual.date_start);
      const fin = cambios.date_end || isoDia(actual.date_end);
      if (fin < ini) return res.status(400).json({ error: 'La fecha de fin no puede ser anterior a la de inicio' });
      // Los gastos ya registrados tienen que seguir dentro de las fechas del grupo
      // (los pagos no cuentan: se pueden hacer después de que acabe)
      const r = await db.query(`
        SELECT MIN(LEFT(expense_date, 10)) AS primero, MAX(LEFT(expense_date, 10)) AS ultimo
        FROM expenses WHERE group_id = $1 AND NOT COALESCE(es_pago, false)`, [req.params.id]);
      const { primero, ultimo } = r.rows[0] || {};
      if (primero && (isoDia(primero) < ini || isoDia(ultimo) > fin)) {
        return res.status(409).json({
          error: `Hay gastos del ${fechaLarga(primero)} al ${fechaLarga(ultimo)}: las fechas del grupo tienen que incluirlos. Cambia o borra esos gastos primero.`,
        });
      }
    }

    const fields = [], values = [];
    let i = 1;
    for (const [k, v] of Object.entries(cambios)) { fields.push(`${k} = $${i++}`); values.push(v); }
    if (closed_at !== undefined) { fields.push(`closed_at = $${i++}`); values.push(closed_at); }
    if (!fields.length) return res.status(400).json({ error: 'Nada que actualizar' });

    values.push(req.params.id);
    const result = await db.query(`UPDATE groups SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`, values);

    // Actividad para todo el grupo: qué cambió
    const partes = [];
    if (cambios.name && cambios.name !== actual.name) partes.push({ campo: 'nombre', antes: actual.name, despues: cambios.name });
    if (cambios.type && cambios.type !== actual.type) partes.push({ campo: 'tipo', antes: { t: 'tipo', v: actual.type }, despues: { t: 'tipo', v: cambios.type } });
    const iniNuevo = cambios.date_start || isoDia(actual.date_start), finNuevo = cambios.date_end || isoDia(actual.date_end);
    if (iniNuevo !== isoDia(actual.date_start) || finNuevo !== isoDia(actual.date_end)) {
      const rango = (a, b) => ({ t: 'rango', desde: { t: 'fecha', v: isoDia(a) }, hasta: { t: 'fecha', v: isoDia(b) } });
      partes.push({ campo: 'fechas', antes: rango(actual.date_start, actual.date_end), despues: rango(iniNuevo, finNuevo) });
    }
    if (partes.length) {
      const quien = await actorName(req.params.id, req.user.id);
      const cambiosGrupo = { t: 'cambios', v: partes };
      await registrarEnGrupo(req.params.id, 'group', uid => uid === req.user.id
        ? ['grupo.cambiado.yo', { cambios: cambiosGrupo }]
        : ['grupo.cambiado', { quien, cambios: cambiosGrupo }]);
    }
    res.json(result.rows[0]);
  } catch (err) { next(err); }
});

// ── DELETE /groups/:id ────────────────────────────────────────────
router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const memberRes = await db.query(
      'SELECT * FROM group_members WHERE group_id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    if (!memberRes.rows[0]) {
      return res.status(404).json({ error: 'No eres miembro de este grupo' });
    }

    const balance = parseFloat(memberRes.rows[0].balance);
    if (Math.abs(balance) > MARGEN_SALDO) {
      return res.status(422).json({
        titulo: 'Aún no puedes salir del grupo',
        error: balance > 0
          ? `Aún te deben ${formatoNumero(balance)}. Podrás salir cuando te hayan pagado.`
          : `Debes ${formatoNumero(Math.abs(balance))}. Podrás salir cuando hayas pagado.`
      });
    }
    // Un pago tuyo que quien cobra aún no ha confirmado también impide salir
    const sinConfirmar = await pagosSinConfirmar(req.params.id, memberRes.rows[0].display_name);
    if (sinConfirmar.length) {
      return res.status(422).json({ error: textoPagoPendiente(sinConfirmar[0]), pago_pendiente: true, titulo: 'Aún no puedes salir del grupo' });
    }

    // Quien sale, tal como aparece en el grupo (antes de quitarle)
    const quienSale = (await actorName(req.params.id, req.user.id)) || memberRes.rows[0].display_name;
    await db.query(
      'DELETE FROM group_members WHERE group_id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );

    // Solo cuentan las personas con cuenta: si quedan únicamente participantes
    // añadidos a mano, nadie podría volver a abrir el grupo y se elimina.
    const remaining = await db.query(
      'SELECT COUNT(*) FROM group_members WHERE group_id = $1 AND user_id IS NOT NULL',
      [req.params.id]
    );
    if (parseInt(remaining.rows[0].count) === 0) {
      await db.query('DELETE FROM groups WHERE id = $1', [req.params.id]);
    } else {
      // El grupo sigue para los demás: se les avisa en su actividad y en el chat
      await registrarEnGrupo(req.params.id, 'member', uid => uid === req.user.id ? null : ['grupo.salio', { nombre: quienSale }]);
      await mensajeSistema(req.params.id, 'chat.grupo.salio', { nombre: quienSale });
      const ownerCheck = await db.query(
        'SELECT id FROM groups WHERE id = $1 AND owner_id = $2',
        [req.params.id, req.user.id]
      );
      if (ownerCheck.rows[0]) {
        const nextMember = await db.query(
          'SELECT user_id FROM group_members WHERE group_id = $1 AND user_id IS NOT NULL LIMIT 1',
          [req.params.id]
        );
        if (nextMember.rows[0]) {
          await db.query(
            'UPDATE groups SET owner_id = $1 WHERE id = $2',
            [nextMember.rows[0].user_id, req.params.id]
          );
        }
      }
    }

    res.status(204).end();
  } catch (err) { next(err); }
});

// ── GET /groups/:id/members ───────────────────────────────────────
router.get('/:id/members', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const result = await db.query(SQL_MIEMBROS_CON_FOTO, [req.params.id]);
    res.json(result.rows);
  } catch (err) { next(err); }
});

// ── POST /groups/:id/members ──────────────────────────────────────
router.post('/:id/members', requireAuth, async (req, res, next) => {
  try {
    const memberCheck = await db.query(
      'SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    const isOwner = await ownsGroup(req.params.id, req.user.id);
    if (!isOwner && !memberCheck.rows[0]) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    // user_id no se acepta desde la app: una cuenta solo entra en un grupo con su enlace de invitación
    const { display_name, email = '', phone = '' } = req.body;
    if (!display_name) return res.status(400).json({ error: 'Escribe el nombre del participante' });

    // Sin distinguir mayúsculas ni espacios: "Juan" y "juan " son el mismo participante
    const existing = await db.query(
      'SELECT display_name FROM group_members WHERE group_id = $1 AND LOWER(TRIM(display_name)) = LOWER(TRIM($2))',
      [req.params.id, display_name]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: `El participante "${existing.rows[0].display_name}" ya existe` });
    }

    const result = await db.query(`
      INSERT INTO group_members (group_id, user_id, display_name)
      VALUES ($1, $2, $3) RETURNING *
    `, [req.params.id, null, display_name]);

    // Quien lo añade lo guarda en Amigos con el email/teléfono de la agenda (si vienen);
    // después, todos los del grupo con cuenta lo tienen también en Amigos
    try {
      await agregarAmigoSiNoExiste(req.user.id, { name: display_name, email: String(email).trim(), phone: String(phone).trim() });
      await sincronizarAmigosGrupo(req.params.id);
    } catch (e) { console.error('No se pudieron actualizar los amigos:', e.message); }

    // Actividad para todo el grupo y aviso en el chat
    const quien = await actorName(req.params.id, req.user.id);
    await registrarEnGrupo(req.params.id, 'member', uid => uid === req.user.id
      ? ['miembro.anadido.yo', { miembro: display_name }]
      : ['miembro.anadido', { quien, miembro: display_name }]);
    await mensajeSistema(req.params.id, 'chat.miembro.anadido', { quien, miembro: display_name });
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
});

// ── DELETE /groups/:id/members/:name ─────────────────────────────
router.delete('/:id/members/:name', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const mRes = await db.query(
      'SELECT * FROM group_members WHERE group_id = $1 AND display_name = $2',
      [req.params.id, req.params.name]
    );
    const member = mRes.rows[0];
    if (!member) return res.status(404).json({ error: 'Participante no encontrado' });
    // Con saldo pendiente no se puede quitar: su deuda (o lo que le deben) desaparecería
    // y las cuentas del resto no cuadrarían. Primero hay que registrar el pago.
    await recalcBalances(req.params.id);
    const saldo = Number((await db.query('SELECT balance FROM group_members WHERE id = $1', [member.id])).rows[0]?.balance) || 0;
    if (Math.abs(saldo) > MARGEN_SALDO) {
      return res.status(422).json({
        error: saldo < 0
          ? `${member.display_name} todavía debe ${formatoNumero(Math.abs(saldo))}. Registra el pago en «Cuentas finales» antes de eliminarlo.`
          : `A ${member.display_name} todavía le deben ${formatoNumero(saldo)}. Registra el pago en «Cuentas finales» antes de eliminarlo.`,
        saldo_pendiente: saldo,
      });
    }
    const sinConfirmar = await pagosSinConfirmar(req.params.id, member.display_name);
    if (sinConfirmar.length) {
      return res.status(422).json({ error: textoPagoPendiente(sinConfirmar[0], { quien: member.display_name }), pago_pendiente: true });
    }
    await db.query('DELETE FROM group_members WHERE id = $1', [member.id]);
    const quien = await actorName(req.params.id, req.user.id);
    await registrarEnGrupo(req.params.id, 'member', uid => uid === req.user.id
      ? ['miembro.quitado.yo', { miembro: member.display_name }]
      : ['miembro.quitado', { quien, miembro: member.display_name }]);
    await mensajeSistema(req.params.id, 'chat.miembro.quitado', { quien, miembro: member.display_name });
    res.status(204).end();
  } catch (err) { next(err); }
});

// ── GET /groups/:id/balances ──────────────────────────────────────
router.get('/:id/balances', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const result = await db.query(
      'SELECT display_name, balance FROM group_members WHERE group_id = $1 ORDER BY balance DESC',
      [req.params.id]
    );
    res.json(result.rows);
  } catch (err) { next(err); }
});

// ── GET /groups/:id/debts ─────────────────────────────────────────
router.get('/:id/debts', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const result = await db.query('SELECT * FROM group_members WHERE group_id = $1', [req.params.id]);
    res.json({ transactions: computeDebts(result.rows) });
  } catch (err) { next(err); }
});

// ── POST /groups/:id/share-link ───────────────────────────────────
router.post('/:id/share-link', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const existing = await db.query('SELECT token FROM share_tokens WHERE group_id = $1', [req.params.id]);
    if (existing.rows.length > 0) {
      return res.json({ token: existing.rows[0].token, url: `/shared/${existing.rows[0].token}` });
    }
    const token = uuidv4().replace(/-/g, '');
    await db.query('INSERT INTO share_tokens (group_id, token) VALUES ($1, $2)', [req.params.id, token]);
    res.status(201).json({ token, url: `/shared/${token}` });
  } catch (err) { next(err); }
});

// ── POST /groups/:id/share-link/renovar ──────────────────────────
// Crea un enlace nuevo y el anterior deja de funcionar (por si se ha
// compartido donde no debía). Solo quien creó el grupo.
router.post('/:id/share-link/renovar', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const token = uuidv4().replace(/-/g, '');
    await db.query('DELETE FROM share_tokens WHERE group_id = $1', [req.params.id]);
    await db.query('INSERT INTO share_tokens (group_id, token) VALUES ($1, $2)', [req.params.id, token]);
    const quien = await actorName(req.params.id, req.user.id);
    await mensajeSistema(req.params.id, 'chat.enlace.renovado', { quien });
    res.status(201).json({ token, url: `/shared/${token}` });
  } catch (err) { next(err); }
});

// ── GET /shared/:token ────────────────────────────────────────────
router.get('/shared/:token', async (req, res, next) => {
  try {
    const row = await db.query('SELECT group_id FROM share_tokens WHERE token = $1', [req.params.token]);
    if (!row.rows[0]) return res.status(404).json({ error: 'Enlace no válido o expirado' });

    const groupId = row.rows[0].group_id;
    const gRes    = await db.query('SELECT id, name, type, date_start, date_end FROM groups WHERE id = $1', [groupId]);
    const mRes    = await db.query('SELECT display_name, balance FROM group_members WHERE group_id = $1', [groupId]);
    const eRes    = await db.query('SELECT description, amount, currency, category, payer_name, expense_date FROM expenses WHERE group_id = $1 ORDER BY expense_date DESC', [groupId]);

    res.json({ group: gRes.rows[0], members: mRes.rows, expenses: eRes.rows, debts: computeDebts(mRes.rows) });
  } catch (err) { next(err); }
});

// ── GET /groups/:id/cobro/:name ───────────────────────────────────
// Cómo cobra un participante (Bizum / IBAN). Solo para miembros del grupo.
router.get('/:id/cobro/:name', requireAuth, async (req, res, next) => {
  try {
    const yo = await db.query('SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2', [req.params.id, req.user.id]);
    if (!yo.rows[0]) return res.status(404).json({ error: 'Grupo no encontrado' });
    const r = await db.query(`
      SELECT gm.display_name, gm.user_id, u.pago_bizum, u.pago_iban, u.nombre
      FROM group_members gm LEFT JOIN users u ON u.id = gm.user_id
      WHERE gm.group_id = $1 AND gm.display_name = $2
    `, [req.params.id, req.params.name]);
    const m = r.rows[0];
    if (!m) return res.status(404).json({ error: 'Participante no encontrado' });
    res.json({
      nombre: m.display_name,
      tiene_cuenta: !!m.user_id,
      titular: m.nombre || m.display_name,
      bizum: m.pago_bizum || null,
      iban: m.pago_iban || null,
    });
  } catch (err) { next(err); }
});

router.patch('/:id/members/:name/rename', requireAuth, async (req, res, next) => {
  try {
    if (!await ownsGroup(req.params.id, req.user.id)) {
      return res.status(404).json({ error: 'Grupo no encontrado' });
    }
    const display_name = String(req.body.display_name || '').trim();
    if (!display_name) return res.status(400).json({ error: 'Escribe el nombre del participante' });
    const miembro = (await db.query('SELECT user_id FROM group_members WHERE group_id = $1 AND display_name = $2', [req.params.id, req.params.name])).rows[0];
    if (!miembro) return res.status(404).json({ error: 'Participante no encontrado' });
    // Con cuenta: su nombre es el de su cuenta y solo lo cambia él (en Cuenta)
    if (miembro.user_id) {
      return res.status(403).json({ error: `${req.params.name} tiene cuenta en VakaPay: en los grupos aparece con el nombre de su cuenta y solo puede cambiarlo él.` });
    }

    const existing = await db.query(
      'SELECT id FROM group_members WHERE group_id = $1 AND LOWER(TRIM(display_name)) = LOWER(TRIM($2)) AND display_name <> $3',
      [req.params.id, display_name, req.params.name]
    );
    if (existing.rows.length > 0) return res.status(409).json({ error: 'Ya existe un participante con ese nombre' });

    await renombrarParticipante(req.params.id, req.params.name, display_name);
    res.json({ ok: true });
  } catch (err) { next(err); }
});

module.exports = router;
