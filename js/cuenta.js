// Cuentas con correo y contraseña (Supabase Auth) y respaldo de los datos en la nube.
// Sin librerías: habla directo con la API REST de Supabase.
//
// La app sigue funcionando sin conexión: los datos viven en el teléfono (localStorage)
// y se suben a la cuenta cuando hay internet. Al ingresar en otro teléfono se bajan.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const SESION = 'pv_sesion';
const PENDIENTE = 'pv_pendiente';
// Lo que se respalda en la cuenta: clave en la nube → clave en el teléfono
const CLAVES = { perfil: 'pv_perfil', libreta: 'pv_libreta', contactos: 'pv_contactos' };

export const configurada = () => !/PENDIENTE/.test(SUPABASE_URL + SUPABASE_KEY);

/* ---------- Sesión ---------- */

export function sesion() {
  try { return JSON.parse(localStorage.getItem(SESION)); } catch { return null; }
}
const guardarSesion = s => localStorage.setItem(SESION, JSON.stringify(s));

function deRespuesta(r) {
  return {
    access_token: r.access_token,
    refresh_token: r.refresh_token,
    expira: Date.now() + (r.expires_in || 3600) * 1000,
    usuario: { id: r.user && r.user.id, email: r.user && r.user.email },
  };
}

/** Error con un código que la pantalla traduce (ver cuenta.err.* en i18n.js). */
class ErrorCuenta extends Error {
  constructor(codigo) { super(codigo); this.codigo = codigo; }
}

function codigoDe(status, cuerpo) {
  const txt = `${cuerpo.error_code || ''} ${cuerpo.code || ''} ${cuerpo.msg || ''} ${cuerpo.error_description || ''} ${cuerpo.message || ''}`.toLowerCase();
  // Enlaces del correo vencidos o ya usados (antes que 'correo': su mensaje dice "is invalid")
  if (txt.includes('otp_expired') || txt.includes('expired') || txt.includes('flow_state')) return 'enlace';
  if (txt.includes('email_not_confirmed') || txt.includes('not confirmed')) return 'noConfirmado';
  if (txt.includes('invalid_credentials') || txt.includes('invalid login')) return 'credenciales';
  if (txt.includes('already') || txt.includes('user_already_exists')) return 'existe';
  if (txt.includes('weak_password') || txt.includes('password should')) return 'clave';
  if (txt.includes('email_address_invalid') || txt.includes('invalid format') || txt.includes('is invalid')) return 'correo';
  if (status === 429 || txt.includes('rate limit')) return 'limite';
  return 'otro';
}

async function api(ruta, { method = 'GET', body, token, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(SUPABASE_URL + ruta, {
      method,
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token || SUPABASE_KEY}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ErrorCuenta('red');
  }
  const texto = await res.text();
  const datos = texto ? (() => { try { return JSON.parse(texto); } catch { return {}; } })() : null;
  if (!res.ok) throw new ErrorCuenta(codigoDe(res.status, datos || {}));
  return datos;
}

// Adónde vuelve el usuario al abrir el enlace del correo (la misma app)
const volverA = () => encodeURIComponent(location.origin + location.pathname);

export async function registrar(email, clave, novedades, idioma) {
  if (clave.length < 8) throw new ErrorCuenta('clave');
  const r = await api(`/auth/v1/signup?redirect_to=${volverA()}`, {
    method: 'POST',
    body: { email, password: clave, data: { novedades: !!novedades, idioma } },
  });
  // Con confirmación de correo activada no llega sesión: hay que abrir el enlace primero.
  if (r && r.access_token) { guardarSesion(deRespuesta(r)); await alIngresar(); return 'dentro'; }
  // Supabase responde igual (sin error) si el correo ya existía, pero sin identidades.
  if (r && Array.isArray(r.identities) && r.identities.length === 0) throw new ErrorCuenta('existe');
  return 'revisaCorreo';
}

export async function ingresar(email, clave) {
  const r = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: clave } });
  guardarSesion(deRespuesta(r));
  await alIngresar();
}

export async function recuperar(email) {
  await api(`/auth/v1/recover?redirect_to=${volverA()}`, { method: 'POST', body: { email } });
}

export async function cambiarClave(clave) {
  if (clave.length < 8) throw new ErrorCuenta('clave');
  await api('/auth/v1/user', { method: 'PUT', token: await token(), body: { password: clave } });
}

/** Token vigente; lo renueva si venció. Sin conexión devuelve el que hay. */
export async function token() {
  const s = sesion();
  if (!s) throw new ErrorCuenta('sinSesion');
  if (s.expira - Date.now() > 60_000) return s.access_token;
  try {
    const r = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } });
    guardarSesion(deRespuesta(r));
    return r.access_token;
  } catch (e) {
    // Si la sesión fue revocada (otra persona cerró sesión o se borró la cuenta), se sale.
    if (e.codigo !== 'red') { olvidarTodo(); throw new ErrorCuenta('sinSesion'); }
    return s.access_token;
  }
}

/**
 * Al abrir el enlace del correo, Supabase vuelve con #access_token=...&type=signup|recovery
 * o con #error=... Se procesa antes que el router de la app. Devuelve qué pasó, o null.
 */
export async function leerEnlace() {
  const h = location.hash.slice(1);
  if (!/(^|&)(access_token|error)=/.test(h)) return null;
  const p = new URLSearchParams(h);
  history.replaceState(null, '', location.pathname + location.search);
  if (p.get('error')) return { tipo: 'error', codigo: codigoDe(400, { error_code: p.get('error_code'), error_description: p.get('error_description') }) };
  const r = { access_token: p.get('access_token'), refresh_token: p.get('refresh_token'), expires_in: +p.get('expires_in') || 3600 };
  try {
    const u = await api('/auth/v1/user', { token: r.access_token });
    guardarSesion(deRespuesta({ ...r, user: u }));
  } catch {
    return { tipo: 'error', codigo: 'enlace' };
  }
  await alIngresar().catch(() => {});
  return { tipo: p.get('type') === 'recovery' ? 'nuevaClave' : 'activada' };
}

export async function salir() {
  const s = sesion();
  if (s) api('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {});
  olvidarTodo();
}

export async function borrarCuenta() {
  await api('/rest/v1/rpc/borrar_mi_cuenta', { method: 'POST', token: await token(), body: {} });
  olvidarTodo();
}

// En un teléfono compartido, al salir no quedan los datos de la mascota a la vista.
function olvidarTodo() {
  localStorage.removeItem(SESION);
  localStorage.removeItem(PENDIENTE);
  Object.values(CLAVES).forEach(k => localStorage.removeItem(k));
}

/* ---------- Datos en la nube ---------- */

const leerLocal = k => { try { return JSON.parse(localStorage.getItem(CLAVES[k])); } catch { return null; } };
const vacio = v => v == null || (Array.isArray(v) ? v.length === 0 : Object.keys(v).length === 0);

function pendientes() {
  try { return new Set(JSON.parse(localStorage.getItem(PENDIENTE)) || []); } catch { return new Set(); }
}
const guardarPendientes = s => localStorage.setItem(PENDIENTE, JSON.stringify([...s]));
export const hayPendientes = () => pendientes().size > 0;

/**
 * Primer ingreso en este teléfono: junta lo que hay aquí con lo de la cuenta.
 * La libreta se une por id; el perfil y los contactos de la cuenta mandan si existen.
 */
async function alIngresar() {
  const remotos = await api('/rest/v1/datos?select=clave,valor', { token: await token() });
  const nube = Object.fromEntries((remotos || []).map(r => [r.clave, r.valor]));
  const subir = new Set();
  for (const k of Object.keys(CLAVES)) {
    const local = leerLocal(k);
    let final = nube[k];
    if (k === 'libreta') {
      const porId = new Map((nube.libreta || []).map(r => [r.id, r]));
      (local || []).forEach(r => { if (!porId.has(r.id)) { porId.set(r.id, r); subir.add(k); } });
      final = [...porId.values()];
    } else if (vacio(final) && !vacio(local)) {
      final = local;
      subir.add(k);
    }
    if (!vacio(final)) localStorage.setItem(CLAVES[k], JSON.stringify(final));
  }
  guardarPendientes(new Set([...pendientes(), ...subir]));
  await sincronizar();
}

/** Avisa que cambió un dato del teléfono; se sube apenas se pueda. */
export function cambio(clave) {
  if (!sesion() || !CLAVES[clave]) return;
  const p = pendientes(); p.add(clave); guardarPendientes(p);
  clearTimeout(cambio.timer);
  cambio.timer = setTimeout(() => sincronizar().catch(() => {}), 800);
}

/** Sube lo pendiente. Si no hay conexión queda para después (evento online o próxima apertura). */
export async function sincronizar() {
  const p = pendientes();
  if (!sesion() || !p.size || !navigator.onLine) return;
  const filas = [...p].map(k => ({ clave: k, valor: leerLocal(k) ?? (k === 'libreta' ? [] : {}), actualizado: new Date().toISOString() }));
  await api('/rest/v1/datos?on_conflict=user_id,clave', {
    method: 'POST',
    token: await token(),
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: filas,
  });
  guardarPendientes(new Set([...pendientes()].filter(k => !p.has(k))));
}

/** Trae lo último de la cuenta (otro teléfono pudo haber cambiado algo). */
export async function bajar() {
  if (!sesion() || !navigator.onLine || hayPendientes()) return false;
  const remotos = await api('/rest/v1/datos?select=clave,valor', { token: await token() });
  let hubo = false;
  for (const r of remotos || []) {
    const k = CLAVES[r.clave];
    const nuevo = JSON.stringify(r.valor);
    if (k && localStorage.getItem(k) !== nuevo) { localStorage.setItem(k, nuevo); hubo = true; }
  }
  return hubo;
}

/* ---------- Visitas ---------- */

/** Anota una visita por cada vez que se abre la app (no por cada pantalla). */
export function anotarVisita() {
  if (sessionStorage.getItem('pv_visita')) return;
  sessionStorage.setItem('pv_visita', '1');
  const enApp = document.referrer.startsWith('android-app://') || matchMedia('(display-mode: standalone)').matches;
  const datos = JSON.stringify({
    ruta: (location.hash.replace('#', '') || '/inicio').split('?')[0].slice(0, 100),
    origen: document.referrer && !document.referrer.startsWith(location.origin) ? document.referrer.slice(0, 200) : '',
    app: enApp,
    usuario: sesion() && sesion().usuario.id,
  });
  // sendBeacon no bloquea la app; si no existe, fetch normal
  if (!(navigator.sendBeacon && navigator.sendBeacon('/api/visita', new Blob([datos], { type: 'application/json' })))) {
    fetch('/api/visita', { method: 'POST', body: datos, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  }
}
