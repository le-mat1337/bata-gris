# Seguridad y privacidad

## Datos sensibles procesados

- **Datos de salud** (categoría especialmente protegida — Ley 25.326, Argentina): síntomas, antecedentes, alergias, medicación, diagnósticos sugeridos, transcripción completa de la consulta.
- **PII del paciente**: nombre, DNI, edad, sexo, cobertura (el MVP minimiza: sin domicilio/teléfono/email — ver [DATA_MODEL.md](./DATA_MODEL.md)).
- **PII del médico**: nombre, matrícula, email.
- **Audio de la consulta** (voz = dato biométrico potencial): tránsito solamente, no se persiste.

## Riesgos principales

| Riesgo | Estado en el prototipo actual | Objetivo |
|---|---|---|
| Acceso sin autenticación a datos clínicos | 🔴 Real: Firestore client-side sin auth ni reglas | Supabase Auth + RLS en todas las tablas |
| PHI en logs | 🔴 Existían logs de transcripción/datos estructurados en consola (corregidos los triviales; auditar resto) | Política: cero PHI en logs |
| API keys expuestas | 🟡 Se logueaba prefijo de `OPENAI_API_KEY` (corregido) | Secretos solo server-side, nunca logueados |
| Datos entre médicos | 🔴 Sin ownership: todo es de todos | RLS: `doctor_id = auth.uid()` |
| Audio almacenado sin política | 🟡 Hoy no se almacena (correcto, mantener) | Política explícita (abajo) |

## Autenticación y autorización

- **Auth**: Supabase Auth (email/password en MVP). Sin auth no se accede a ninguna ruta de datos.
- **RLS**: activada en todas las tablas; políticas en [DATA_MODEL.md](./DATA_MODEL.md). El aislamiento por médico lo garantiza la base, no el código de aplicación.
- **Acceso por médico/organización**: en MVP el ownership es por médico individual; `organization_id` queda preparado para el futuro.
- Los route handlers derivan la identidad **del token de sesión**, jamás de un `doctorId` enviado por el cliente.

## Secretos y variables de entorno

```env
NEXT_PUBLIC_SUPABASE_URL=        # pública, ok en cliente
NEXT_PUBLIC_SUPABASE_ANON_KEY=   # pública, protegida por RLS
SUPABASE_SERVICE_ROLE_KEY=       # ⚠️ SOLO server-side. Bypasea RLS. Nunca NEXT_PUBLIC_. 
OPENAI_API_KEY=                  # solo server-side (route handlers)
```

Reglas:

- **No exponer API keys**: nada sensible con prefijo `NEXT_PUBLIC_`.
- **No usar service role en cliente** ni en código importable desde cliente. Su uso server-side requiere justificación explícita; el camino por defecto es cliente con sesión + RLS.
- `.env*` está en `.gitignore`; existe `.env.example` sin valores. Nunca commitear claves reales.
- Rotar cualquier clave que haya tocado un log o un commit.

## Logs

- **No loggear PHI**: ni transcripciones, ni datos clínicos, ni nombres/DNI, ni prompts con contenido del paciente. Ni en server, ni en `console.log` del browser.
- Loggear: IDs opacos, estados, duraciones, códigos de error, versión de prompt/modelo.
- Mensajes de error al cliente: genéricos, sin contenido clínico ni stack traces.

## Almacenamiento de audio — política recomendada

> **Por defecto, no almacenar audio.** El audio viaja browser → route handler → OpenAI y se descarta. Se guarda la transcripción y los metadatos (duración, timestamp, modelo).
>
> Si en el futuro se decide almacenar audio (p.ej. para auditoría o mejora de calidad), debe ser una **decisión explícita y documentada** (ADR), con: consentimiento informado específico, cifrado at-rest, política de retención y borrado, y acceso restringido.

## Consentimiento

- **Consentimiento antes de grabar**: el médico debe informar al paciente y obtener consentimiento antes de iniciar la grabación. El MVP incluye un recordatorio/checkbox en la UI de grabación; la responsabilidad formal es del médico.

## Separación de entornos

- **Demo**: datos 100% ficticios, proyecto Supabase propio. Es el único entorno válido hasta el piloto.
- **Piloto**: proyecto Supabase separado, médicos reales con casos ficticios primero; revisión de esta política antes de cualquier dato real.
- **Producción**: fuera de alcance del MVP; requiere revisión legal/regulatoria (Ley 25.326, eventual registro como software médico).

Nunca compartir base, claves ni datos entre entornos.

## Terceros (OpenAI)

- A OpenAI se envía: audio (tránsito) y texto clínico. **Minimizar PII**: no enviar nombre/DNI/contacto del paciente en prompts.
- Usar API (no consumer ChatGPT); revisar términos de retención de datos de la API y documentar la configuración elegida antes del piloto.
