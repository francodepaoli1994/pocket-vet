# Pocket Vet

Guía veterinaria de bolsillo y base de datos de la mascota. PWA instalable en Android e iOS que funciona sin conexión.

Proyecto DVJ-014 · Santo Tomás. MVP en 4 semanas (26-10-2026 al 22-11-2026).

## Estructura

```
index.html             Shell de la app y barra de navegación
css/styles.css         Design system pastel
js/app.js              Router por hash y pantallas
data/guias.json        Índice de las 6 guías verificadas
sw.js                  Service worker (caché sin conexión)
manifest.webmanifest   Datos de instalación de la PWA
icons/                 Íconos de la app
netlify.toml           Configuración de Netlify
```

## Probar en local

Sirve la carpeta con cualquier servidor estático, por ejemplo:

```
npx serve .
```

El service worker solo funciona en `localhost` o con HTTPS.

## Deploy

App publicada: https://pocket-vet.netlify.app

Cada push a `main` se publica automáticamente en Netlify.

## Equipo

- Matías Ossorio · Game Design Lead
- Nicole González · Technical & MVP Lead
- Franco De Paoli · Technical & MVP Lead y Project Manager (actividades virtuales)
- Nicolás Vergara · Project Manager (actividades presenciales)
- Carol Somorrostro · Financial & Resource Lead

## Cuentas y visitas (Supabase)

- Proyecto Supabase `pocket-vet` (`byztwfxqjtatgaxvjybv`). URL y clave *publishable* en `js/config.js` (son públicas por diseño; la clave secret nunca va en el código).
- `supabase/esquema.sql`: tablas `datos` (perfil, libreta y contactos de cada cuenta, con RLS: cada uno ve solo lo suyo), `visitas` (solo se pueden anotar; se leen desde el panel o Torre de Control) y la función `borrar_mi_cuenta`.
- `js/cuenta.js`: ingreso, registro, recuperar contraseña y sincronización. Los datos siguen viviendo en el teléfono y se suben a la cuenta cuando hay conexión.
- `netlify/functions/visita.mjs` (`/api/visita`): anota cada apertura de la app con IP, país y ciudad (los entrega Netlify).
- Correos de activación y recuperación: SMTP de Brevo, configurado en Supabase → Authentication → Emails.
