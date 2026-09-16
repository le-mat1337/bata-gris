# Estado de implementación UX

Actualizado: 2026-09-16. Base de auditoría: `934a1335bc32c673b55927fb3e134dc1af6de6c4`.
Rama de especificación: `docs/ux-redesign-spec`.

## Situación actual

Paquete documental preparado. **No se implementaron cambios de aplicación.**
No se ejecutaron build, pruebas de aplicación, navegación ni pruebas con médicos en esta entrega.
Se verifican estructura documental, enlaces relativos, referencias saneadas y diff solo documental.

**Próxima etapa: UX-01.** Usar [CODEX_PROMPT.md](CODEX_PROMPT.md).

| Etapa | Estado | Evidencia / commit de implementación |
|---|---|---|
| UX-01 | Pendiente | — |
| UX-02 | Pendiente | — |
| UX-03 | Pendiente | — |
| UX-04A | Pendiente | — |
| UX-04B | Pendiente de diseño y retención | — |
| UX-05 | Pendiente | — |
| UX-06 | Pendiente | — |

Estados permitidos: Pendiente, En curso, Bloqueada, Implementada pendiente de verificación,
Verificada, Diferida. Verificada requiere evidencia de los criterios de aceptación aplicables.

## Decisiones registradas

| ID | Decisión | Estado |
|---|---|---|
| D-01 | Especificación versionada, ejecución por etapas, primer alcance UX-01 | Acordada en conversación |
| D-02 | index-2 como dirección visual principal, sin copiar sus contratos | Propuesta de diseño para primer incremento |
| D-03 | Contratos clínicos actuales, audio/transcripción efímeros y original IA inmutable | Restricción vigente del repo |
| D-04 | Pacientes como funcionalidad nueva; no simular que ya existe | Alcance del plan |
| D-05 | Revisión parcial persistida separada del resultado validado | Propuesta técnica UX-04B |

## Decisiones pendientes acotadas

| Tema | Etapa afectada | Conducta mientras se resuelve |
|---|---|---|
| Retención/borrado del borrador de revisión | UX-04B | No activar persistencia nueva; mantener protección de salida |
| Consentimiento en modalidad escrita | UX-03 | Conservar guards existentes; proponer separación sin bypass |
| Duplicados/documentos y concurrencia al crear paciente | UX-05 | Inspeccionar datos/esquema con mínimos autorizados; no fusionar ni imponer constraints a ciegas |
| Recuperación de legacy incompatible | UX-02/04A | Mensaje fiel a capacidad real; no regenerar original inmutable |

## Observaciones del paquete de referencias

Se detectaron valores de credenciales incrustados en `index-2.html`; se reemplazaron antes
de versionar. Se agregó CSP restrictiva a los tres archivos para bloquear scripts/conexiones.
No se ejecutaron ni se probaron credenciales. Si estaban activas, corresponde revocarlas/rotarlas
fuera de este cambio; sanear una copia no invalida los valores originales.

## Registro por sesión (completar al ejecutar)

- Fecha y etapa:
- Base y commit/PR de implementación:
- Cambios entregados:
- Criterios comprobados y evidencia:
- Comandos ejecutados y resultado:
- Navegadores/viewports realmente probados:
- Pruebas no ejecutadas y razón:
- Cambios de schema/ADR, si existen:
- Riesgos/regresiones o decisiones pendientes:
- Próxima acción concreta:
