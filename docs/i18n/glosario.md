# Glosario español → inglés (ADR-042)

Fuente única de términos para traducir BataGris al inglés de EE. UU. (en-US). El español es el idioma fuente; un término nuevo se agrega acá antes de usarlo en `messages/en-US/*`. Si un texto del español no tiene par claro, se traduce el sentido, no la palabra.

## Marca y plataforma

| Español | Inglés | Nota |
|---|---|---|
| BataGris · Bata Gris · La Bata Gris | igual | No se traduce. Cada superficie conserva su forma (médico, cuidado, web). |
| plataforma | platform | En la landing nunca «app». |
| Cuidamos a quienes cuidan | We care for those who care | Eslogan: lo aprueba la CEO antes del lanzamiento. |
| versión de prueba (piloto) | pilot version | |
| Instalar BataGris | Install BataGris | |

## Lado médico

| Español | Inglés | Nota |
|---|---|---|
| consulta | consultation | «Consulta por voz» → voice consultation. |
| Finalizar consulta | Finish consultation | Texto exacto (C-01). |
| Finalizando consulta… | Finishing consultation… | Texto exacto (C-02). |
| Cambios pendientes / Guardando cambios / Cambios sin guardar | Pending changes / Saving changes / Unsaved changes | Textos exactos (C-02). |
| Borrador guardado | Draft saved | |
| paciente | patient | |
| ficha (del paciente) | patient record | «Ficha del paciente» → Patient record. |
| antecedentes | history | «Actualizar antecedentes» → Update history. |
| historia clínica | clinical history | |
| médico/a · profesional | doctor · clinician | «Validación profesional» → clinician sign-off. |
| secretaria/o | receptionist | Rol de agenda y admisión. |
| matrícula | license number | Corto: License no. |
| turno | appointment | «Llegada sin turno» → Walk-in. |
| agenda | schedule | |
| grabación · grabar | recording · record | |
| transcripción | transcription | |
| borrador | draft | |
| revisión · revisar | review | |
| confirmar (documento) | confirm | No «validate» en pantalla. |
| motivo de consulta | chief complaint | |
| resumen clínico | clinical summary | |
| hallazgos | findings | |
| diagnóstico presuntivo | presumptive diagnosis | Estados: Presuntivo → Presumptive; Confirmado → Confirmed; Descartado → Ruled out. |
| indicaciones (del médico) | instructions | Lo dictado por el médico, separado de lo sugerido. |
| derivación · interconsulta | referral | Especialidad de derivación → referral specialty. |
| opciones farmacológicas | medication options | Sin dosis (C-06). |
| posología | dosage | |
| datos faltantes | missing information | |
| No informado | Not recorded | Nunca equivale a normal (C-06). |
| signos vitales | vital signs | |
| cobertura · obra social · prepaga | coverage · health plan (obra social) · private health plan | Se aclara el término local entre paréntesis solo la primera vez. |
| DNI | DNI (national ID) | En etiquetas cortas: DNI. |
| Métricas | Metrics | |
| Inicio | Home | |

## Prioridad orientativa (C-05, texto exacto)

| N.º | Color | Español | Inglés |
|---|---|---|---|
| 1 | rojo · red | Inmediata | Immediate |
| 2 | naranja · orange | Muy urgente | Very urgent |
| 3 | amarillo · yellow | Urgente | Urgent |
| 4 | verde · green | Menos urgente | Less urgent |
| 5 | azul · blue | No urgente | Non-urgent |
| — | — | Información insuficiente | Insufficient information |

- «Prioridad orientativa» → **Suggested priority**.
- «No es Manchester formal» → **Not a formal Manchester triage**.
- No se usa «Standard» de Manchester: el responsable clínico confirma estas etiquetas antes del lanzamiento.

## Cuidado

| Español | Inglés | Nota |
|---|---|---|
| cuidado | care | |
| cuidador/a | caregiver | |
| persona cuidada · la persona | the person you care for | En títulos cortos se usa el nombre. |
| familia · familiar | family · family member | |
| red · integrantes | support network · members | |
| círculo | care circle | |
| Hoy · Diario · Gastos · Más | Today · Journal · Expenses · More | Barra inferior. |
| Tu día de hoy | Your day today | |
| indicación | care instruction | |
| medicación | medication | |
| hábitos | habits | |
| trámites | paperwork | |
| novedades | updates | |
| seguimiento | follow-up | |
| resumen (para la consulta) | summary (for the doctor) | |
| entrega profesional | shared by a clinician | Procedencia visible (C-10). |
| carga familiar | added by family | |
| sin registro | not logged | No significa «no realizada» (C-09). |
| Dos veces por día | Twice a day | Nunca «every 12 hours» (C-09). |
| bienestar | well-being | |
| check-in semanal | weekly check-in | |
| sobrecarga (escala de Zarit) | caregiver burden (Zarit scale) | Ítems oficiales en inglés pendientes de licencia. |
| avisos · recordatorio | notifications · reminder | «Avisos para vos» → Notifications for you. |
| Tenés N cosas para hoy | You have N things for today | |
| Cargar por voz | Add by voice | |
| Escuchar mi día | Listen to my day | |
| Sí, guardar | Yes, save | |
| ¿Lo guardo? | Should I save it? | |
| Mi perfil | My profile | |

## Acceso

| Español | Inglés |
|---|---|
| Ingresar | Sign in |
| Salir · Cerrar sesión | Sign out |
| Crear cuenta | Create account |
| Recuperar acceso · contraseña | Recover access · password |
| invitación | invitation |
| enlace | link |
| mail · correo | email |
| Continuar con Google | Continue with Google |

## Términos decididos en la integración (13/11/2026)

Propuestas de los tramos. Donde dos tramos eligieron distinto, rige esta tabla; la revisión nativa la aplica en todos los espacios de nombres.

| Español | Inglés | Nota |
|---|---|---|
| Por terminar (consulta) | In progress | Reemplaza «Unfinished». |
| ocasión (seguimiento) | scheduled time | Rótulo por defecto «Ocasión N» → «Time N». Reemplaza «occasion». |
| pauta | directions | |
| organización (del seguimiento) | plan | |
| declarado/a · declarar | reported · report | «Declarado hecho» → «Reported done». |
| Se realizó / No se realizó | Done / Not done | Botones de tareas y ocasiones. «sin registro» sigue siendo «not logged» (C-09). |
| ¿Se realizó? (turno) · Se realizó · No se realizó | Did it take place? · Took place · Didn't take place | Excepción para turnos: un turno «done» no suena natural. «Turno marcado como realizado» → «Saved: … took place». |
| Fuente publicada · Profesional publicador | Source · Shared by | El valor guardado ya dice «Shared by a clinician in BataGris»: el rótulo no lo repite. |
| Fuente declarada · Profesional declarado | Reported source · Reported clinician | |
| carga (entrada) · Cargado por | entry · Added by | |
| respaldo (adjunto) | attachment | |
| Del médico · Lo último del médico | From the doctor · Latest from the doctor | |
| entrega profesional · publicar | shared by a clinician · share | |
| consulta (del lado del cuidado) | doctor's visit | «Resumen para la consulta» → «Summary for the doctor's visit». Del lado médico sigue «consultation». |
| revisión (versión confirmada) | revision | No «review». |
| pregunta pendiente | open question | |
| corte (de datos) | cutoff | |
| retirar (una publicación) | withdraw | |
| Para vos | For you | |
| Yo (chip) · Vos | Me · You | |
| Red | Support network | |
| Trámites y estudios | Paperwork and tests | |
| Turnos y médicos | Appointments and doctors | |
| Hábitos y avisos | Habits and notifications | |
| Dejar de acompañar | Leave {name}'s care circle | |
| Por vencer | Due soon | |
| Ir al trabajo | Switch to work | |
| Código de invitación | Invitation code | |
| Solicitar demo | Request a demo | |
| vínculo (cuidado) | membership | |
| bloque (Métricas) | section | |
| Todo el historial | All time | |
| seguimiento indicado · previsto | recommended follow-up · planned follow-up | |
| consulta (formulario web) | inquiry | «Consultas de la web» → «Website inquiries». |
| centro · consultorio (agenda) | center · room | |
| reconsulta | return visit | |
| recuperar contraseña · ¿Olvidaste tu contraseña? | reset password · Forgot your password? | Reemplaza «Recover password». |
| guardia | ER | |
| Agregar a inicio | Add to Home Screen | |
| historia clínica (landing) | medical record | En la app sigue «clinical history». |
| control (agenda) · Controles pendientes | follow-up · Pending follow-ups | |
| secretaría (equipo) | reception | El rol sigue «Receptionist». |
| sobreturno | overbook | |
| En atención · Atendido · Ausente · Se retiró sin atención · Por llegar | Being seen · Seen · No-show · Left without being seen · Expected | Estados del turno. |
| Horarios y ausencias · Cambios puntuales | Hours and time off · One-time changes | |
| corregir · Corrección (consulta confirmada) | amend · Amendment | |
| pautas de alarma · Alarmas y seguimiento | warning signs · Warning signs and follow-up | |
| Relato clínico | Clinical narrative | |
| Escribir la consulta | Type instead | |
| Propuesta de IA · Fundamento | AI suggestion · Rationale | |
| Tratamiento indicado por el médico | Treatment ordered by the doctor | |
| Antecedentes utilizados · consultados | History used · History reviewed | |
| Paciente sin nombre informado | Unnamed patient | |
| persona responsable · Responsable | responsible person | |
| Localidad | City | |
| Estudios (que trae) | Test results | |
| Vista rápida | Quick view | |
| Documento (identidad) | ID | |
| ilegible | illegible | |
