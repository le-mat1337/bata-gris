import type { Metadata } from "next"
import Link from "next/link"
import { BrandMark } from "@/components/layout/brand-mark"

export const metadata: Metadata = { title: "Política de privacidad" }

const CONTACT = "info@labatagris.com"

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}

/**
 * Política de privacidad pública (ADR-034). Describe solo lo que la app hace hoy; si cambia el
 * tratamiento de datos (proveedores, retención, IA), hay que actualizar este texto y la fecha.
 */
export default function PrivacyPage() {
  return (
    <main id="contenido" className="mx-auto max-w-2xl px-4 py-10 sm:py-14">
      <Link href="/" className="inline-block">
        <BrandMark className="mb-8" />
      </Link>
      <article className="space-y-8 text-body text-ink [&_li]:leading-relaxed [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
        <header className="space-y-2">
          <h1 className="text-title-sm sm:text-title">Política de privacidad</h1>
          <p className="text-body-sm text-ink-muted">Última actualización: 7 de noviembre de 2026</p>
        </header>

        <p>
          BataGris es una plataforma de apoyo a la consulta médica y al cuidado de personas. Hoy está en una etapa piloto y
          solo se ingresa por invitación. Esta política explica qué datos tratamos, para qué, con quién los compartimos y
          cómo podés ejercer tus derechos. Aplica a <span className="whitespace-nowrap">labatagris.com</span>, al lado
          profesional y al portal de cuidado.
        </p>

        <Section title="1. Quién es responsable">
          <p>
            BataGris administra la plataforma. Para consultas sobre privacidad o para ejercer tus derechos, escribinos a{" "}
            <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-ink underline underline-offset-4">
              {CONTACT}
            </a>
            .
          </p>
          <p>
            Los profesionales de la salud que registran a sus pacientes en BataGris son responsables de la información
            clínica que cargan y de informar a sus pacientes y obtener su consentimiento antes de grabar o registrar la
            consulta. BataGris trata esa información para prestarles el servicio.
          </p>
        </Section>

        <Section title="2. Qué datos tratamos">
          <ul>
            <li>
              <strong>Cuentas:</strong> nombre y mail; en el caso de profesionales, también matrícula, centro y rol. La
              contraseña se guarda transformada (hash) y nadie puede leerla. Si entrás con Google, Google nos informa tu
              nombre, tu mail y un identificador de tu cuenta; no recibimos tu contraseña de Google ni acceso a otros datos
              de esa cuenta.
            </li>
            <li>
              <strong>Pacientes (lado profesional):</strong> la ficha administrativa que carga el profesional (por ejemplo,
              nombre, documento, fecha de nacimiento, contacto y cobertura), el audio y la transcripción de la consulta, el
              resumen y el análisis clínico, las versiones confirmadas por el profesional, la agenda y el seguimiento.
            </li>
            <li>
              <strong>Portal de cuidado:</strong> lo que cargan las personas del círculo sobre quien cuidan (indicaciones,
              medicación, notas, fotos o PDF de respaldo, recordatorios y gastos), y los datos personales de quien cuida,
              como su perfil, sus notas de bienestar y la escala de sobrecarga.
            </li>
            <li>
              <strong>Datos técnicos:</strong> registros de actividad sin contenido clínico (por ejemplo, ingresos y
              acciones de administración), métricas de uso que no incluyen contenido clínico y, si activás los avisos del
              portal de cuidado, la suscripción de tu navegador.
            </li>
          </ul>
          <p>
            Los datos de salud son datos sensibles según la Ley 25.326 de Protección de Datos Personales y los tratamos con
            protección reforzada.
          </p>
        </Section>

        <Section title="3. Para qué los usamos">
          <ul>
            <li>Prestar el servicio: identificarte, darte acceso y guardar y mostrar la información a quien tiene permiso.</li>
            <li>
              Transcribir, resumir y analizar la consulta con inteligencia artificial. Lo que propone la IA es orientativo:
              el profesional lo revisa, lo corrige y decide. La IA no toma decisiones por sí sola.
            </li>
            <li>
              En el portal de cuidado, si lo pedís, entender lo que dictás (indicaciones, gastos y turnos) para proponerte los
              datos. Ves lo que entendió y no se carga nada en la ficha hasta que lo confirmás. El audio se descarta después de
              transcribirlo, y lo transcripto se borra a los 30 minutos.
            </li>
            <li>Enviar los mails de invitación y de recuperación de contraseña y, si los activás, los avisos de recordatorios.</li>
            <li>Proteger la plataforma, auditar accesos y mejorar el servicio con métricas que no incluyen contenido clínico.</li>
          </ul>
          <p>
            No vendemos datos ni los usamos para publicidad. Usamos solo cookies técnicas: las que mantienen tu sesión y, en
            el portal de cuidado, la que identifica el navegador donde activaste los avisos. No usamos cookies de
            publicidad ni de analítica de terceros.
          </p>
        </Section>

        <Section title="4. Con quién se comparten">
          <p>Dentro de BataGris, cada persona ve solo lo que le corresponde:</p>
          <ul>
            <li>La ficha y las consultas de un paciente, el personal autorizado de su mismo centro.</li>
            <li>
              Lo que se carga en un círculo de cuidado, sus integrantes. Si el círculo está vinculado a un centro, el equipo
              de salud ve lo que el círculo comparte con él.
            </li>
            <li>Las notas de bienestar y la escala de sobrecarga, solo la propia cuenta.</li>
          </ul>
          <p>Estos proveedores procesan datos para que el servicio funcione:</p>
          <ul>
            <li>
              <strong>Supabase:</strong> base de datos, archivos y autenticación, en servidores de Fráncfort, Alemania.
            </li>
            <li>
              <strong>Vercel:</strong> aloja la aplicación web.
            </li>
            <li>
              <strong>OpenAI:</strong> procesa el audio y el texto de la consulta para transcribirla, resumirla y
              analizarla. También procesa lo que elijas enviar a la asistencia del portal de cuidado, cuando está
              disponible. No le enviamos el nombre, el documento ni los datos de contacto de la ficha, pero el audio o las
              notas pueden contenerlos si se dicen o se escriben.
            </li>
            <li>
              <strong>Resend:</strong> envía los mails, con el nombre y la dirección de quien los recibe y el enlace. Los
              mails no llevan datos de salud.
            </li>
            <li>
              <strong>Google:</strong> solo si elegís «Continuar con Google», para confirmar tu identidad.
            </li>
            <li>
              <strong>Servicios de avisos de los navegadores</strong> (Google, Apple y Mozilla): transportan avisos sin
              nombres ni datos de salud: un recordatorio genérico, cuántas cosas tenés para hoy o la invitación al check-in
              semanal.
            </li>
          </ul>
          <p>
            Algunos de estos proveedores procesan datos fuera de la Argentina, en la Unión Europea y en Estados Unidos.
            También podemos tener que entregar información si una autoridad competente lo exige conforme a la ley.
          </p>
        </Section>

        <Section title="5. Cuánto tiempo los conservamos">
          <ul>
            <li>
              El audio y la transcripción de una consulta se eliminan cuando el profesional la confirma o a las 24 horas de
              empezar la grabación, lo que ocurra primero.
            </li>
            <li>Los resultados temporales de la asistencia del portal de cuidado vencen a los 30 minutos.</li>
            <li>
              Las fichas, las consultas confirmadas y el contenido de cuidado se conservan mientras la cuenta o el centro
              estén activos, o hasta que pidas su eliminación, salvo que el profesional o el centro deban conservarlos por
              ley.
            </li>
            <li>
              Lo que se borra puede quedar por un tiempo limitado en registros técnicos de los proveedores antes de
              eliminarse en forma definitiva.
            </li>
          </ul>
        </Section>

        <Section title="6. Cómo los protegemos">
          <p>
            Las conexiones viajan cifradas (HTTPS). Se ingresa solo por invitación, y los permisos por centro y por círculo
            se aplican en la propia base de datos. Las contraseñas se guardan como hash, los enlaces de invitación y de
            recuperación son de un solo uso y vencen, y los registros técnicos no incluyen contenido clínico. Ningún
            sistema es completamente invulnerable, por eso revisamos estas medidas en forma continua.
          </p>
        </Section>

        <Section title="7. Tus derechos">
          <p>
            Podés pedir acceso, rectificación, actualización o supresión de tus datos, y retirar tu consentimiento,
            escribiendo a{" "}
            <a href={`mailto:${CONTACT}`} className="font-semibold text-brand-ink underline underline-offset-4">
              {CONTACT}
            </a>
            . Podés acceder a tus datos en forma gratuita a intervalos no menores a seis meses, salvo que acredites un
            interés legítimo (artículo 14, inciso 3, de la Ley 25.326). Si sos paciente de un profesional que usa
            BataGris, podés hacer el pedido a ese profesional o a su centro, o escribirnos y lo derivamos.
          </p>
          <p className="text-body-sm text-ink-muted">
            La Agencia de Acceso a la Información Pública, en su carácter de Órgano de Control de la Ley N° 25.326, tiene la
            atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por
            incumplimiento de las normas vigentes en materia de protección de datos personales.
          </p>
        </Section>

        <section aria-labelledby="formulario-web" className="space-y-3">
          <h2 id="formulario-web" className="text-body font-semibold text-ink">
            Formulario de la web
          </h2>
          <p>
            Si nos escribís desde el formulario de labatagris.com, guardamos lo que cargás (perfil, nombre, contacto, los
            datos que elegís completar y tu mensaje) para responderte, y nos llega un aviso por mail. Para frenar abusos
            guardamos un código derivado de tu IP, no la IP. Lo conservamos hasta 12 meses y después se borra solo. Podés
            pedir que lo borremos antes escribiendo a {CONTACT}. No cargues datos de salud en el formulario.
          </p>
        </section>

        <Section title="8. Menores de edad">
          <p>
            Las cuentas son para personas adultas. Los datos de menores de edad solo los cargan sus profesionales de salud o
            las personas adultas responsables de su cuidado.
          </p>
        </Section>

        <Section title="9. Cambios">
          <p>Si cambiamos esta política, publicamos la versión nueva en esta página y actualizamos la fecha de arriba.</p>
        </Section>
      </article>
    </main>
  )
}
