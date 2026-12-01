# BataGris

> **Copia pública.** Este repositorio es una copia del código de [BataGris](https://labatagris.com), publicada con permiso de la empresa. Se quitaron del historial las evidencias de QA (capturas y registros), las notas internas y los datos de cuentas, así que algunos enlaces de `docs/` apuntan a archivos que no están acá. Todos los derechos reservados: no se otorga licencia de uso.
>
> **Public copy.** This repository is a copy of the [BataGris](https://labatagris.com) codebase, published with the company's permission. QA evidence (screenshots and logs), internal notes and account details were removed from the history, so some links in `docs/` point to files that are not here. All rights reserved: no license is granted.

Asistente de consulta médica por voz. El médico selecciona o crea un paciente, graba la consulta, revisa un documento completo y confirma **Finalizar consulta**. La consulta queda en el historial y puede descargarse como PDF.

El flujo vigente es `voice.v1`. Reemplaza los recorridos anteriores sin retrocompatibilidad. Las cuentas, permisos, configuración y ficha administrativa se conservan. No hay confirmación intermedia de resumen ni revisión por secciones.

- Grabación hasta 60 minutos, con fragmentos recuperables una vez subidos.
- Resumen, hipótesis diagnósticas, recomendaciones, alarmas y seguimiento editables.
- Prioridad orientativa de cinco colores: rojo, naranja, amarillo, verde y azul. Aproximación inspirada en Manchester; no implementa su protocolo formal. Puede quedar sin clasificar.
- Ficha visible y antecedentes confirmados seleccionables desde el inicio, con fecha y versión.
- Guardado manual si falla la IA; correcciones mediante nuevas versiones confirmadas.
- Audio y transcripción privados hasta confirmar o vencer las 24 horas desde el inicio. El borrador clínico se conserva.

MVP en piloto con profesionales y familias invitadas, que cargan datos reales ([ADR-034](docs/DECISIONS.md)). Las pruebas técnicas usan casos ficticios y no constituyen validación clínica.

## Desarrollo

Next.js 16, React 19, TypeScript, Supabase Auth/Postgres/Storage/Edge Functions y OpenAI. Instalar dependencias con `npm ci`. Copiar `.env.example` a `.env.local` y configurar Supabase local (API 55321, DB 55322).

```bash
supabase start
npm run dev
# En otra terminal, con las claves locales en /tmp/batagris-supabase-status.json:
npm run voice:worker
```

El worker privado ejecuta transcripción y generación fuera de la petición web; la cola y los reintentos viven en Postgres. Sin worker puede utilizarse el registro manual. La instalación y configuración por entorno se explican en [el contrato de consulta por voz](docs/ux/VOICE_CONSULTATION.md).

**Migraciones:** `202609290001` exige pacientes y consultas vacíos. El reset de datos ficticios es una operación explícita y exclusivamente local; no debe ejecutarse sobre un entorno compartido. Las migraciones históricas se conservan como base del esquema, no como capacidades activas.

## Verificación

```bash
npm run lint
npm run build
npm run test:voice
node scripts/generate-voice-contracts.mjs --check
psql postgresql://postgres:postgres@127.0.0.1:55322/postgres -X -v ON_ERROR_STOP=1 -f supabase/tests/voice_consultation.sql
```

[UI y antecedentes seleccionables](docs/ux/evidence/voice-context/README.md) · [Contrato y operación](docs/ux/VOICE_CONSULTATION.md) · [Evidencia y límites](docs/ux/evidence/voice/README.md) · [Guardrails](docs/AI_GUARDRAILS.md) · [Seguridad](docs/SECURITY_AND_PRIVACY.md).

Los documentos y scripts de etapas UX anteriores son históricos. No describen el circuito vigente ni son pruebas de aceptación de `voice.v1`.

## Integración de pacientes y cuidadores

El [plan incremental de cuidado](docs/cuidador/README.md) incorpora continuidad entre consultas y colaboración familiar dentro de este proyecto. CU-01 está implementado y publicado: invitaciones administrativas a fichas existentes, cuentas nuevas o existentes, revocación y recuperación de contraseña. [CU-02](docs/cuidador/CU-02_INDICACIONES.md) también está **implementado y publicado**: medicación e indicaciones manuales revisadas, historial, mantenimiento y adjuntos privados. Sus dos migraciones están aplicadas y verificadas en Supabase Cloud; el push a `main` publicó la aplicación en Vercel. El [estado de la entrega](docs/cuidador/ESTADO.md) registra pruebas integrales locales, comprobación pública, comparación con el HTML y recorrido. [CU-03](docs/cuidador/CU-03_SEGUIMIENTO.md) está **implementado y publicado**, con aceptación local, sus dos migraciones verificadas en Cloud y comprobación pública de Vercel: organización revisada, ocasiones diferenciadas, resultados compartidos corregibles y conservación del pasado. [Evidencia y recorrido local](docs/cuidador/evidence/cu-03/README.md). [Publicación CU-03](docs/cuidador/evidence/cu-03/PUBLICACION.md). [CU-04](docs/cuidador/CU-04_NOVEDADES_RESUMEN.md) está **implementado y publicado**: novedades compartidas con historia, resúmenes deterministas por fechas, versiones revisadas, publicación para un médico habilitado y exportación coherente. [Evidencia y recorrido](docs/cuidador/evidence/cu-04/README.md). Sus tres migraciones están aplicadas y verificadas en Cloud; el commit `bbecb06` está publicado en Vercel y pasó la comprobación pública. [Publicación CU-04](docs/cuidador/evidence/cu-04/PUBLICACION.md). [CU-05](docs/cuidador/CU-05_FOTO_VOZ_COMPRENSION.md) tiene su implementación publicada: foto/dictado revisados, guía por campos, escucha por secciones y procedencia. Migraciones Cloud verificadas y Vercel READY; el proveedor remoto sigue deshabilitado por los pendientes de aceptación de foto y voz/dispositivos físicos. [Publicación CU-05](docs/cuidador/evidence/cu-05/PUBLICACION.md). [Prueba externa](docs/cuidador/evidence/cu-05/PRUEBA_EXTERNA.md). [Evidencia y límites](docs/cuidador/evidence/cu-05/README.md). [CU-06](docs/cuidador/CU-06_RECORDATORIOS.md) agrega Web Push, preferencias personales, dispositivos, programación/dispatch y apertura autenticada. Implementación publicada y seis migraciones Cloud verificadas. Despacho deshabilitado; entrega externa y dispositivos físicos pendientes. [Publicación CU-06](docs/cuidador/evidence/cu-06/PUBLICACION.md). [Evidencia](docs/cuidador/evidence/cu-06/README.md) y [operación](docs/cuidador/evidence/cu-06/OPERACION.md). [CU-07](docs/cuidador/CU-07_ENTREGA_MEDICA.md) está **implementado y publicado**: entrega profesional explícita, original protegido y resúmenes v2 con lectores v1 conservados; [publicación](docs/cuidador/evidence/cu-07/PUBLICACION.md). [CU-08](docs/cuidador/CU-08_RESPONSABILIDADES_RELEVOS.md) está **implementado y publicado**: cinco migraciones Cloud verificadas y 66 controles públicos aprobados; integrantes autorizados, responsabilidades aceptadas por organización y relevos trazables, con un único resultado compartido por ocasión. [Evidencia y recorrido](docs/cuidador/evidence/cu-08/README.md), [publicación](docs/cuidador/evidence/cu-08/PUBLICACION.md). [CU-09](docs/cuidador/CU-09_BIENESTAR_PRIVADO.md) está **implementado y publicado**: espacio personal por cuenta, check-ins y notas privadas persistentes, correcciones y eliminación explícitas; [evidencia y recorrido](docs/cuidador/evidence/cu-09/README.md). Cuatro migraciones Cloud verificadas y Vercel READY; [publicación y prueba en producción](docs/cuidador/evidence/cu-09/PUBLICACION.md). El [traspaso CU-09](docs/cuidador/CU-09_CONTINUIDAD.md) conserva su corte histórico. El programa CU-00–09 queda implementado y publicado; la aceptación externa de CU-05/CU-06 sigue pendiente. El [traspaso CU-05](docs/cuidador/CU-05_CONTINUIDAD.md) queda como antecedente. Se mantienen la aplicación y Supabase actuales, sin utilizar el despliegue separado del prototipo.
