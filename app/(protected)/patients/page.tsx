import { PatientDirectory } from "@/components/patients/patient-directory"
import { SecretaryPatients } from "@/components/scheduling/secretary-patients"
import { staffSession } from "@/lib/scheduling/session"
export default async function PatientsPage() {
 const auth = await staffSession()
 return auth.staff?.role === "secretary" ? <SecretaryPatients /> : <PatientDirectory />
}
