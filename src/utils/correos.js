// src/utils/correos.js — Correos de VakaPay (bienvenida y código para recuperar la contraseña)
// en el idioma de la app de quien los pide (cabecera X-Idioma; si no llega, español).
const escHtml = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TEXTOS = {
  es: {
    lema: 'Divide gastos, no amistades',
    usuario: 'usuario',
    bienvenida_asunto: '¡Bienvenido a VakaPay!',
    bienvenida_hola: '¡Hola, {nombre}! 👋',
    bienvenida_texto: 'Tu cuenta en VakaPay ha sido creada correctamente. Ya puedes empezar a crear grupos, registrar gastos y dividir cuentas con tus amigos.',
    bienvenida_registrado: 'Registrado con',
    bienvenida_no_fuiste: 'Si no has creado esta cuenta, puedes ignorar este mensaje.',
    codigo_asunto: 'Código de recuperación de contraseña - VakaPay',
    codigo_cabecera: 'Recuperación de acceso',
    codigo_hola: 'Hola, {nombre}',
    codigo_texto: 'Has solicitado restablecer tu contraseña. Utiliza el siguiente código de 6 dígitos:',
    codigo_caduca: 'Este código expira en 3 minutos.',
  },
  en: {
    lema: 'Split expenses, not friendships',
    usuario: 'there',
    bienvenida_asunto: 'Welcome to VakaPay!',
    bienvenida_hola: 'Hi, {nombre}! 👋',
    bienvenida_texto: 'Your VakaPay account is ready. You can start creating groups, logging expenses and splitting bills with your friends.',
    bienvenida_registrado: 'Signed up with',
    bienvenida_no_fuiste: 'If you didn’t create this account, you can ignore this email.',
    codigo_asunto: 'Password reset code - VakaPay',
    codigo_cabecera: 'Account recovery',
    codigo_hola: 'Hi, {nombre}',
    codigo_texto: 'You asked to reset your password. Use this 6-digit code:',
    codigo_caduca: 'This code expires in 3 minutes.',
  },
};
const textos = idioma => TEXTOS[idioma] || TEXTOS.es;

const marco = (T, cabecera, cuerpo) => `
  <div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;background:#121212;color:#F2F2F2;border-radius:12px;overflow:hidden;">
    <div style="background:#1a1a1a;padding:24px;text-align:center;border-bottom:2px solid #F5C800;">
      <h1 style="color:#F5C800;letter-spacing:3px;margin:0;font-size:2rem;">VAKAPAY</h1>
      <p style="color:#aaa;font-size:.8rem;margin:4px 0 0;">${cabecera}</p>
    </div>
    ${cuerpo}
    <div style="background:#1a1a1a;padding:16px;text-align:center;border-top:1px solid #333;">
      <p style="color:#555;font-size:.75rem;margin:0;">© 2026 VakaPay · ${T.lema}</p>
    </div>
  </div>
`;

function correoBienvenida(idioma, { nombre, email }) {
  const T = textos(idioma);
  return {
    subject: T.bienvenida_asunto,
    html: marco(T, T.lema, `
    <div style="padding:32px 24px;">
      <h2 style="color:#F2F2F2;margin-bottom:8px;">${T.bienvenida_hola.replace('{nombre}', escHtml(nombre || T.usuario))}</h2>
      <p style="color:#ccc;line-height:1.6;">${T.bienvenida_texto}</p>
      <div style="background:#1e1e1e;border:1px solid #333;border-radius:8px;padding:16px;margin:24px 0;text-align:center;">
        <p style="color:#aaa;font-size:.85rem;margin:0 0 4px;">${T.bienvenida_registrado}</p>
        <p style="color:#F5C800;font-weight:bold;margin:0;">${escHtml(email)}</p>
      </div>
      <p style="color:#ccc;line-height:1.6;">${T.bienvenida_no_fuiste}</p>
    </div>`),
  };
}

function correoCodigo(idioma, { nombre, codigo }) {
  const T = textos(idioma);
  return {
    subject: T.codigo_asunto,
    html: marco(T, T.codigo_cabecera, `
    <div style="padding:32px 24px;text-align:center;">
      <h2 style="color:#F2F2F2;margin-bottom:8px;">${T.codigo_hola.replace('{nombre}', escHtml(nombre || T.usuario))}</h2>
      <p style="color:#ccc;line-height:1.6;">${T.codigo_texto}</p>
      <div style="background:#1e1e1e;border:1px solid #F5C800;border-radius:8px;padding:20px;margin:24px 0;">
        <span style="color:#F5C800;font-size:2rem;font-weight:bold;letter-spacing:6px;">${escHtml(codigo)}</span>
      </div>
      <p style="color:#aaa;font-size:.85rem;">${T.codigo_caduca}</p>
    </div>`),
  };
}

module.exports = { correoBienvenida, correoCodigo, TEXTOS };
