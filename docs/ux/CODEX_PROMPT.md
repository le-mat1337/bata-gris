# Prompt de ejecución para Codex

Copiar el siguiente bloque en una sesión con acceso al repo y esta rama. Por defecto ejecuta
UX-01; en sesiones posteriores, reemplazar el identificador por la etapa pendiente cuyos
requisitos previos estén cumplidos. No necesita pegar toda la conversación.

```text
Trabajá en el repo interomed/BataGris para implementar la etapa UX-01 del rediseño.

Leé:
- Las instrucciones aplicables del repo (AGENTS.md si existe y CLAUDE.md).
- README.md y docs/ux/README.md.
- docs/ux/PRODUCT_UX_SPEC.md.
- docs/ux/IMPLEMENTATION_PLAN.md.
- docs/ux/IMPLEMENTATION_STATUS.md.
- docs/ux/references/README.md y los HTML como referencias visuales.
- docs/DECISIONS.md, docs/AI_GUARDRAILS.md, docs/CLINICAL_SAFETY.md y
  docs/SECURITY_AND_PRIVACY.md, además de contratos/endpoints relevantes.

Objetivo: una experiencia para médicos comprensible sin tutorial, desktop y mobile,
con una acción principal clara y contexto continuo del paciente. El primer incremento
es base visual, navegación, inicio operativo y estructura representativa de consulta.

Antes de editar, verificá rama y HEAD, instrucciones y estado real del código. La auditoría
se hizo sobre 934a1335bc32c673b55927fb3e134dc1af6de6c4; no asumas que sigue idéntico.
No pises cambios ajenos. Trabajá en rama de implementación basada en la especificación,
reutilizando una rama de trabajo existente si corresponde. No trabajes directamente en main.

Usá el plan para acotar UX-01. Esbozá brevemente archivos a tocar y criterios a comprobar,
y luego implementá: no te detengas en recomendaciones ni me pidas confirmar decisiones
rutinarias. Si una decisión clínica o de retención falta, documentá una propuesta concreta,
aislá esa parte y continuá lo independiente sin inventar políticas.

Reglas:
1. Las referencias HTML son inspiración saneada y no ejecutable: no quites su CSP, no uses
   credenciales, no conectes Firebase/Anthropic ni importes sus scripts a la aplicación.
2. Conservá stack y componentes existentes. No hagas upgrades ni cambios de proveedor
   como parte del diseño. Implementá con datos y rutas reales, sin botones decorativos.
3. UX-01 no implementa toda la hoja de ruta: no nuevas tablas, autosave, CRUD de pacientes
   ni cambios a prompts, modelos, contratos clínicos o endpoints de audio.
4. Conservá estados, nueve decisiones, motivos de rechazo, consentimiento, RLS y auth.
   No auto-generación ni Aceptar todo. No persistir audio/transcripción. ai_output inmutable.
5. No mostrar destinos pendientes ni afirmar recuperación/guardado inexistentes. Distinguí
   revisión local, persistencia confirmada y resultado validado. No inventes métricas.
6. Mantener acceso por invitación y rutas de cuenta/admin, sin añadir login Google del HTML.
7. Revisá las contradicciones históricas con ADRs posteriores y código: no restaures
   persistencia de transcripciones por un comentario viejo. Documentá conflictos reales.
8. Nada de datos clínicos reales, secretos, PHI/PII en logs o fixtures. No bases compartidas,
   despliegue ni cambios de infraestructura. Usá entorno local de prueba ya autorizado.

Validación:
- Ejecutá lint y build según package.json, resolviendo fallos causados por tus cambios.
- Recorré lo modificado con datos ficticios. Verificá desktop/mobile, teclado, estados vacíos
  y errores. Capturá Inicio y Nueva consulta a 390 y 1440 px; comprobá reflow a 320 px.
- Verificá jerarquía, campos y acciones sin recortes; foco, contraste, zoom, safe areas y
  barras que no tapen contenido. No declares pruebas móviles reales por emular ancho.
- Pruebas adicionales solo para riesgos concretos del cambio. No agregues tests triviales
  que repiten implementación ni cambies reglas para hacerlos pasar.
- Si falta Supabase, navegador o credenciales, completá lo posible y reportá qué no pudiste
  verificar. Nunca marques una prueba como exitosa por inferencia.

Entrega:
- Completá solo UX-01 y sus criterios, con un diff revisable.
- Actualizá docs/ux/IMPLEMENTATION_STATUS.md y README/docs afectados con evidencia real.
- Creá un commit acotado en español si el entorno lo permite. No mergees ni despliegues.
- Respondé con cambios, validaciones ejecutadas, limitaciones y siguiente etapa.
```

## Continuación

Para otra sesión conservar el bloque y cambiar UX-01 por la etapa elegida en todas sus referencias,
reemplazando alcance/exclusiones/capturas por los de esa etapa en IMPLEMENTATION_PLAN.md.
Las restricciones clínicas, privacidad y referencias siguen aplicando. Si se ejecuta UX-04B,
resolver primero el ADR de retención; no tomar este prompt como aprobación de una política nueva.
