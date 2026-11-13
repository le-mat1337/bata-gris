// Índice de mensajes en-US (ADR-042). Un archivo por espacio de nombres: cada tramo toca solo los suyos.
import common from "./common.json"
import web from "./web.json"
import auth from "./auth.json"
import staffShell from "./staffShell.json"
import schedule from "./schedule.json"
import patients from "./patients.json"
import consultations from "./consultations.json"
import voice from "./voice.json"
import metrics from "./metrics.json"
import profile from "./profile.json"
import admin from "./admin.json"
import mail from "./mail.json"
import pdf from "./pdf.json"
import careShell from "./careShell.json"
import careAccess from "./careAccess.json"
import careOnboarding from "./careOnboarding.json"
import careToday from "./careToday.json"
import careInstructions from "./careInstructions.json"
import careFollowUp from "./careFollowUp.json"
import careSummaries from "./careSummaries.json"
import careDeliveries from "./careDeliveries.json"
import careAssist from "./careAssist.json"
import careReminders from "./careReminders.json"
import careWellbeing from "./careWellbeing.json"
import careExpenses from "./careExpenses.json"
import careAppointments from "./careAppointments.json"
import careNetwork from "./careNetwork.json"

import type es from "../es-AR"

// `satisfies` exige en inglés cada clave del español: una clave faltante rompe el build.
const messages = {
  common,
  web,
  auth,
  staffShell,
  schedule,
  patients,
  consultations,
  voice,
  metrics,
  profile,
  admin,
  mail,
  pdf,
  careShell,
  careAccess,
  careOnboarding,
  careToday,
  careInstructions,
  careFollowUp,
  careSummaries,
  careDeliveries,
  careAssist,
  careReminders,
  careWellbeing,
  careExpenses,
  careAppointments,
  careNetwork,
} satisfies typeof es
export default messages
