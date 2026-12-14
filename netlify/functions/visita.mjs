// Anota una visita a Pocket Vet en Supabase con la IP y la ubicación aproximada
// que entrega Netlify (país, región y ciudad). La app la llama una vez por apertura.
import { SUPABASE_URL, SUPABASE_KEY } from '../../js/config.js';

const corto = (v, n) => (v == null ? null : String(v).slice(0, n));

export default async (req, context) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let datos = {};
  try { datos = await req.json(); } catch { /* cuerpo vacío o roto: se anota igual */ }

  const geo = context.geo || {};
  const fila = {
    ip: corto(context.ip, 64),
    pais: corto(geo.country && geo.country.code, 8),
    region: corto(geo.subdivision && geo.subdivision.name, 80),
    ciudad: corto(geo.city, 80),
    ruta: corto(datos.ruta || '/inicio', 120),
    origen: corto(datos.origen, 200),
    dispositivo: corto(req.headers.get('user-agent'), 300),
    app: datos.app === true,
    usuario: /^[0-9a-f-]{36}$/i.test(datos.usuario || '') ? datos.usuario : null,
  };

  try {
    await fetch(`${SUPABASE_URL}/rest/v1/visitas`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        Prefer: 'return=minimal',
      },
      body: JSON.stringify(fila),
    });
  } catch { /* si Supabase no responde, la visita se pierde pero la app sigue */ }
  return new Response(null, { status: 204 });
};

export const config = { path: '/api/visita' };
