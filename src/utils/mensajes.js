// src/utils/mensajes.js — Mensajes del servidor para la app, en el idioma de la app
// ================================================================
// Las rutas responden en español ({ error: '…' }, { titulo }, { message }…). Si la
// app pide otro idioma (cabecera X-Idioma, ver utils/eventos.js), este middleware
// cambia esos textos justo antes de enviarlos:
//   · EXACTOS: el texto español completo → su traducción.
//   · PATRONES: textos con datos dentro (nombres, importes…): expresión regular → función.
// Un mensaje nuevo en una ruta: añadir aquí su traducción (si falta, sale en español).
// ================================================================
const { idiomaDe } = require('./eventos');

// Importes en formato español (1.234,50) → inglés (1,234.50)
const cifra = s => s.replace(/[.,]/g, c => (c === '.' ? ',' : '.'));
const num = s => {
  const m = String(s).match(/^([−-]?)([\d.,]+)[\s\u00a0]*(€|US\$|£|ARS)?$/);
  if (!m) return String(s);
  const [, signo, n, simbolo] = m;
  if (!simbolo) return signo + cifra(n);
  return signo + (simbolo === 'ARS' ? 'ARS\u00a0' : simbolo) + cifra(n);
};
const plural = (n, s) => (Number(n) === 1 ? s : s + 's');

const EXACTOS = {
  en: {
    // Sesión y cuenta
    'No autenticado. Incluye Authorization: Bearer <token>': 'Not logged in. Include Authorization: Bearer <token>',
    'Token inválido o expirado': 'Invalid or expired session',
    'Esta cuenta ya no existe.': 'This account no longer exists.',
    'Tu sesión ha caducado. Vuelve a iniciar sesión.': 'Your session has expired. Please log in again.',
    'Esta sesión se cerró. Vuelve a iniciar sesión.': 'This session was closed. Please log in again.',
    'Email y contraseña son obligatorios': 'Email and password are required',
    'El email no es válido': 'That email isn’t valid',
    'Ya existe una cuenta con ese email': 'There’s already an account with that email',
    'Credenciales incorrectas': 'Incorrect email or password',
    'El acceso con Google no está configurado': 'Google sign-in isn’t set up',
    'Google no ha confirmado tu identidad. Inténtalo de nuevo.': 'Google didn’t confirm who you are. Try again.',
    'Falta la identificación de Google': 'Google sign-in details are missing',
    'Tu cuenta de Google no tiene un email verificado.': 'Your Google account doesn’t have a verified email.',
    'Han pasado demasiados minutos. Vuelve a pulsar «Seguir con Google».': 'Too much time has passed. Tap “Continue with Google” again.',
    'Para crear la cuenta tienes que aceptar los Términos y la Política de privacidad.': 'To create your account you need to accept the Terms and the Privacy Policy.',
    'Escribe tu nombre': 'Enter your name',
    'Ya existe una cuenta con ese email. Vuelve a pulsar «Seguir con Google» para entrar.': 'There’s already an account with that email. Tap “Continue with Google” again to log in.',
    'Usuario no encontrado': 'User not found',
    'El email es obligatorio': 'Email is required',
    'No existe una cuenta con ese correo': 'There’s no account with that email',
    'Has pedido demasiados códigos. Espera una hora o usa el último que recibiste.': 'You’ve asked for too many codes. Wait an hour or use the last one you got.',
    'No hemos podido enviarte el correo con el código. Contacta con soporte para que te lo facilite y pulsa «Tengo un código» para escribirlo.': 'We couldn’t send you the email with the code. Contact support to get it and tap “I have a code” to enter it.',
    'Código enviado correctamente': 'Code sent',
    'El código no es válido o ha expirado. Solicita uno nuevo.': 'That code isn’t valid or has expired. Ask for a new one.',
    'Demasiados intentos. Solicita un código nuevo.': 'Too many attempts. Ask for a new code.',
    'El código ingresado no es válido o ha expirado': 'That code isn’t valid or has expired',
    'Email y código son obligatorios': 'Email and code are required',
    'Código verificado correctamente': 'Code verified',
    'Todos los campos son obligatorios': 'All fields are required',
    'Contraseña actualizada correctamente': 'Password updated',
    'Esa contraseña aparece en filtraciones de datos conocidas y es fácil de adivinar. Elige otra distinta.': 'That password shows up in known data leaks and is easy to guess. Pick a different one.',
    'Idioma no válido': 'Invalid language',
    'Ese email ya está en uso': 'That email is already in use',
    'Identificador de móvil no válido': 'Invalid phone ID',
    'Nada que cambiar': 'Nothing to change',
    'Nada que actualizar': 'Nothing to update',
    'Miniatura no válida': 'Invalid thumbnail',
    'Foto no disponible': 'Photo not available',
    'Tienes cuentas pendientes en grupos compartidos. Sáldalas antes de continuar.': 'You have outstanding balances in shared groups. Settle them before carrying on.',
    'Solo se admiten fotos (JPG, PNG, WEBP o GIF)': 'Only photos are allowed (JPG, PNG, WEBP or GIF)',
    'No se recibió ningún archivo': 'No file received',
    'Imagen no válida o demasiado grande': 'Invalid or too large image',
    'El teléfono es obligatorio': 'Phone is required',
    'Falta el prefijo del país (ej: +34)': 'Country code missing (e.g. +34)',
    'El número de teléfono no es válido para ese país': 'That phone number isn’t valid for that country',
    'El teléfono para Bizum no es válido': 'The Bizum phone number isn’t valid',
    'El IBAN no es válido': 'That IBAN isn’t valid',
    // Grupos y participantes
    'Grupo no encontrado': 'Group not found',
    'Escribe el nombre del grupo y elige las fechas de inicio y fin': 'Enter the group name and pick the start and end dates',
    'La fecha de fin no puede ser anterior a la de inicio': 'The end date can’t be before the start date',
    'El nombre del grupo no puede estar vacío': 'The group name can’t be empty',
    'El nombre del grupo no puede superar 20 caracteres': 'The group name can’t be longer than 20 characters',
    'Tipo de grupo no válido': 'Invalid group type',
    'Fecha no válida': 'Invalid date',
    'No eres miembro de este grupo': 'You’re not a member of this group',
    'Aún no puedes salir del grupo': 'You can’t leave the group yet',
    'Escribe el nombre del participante': 'Enter the member’s name',
    'Participante no encontrado': 'Member not found',
    'Ya existe un participante con ese nombre': 'There’s already a member with that name',
    'Enlace no válido o expirado': 'Invalid or expired link',
    'Ese participante ya no está disponible. Elige otro o entra como nuevo.': 'That member isn’t available any more. Pick another or join as new.',
    // Gastos y pagos
    'El importe no es válido': 'That amount isn’t valid',
    'Participantes no válidos': 'Invalid members',
    'Participante no encontrado en el grupo': 'Member not found in the group',
    'Solo quien pagó o quien cobró puede anular o cambiar este pago': 'Only the person who paid or who got paid can cancel or change this payment',
    'Un pago debe tener un único destinatario': 'A payment must have a single recipient',
    'Faltan campos obligatorios': 'Some required fields are missing',
    'Comprobante no válido o demasiado grande': 'Invalid or too large receipt',
    'Solo quien paga o quien cobra puede registrar este pago': 'Only the person paying or getting paid can log this payment',
    'Gasto no encontrado': 'Expense not found',
    'Este gasto ya no existe: puede que alguien lo haya eliminado.': 'This expense no longer exists: someone may have deleted it.',
    'Este gasto ya no existe: puede que ya se haya eliminado.': 'This expense no longer exists: it may have been deleted already.',
    'Los pagos no se editan: anúlalo y vuelve a registrarlo': 'Payments can’t be edited: cancel it and log it again',
    'Pago no encontrado': 'Payment not found',
    'Solo quien cobra puede confirmar este pago': 'Only the person getting paid can confirm this payment',
    'Este pago ya está confirmado': 'This payment is already confirmed',
    'Escribe un importe mayor que cero. Si no recibiste nada, rechaza el pago.': 'Enter an amount greater than zero. If you didn’t get anything, reject the payment.',
    // Amigos
    'Escribe un nombre': 'Enter a name',
    'Amigo no encontrado': 'Friend not found',
    // Chat
    'Envía la foto y el GIF por separado': 'Send the photo and the GIF separately',
    'La foto no es válida o es demasiado grande': 'The photo isn’t valid or is too large',
    'GIF no válido': 'Invalid GIF',
    'Un GIF no lleva texto': 'A GIF can’t have text',
    'El mensaje está vacío': 'The message is empty',
    'El mensaje al que respondes ya no existe': 'The message you’re replying to no longer exists',
    'Foto no encontrada': 'Photo not found',
    'Mensaje no encontrado': 'Message not found',
    'Reacción no válida': 'Invalid reaction',
    'ultimo no válido': 'Invalid last-read message',
    'Escribe un mensaje': 'Write a message',
    'Opción de limpieza no válida': 'Invalid clean-up option',
    // Tickets
    'El escaneo de tickets no está configurado en el servidor': 'Receipt scanning isn’t set up on the server',
    'No se recibió ninguna imagen': 'No image received',
    'Formato de imagen no admitido': 'Image format not supported',
    'La imagen es demasiado grande': 'The image is too large',
    'No se pudo analizar el ticket': 'Couldn’t scan the receipt',
    // Errores generales
    'Eso ya existe (por ejemplo, un nombre repetido). Prueba con otro.': 'That already exists (for example, a repeated name). Try another.',
    'Algún dato no es válido. Revísalo e inténtalo de nuevo.': 'Something isn’t valid. Check it and try again.',
    'Es demasiado grande para enviarlo. Prueba con una imagen más pequeña.': 'It’s too big to send. Try a smaller image.',
    'El servidor ha tenido un problema. Inténtalo de nuevo en un momento.': 'The server had a problem. Try again in a moment.',
  },
};

// [expresión, función(…partes) → texto en inglés]
const PATRONES = {
  en: [
    [/^La contraseña debe tener al menos (\d+) caracteres, con una mayúscula, una minúscula, un número y un símbolo$/,
      n => `Your password needs at least ${n} characters, with an uppercase letter, a lowercase letter, a number and a symbol`],
    [/^Demasiados intentos fallidos\. Vuelve a intentarlo en (\d+) minutos? o restablece tu contraseña\.$/,
      m => `Too many failed attempts. Try again in ${m} ${plural(m, 'minute')} or reset your password.`],
    [/^Demasiados intentos desde esta conexión\. Vuelve a intentarlo en (\d+) minutos?\.$/,
      m => `Too many attempts from this connection. Try again in ${m} ${plural(m, 'minute')}.`],
    [/^Máximo (\d+) caracteres$/, n => `${n} characters max`],
    [/^La contraseña puede tener como máximo (\d+) caracteres$/, n => `Your password can be ${n} characters at most`],
    [/^Tu cuenta está desactivada(?:: (.+?))?\. Si crees que es un error, contacta con el soporte de VakaPay\.$/,
      m => `Your account is disabled${m ? `: ${m}` : ''}. If you think this is a mistake, contact VakaPay support.`],
    [/^(.+) no tiene deudas pendientes en este grupo\. Puede que este pago ya se haya registrado\.$/,
      q => `${q} has no outstanding debts in this group. This payment may already have been logged.`],
    [/^A (.+) ya no se le debe nada en este grupo\. Puede que este pago ya se haya registrado\.$/,
      q => `${q} isn’t owed anything in this group any more. This payment may already have been logged.`],
    [/^El pago \((.+)\) es mayor de lo pendiente \((.+)\)\. Puede que parte ya se haya registrado: vuelve a calcular las deudas\.$/,
      (a, b) => `The payment (${num(a)}) is more than what’s owed (${num(b)}). Part of it may already have been logged: work out the debts again.`],
    [/^El importe no puede ser mayor que el pago registrado \((.+)\)$/, a => `The amount can’t be more than the logged payment (${num(a)})`],
    [/^Ya tienes a "(.+)" en tus amigos \(mismo (email|teléfono|nombre)\)$/,
      (n, c) => `You already have "${n}" in your friends (same ${{ email: 'email', 'teléfono': 'phone', nombre: 'name' }[c]})`],
    [/^(.+) tiene cuenta en VakaPay: su email y su teléfono no se cambian desde aquí\.$/,
      n => `${n} has a VakaPay account: their email and phone can’t be changed from here.`],
    [/^Hay gastos del (.+) al (.+): las fechas del grupo tienen que incluirlos\. Cambia o borra esos gastos primero\.$/,
      (a, b) => `There are expenses from ${a} to ${b}: the group’s dates need to include them. Change or delete those expenses first.`],
    [/^Aún te deben (.+)\. Podrás salir cuando te hayan pagado\.$/, a => `You’re still owed ${num(a)}. You can leave once you’ve been paid.`],
    [/^Debes (.+)\. Podrás salir cuando hayas pagado\.$/, a => `You owe ${num(a)}. You can leave once you’ve paid.`],
    [/^El participante "(.+)" ya existe$/, n => `The member "${n}" already exists`],
    [/^(.+) todavía debe (.+)\. Registra el pago en «Cuentas finales» antes de eliminarlo\.$/,
      (n, a) => `${n} still owes ${num(a)}. Log the payment in “Settle up” before removing them.`],
    [/^A (.+) todavía le deben (.+)\. Registra el pago en «Cuentas finales» antes de eliminarlo\.$/,
      (n, a) => `${n} is still owed ${num(a)}. Log the payment in “Settle up” before removing them.`],
    [/^(.+) tiene cuenta en VakaPay: en los grupos aparece con el nombre de su cuenta y solo puede cambiarlo él\.$/,
      n => `${n} has a VakaPay account: in groups they show up with their account name and only they can change it.`],
    [/^En el grupo ya hay un participante llamado "(.+)"\. ¿Eres tú\?$/, n => `There’s already a member called "${n}" in the group. Is that you?`],
    [/^Has llegado al límite de (\d+) escaneos por hoy\. Escribe el importe a mano o inténtalo mañana\.$/,
      n => `You’ve reached the limit of ${n} scans for today. Enter the amount by hand or try again tomorrow.`],
    [/^El pago de (.+) de (.+) a (.+) está pendiente de que (.+) lo confirme\. Podrás eliminarlo cuando lo confirme, o el (.+) si no responde\.$/,
      (q, a, p, p2, f) => `${q}’s payment of ${num(a)} to ${p} is waiting for ${p2} to confirm it. You can remove them once it’s confirmed, or on ${f} if they don’t reply.`],
    [/^Tu pago de (.+) a (.+) está pendiente de que lo confirme\. Podrás (salir del grupo|eliminar tu cuenta|borrar tus datos) cuando lo confirme, o el (.+) si no responde\.$/,
      (a, p, acc, f) => `Your payment of ${num(a)} to ${p} is waiting for them to confirm it. You can ${{ 'salir del grupo': 'leave the group', 'eliminar tu cuenta': 'delete your account', 'borrar tus datos': 'delete your data' }[acc]} once they confirm it, or on ${f} if they don’t reply.`],
    [/^(El nombre|El apellido|«Sobre mí») no es válido$/, c => `${campo(c)} isn’t valid`],
    [/^(El nombre|El apellido|«Sobre mí») debe tener al menos (\d+) caracteres$/, (c, n) => `${campo(c)} needs at least ${n} characters`],
    [/^(El nombre|El apellido|«Sobre mí») puede tener como máximo (\d+) caracteres$/, (c, n) => `${campo(c)} can be ${n} characters at most`],
  ],
};
const campo = c => ({ 'El nombre': 'The first name', 'El apellido': 'The last name', '«Sobre mí»': '“About me”' }[c] || c);

// Un texto del servidor en otro idioma (si no se conoce, se queda como está)
function traducirMensaje(texto, idioma) {
  if (idioma === 'es' || typeof texto !== 'string' || !texto) return texto;
  const exacto = EXACTOS[idioma] && EXACTOS[idioma][texto];
  if (exacto) return exacto;
  for (const [re, fn] of (PATRONES[idioma] || [])) {
    const m = texto.match(re);
    if (m) return fn(...m.slice(1));
  }
  return texto;
}

const CAMPOS = ['error', 'titulo', 'message', 'detalle', 'mensaje'];
// Middleware: traduce los textos de las respuestas JSON al idioma de la app
function traducirRespuestas(req, res, next) {
  const idioma = idiomaDe(req);
  if (idioma === 'es') return next();
  const json = res.json.bind(res);
  res.json = (cuerpo) => {
    if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) {
      const copia = { ...cuerpo };
      for (const c of CAMPOS) if (typeof copia[c] === 'string') copia[c] = traducirMensaje(copia[c], idioma);
      return json(copia);
    }
    return json(cuerpo);
  };
  next();
}

module.exports = { traducirRespuestas, traducirMensaje, EXACTOS, PATRONES };
