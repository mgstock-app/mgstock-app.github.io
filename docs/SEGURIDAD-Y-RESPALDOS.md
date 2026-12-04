# Seguridad y respaldos de GESTLOK

Revisión completa: 30/11/2026. El mapa para la dueña («¿dónde tenés todo?», claves, pasos y qué hacer si…) está en su doc **«GESTLOK · Mapa de sistemas y seguridad»** (Claude Docs).

## Respaldo diario (la base NO tiene copias de Supabase: plan gratis)
- Repo privado `kmu15lopez-boop/mgstock-respaldo` → workflow «Respaldo diario GESTLOK» (03:23 hora AR) → *Releases*.
- Base completa con `pg_dump` 17 + estructura, cifrada AES-256 (gpg), + `git bundle` de este repo. 30 días + primer respaldo de cada mes por 12 meses.
- Usuario `gestlok_respaldo` de solo lectura (`supabase/operaciones/gestlok-respaldo-solo-lectura.sql`), conectado por el pooler de sesión.
- Secretos en ese repo: `RESPALDO_DB_CLAVE`, `RESPALDO_CLAVE` (la dueña guarda la frase fuera de GitHub).
- Si falla abre un Issue `respaldo-fallido`; el día 1 abre la «Revisión mensual de seguridad».
- Restaurar: `respaldo/RESTAURAR.md` de ese repo (probado: completa y por tabla).
- Antes de una migración grande: correr el workflow a mano.

## Estado de la revisión (30/11/2026)
- Supabase: 0 avisos ERROR; anon sin permisos directos sobre tablas; RLS en todo lo expuesto; tenant fence en `docs`; claves WAI de 256 bits con hash; Storage con 3 depósitos privados y `gestlok-chat-cartas` público sin listado.
- Edge Functions `mi-gusto-whatsapp` y `mi-gusto-android-alert` (retiradas en #443 pero seguían desplegadas y abiertas) → reemplazadas por un stub 410 con `verify_jwt`.
- Código e historial (1.033 commits): sin secretos; solo claves anon públicas. `npm audit --omit=dev`: 0 vulnerabilidades (web y conector WAI).
- Pendiente de la dueña (configuración que no se puede cambiar desde Claude): 2FA en sus cuentas, ruleset que proteja `main` (borrado y force push), secret scanning + push protection + Dependabot alerts, Enforce HTTPS, largo mínimo de contraseñas en Auth.
- «Leaked password protection» de Supabase solo existe en el plan Pro.

## Reglas
- Nunca poner contraseñas, tokens ni claves de servicio en el repo (es público). Las claves anon sí pueden ir.
- Una función que deja de usarse se retira también en Supabase, no solo en el repo.
- Antes de cambiar la base: respaldo a mano.
