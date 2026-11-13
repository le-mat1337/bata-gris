import { CONTACT, ContactLink, Section } from "./partes"

// Privacy policy in English (ADR-042): a courtesy translation of politica.es.tsx, which prevails. Formal register,
// no contractions; Argentine law names stay as proper nouns, explained on first mention. Pending legal review.
// Keep it in sync with the Spanish text and its date whenever the processing of data changes.
export const TITULO_EN = "Privacy policy"

export function PoliticaEn() {
  return (
    <article className="space-y-8 text-body text-ink [&_li]:leading-relaxed [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
      <header className="space-y-2">
        <h1 className="text-title-sm sm:text-title">Privacy policy</h1>
        <p className="text-body-sm text-ink-muted">Last updated: November 4, 2026</p>
      </header>

      <p className="rounded-control border border-brand-border bg-brand-soft p-3 text-body-sm text-brand-ink">
        This English version is a courtesy translation. If there is any discrepancy, the Spanish version prevails.
      </p>

      <p>
        BataGris is a platform that supports medical consultations and caregiving. It is currently in a pilot
        stage, and access is by invitation only. This policy explains what data we process, for what purposes, with whom
        we share it, and how you can exercise your rights. It applies to{" "}
        <span className="whitespace-nowrap">labatagris.com</span>, the professional side, and the care portal.
      </p>

      <Section title="1. Who is responsible">
        <p>
          BataGris manages the platform. For questions about privacy or to exercise your rights, write to us at{" "}
          <ContactLink />
          .
        </p>
        <p>
          Healthcare professionals who register their patients in BataGris are responsible for the clinical information
          they enter, and for informing their patients and obtaining their consent before recording or documenting the
          consultation. BataGris processes that information in order to provide the service to them.
        </p>
      </Section>

      <Section title="2. What data we process">
        <ul>
          <li>
            <strong>Accounts:</strong> name and email address; for professionals, also their license number, center, and
            role. Passwords are stored in transformed form (as a hash), and no one can read them. If you sign in with
            Google, Google provides us with your name, your email address, and an identifier for your account; we do not
            receive your Google password or access to any other data in that account.
          </li>
          <li>
            <strong>Patients (professional side):</strong> the administrative record entered by the professional (for
            example, name, identity document, date of birth, contact details, and health coverage), the audio and
            transcription of the consultation, the clinical summary and analysis, the versions confirmed by the
            professional, the schedule, and follow-up.
          </li>
          <li>
            <strong>Care portal:</strong> what the members of the care circle enter about the person they care for (care
            instructions, medication, notes, photo or PDF attachments, reminders, and expenses), and the personal
            data of the caregiver, such as their profile, their well-being notes, and the caregiver burden scale.
          </li>
          <li>
            <strong>Technical data:</strong> activity logs without clinical content (for example, sign-ins and
            administrative actions), usage metrics that do not include clinical content and, if you turn on notifications
            in the care portal, your browser&apos;s notification subscription.
          </li>
        </ul>
        <p>
          Health data is sensitive data under Ley 25.326 (Argentina&apos;s Personal Data Protection Law), and we process
          it with enhanced protection.
        </p>
      </Section>

      <Section title="3. What we use it for">
        <ul>
          <li>
            To provide the service: identifying you, giving you access, and storing and displaying information to the
            people who have permission to see it.
          </li>
          <li>
            To transcribe, summarize, and analyze the consultation with artificial intelligence. What the AI suggests is
            for guidance only: the professional reviews it, corrects it, and decides. The AI does not make decisions on its
            own.
          </li>
          <li>
            In the care portal, if you request it, to understand what you dictate (care instructions, expenses, and
            appointments) in order to suggest the details to you. You see what it understood, and nothing is added to the
            record until you confirm it. The audio is discarded after it is transcribed, and the transcription is deleted
            after 30 minutes.
          </li>
          <li>To send invitation and password reset emails and, if you turn them on, reminder notifications.</li>
          <li>To protect the platform, audit access, and improve the service with metrics that do not include clinical content.</li>
        </ul>
        <p>
          We do not sell data or use it for advertising. We use only technical cookies: the ones that keep your session
          active and, in the care portal, the one that identifies the browser where you turned on notifications. We do not
          use advertising cookies or third-party analytics cookies.
        </p>
      </Section>

      <Section title="4. Who it is shared with">
        <p>Within BataGris, each person sees only what concerns them:</p>
        <ul>
          <li>A patient&apos;s record and consultations: authorized staff at the patient&apos;s center.</li>
          <li>
            What is entered in a care circle: its members. If the circle is linked to a center, the healthcare team sees
            what the circle shares with it.
          </li>
          <li>Well-being notes and the caregiver burden scale: only the account holder.</li>
        </ul>
        <p>The following providers process data so that the service can work:</p>
        <ul>
          <li>
            <strong>Supabase:</strong> database, files, and authentication, on servers in Frankfurt, Germany.
          </li>
          <li>
            <strong>Vercel:</strong> hosts the web application.
          </li>
          <li>
            <strong>OpenAI:</strong> processes the audio and text of the consultation in order to transcribe, summarize,
            and analyze it. It also processes whatever you choose to send to the care portal assistant, when it is
            available. We do not send it the name, identity document, or contact details from the record, but the audio or
            the notes may contain them if they are spoken or written.
          </li>
          <li>
            <strong>Resend:</strong> sends emails, which include the recipient&apos;s name and email address and the link.
            The emails do not contain health data.
          </li>
          <li>
            <strong>Google:</strong> only if you choose “Continue with Google,” to confirm your identity.
          </li>
          <li>
            <strong>Browser notification services</strong> (Google, Apple, and Mozilla): they deliver notifications
            that contain no names or health data (a generic reminder, how many things you have for today, or the invitation
            to the weekly check-in).
          </li>
        </ul>
        <p>
          Some of these providers process data outside Argentina, in the European Union and in the United States. We may
          also be required to disclose information if a competent authority demands it in accordance with the law.
        </p>
      </Section>

      <Section title="5. How long we keep it">
        <ul>
          <li>
            The audio and transcription of a consultation are deleted when the professional confirms it or 24 hours after
            the recording starts, whichever comes first.
          </li>
          <li>Temporary results from the care portal assistant expire after 30 minutes.</li>
          <li>
            Records, confirmed consultations, and care content are kept while the account or the center remains active, or
            until you request their deletion, unless the professional or the center is required by law to keep them.
          </li>
          <li>
            Deleted data may remain in the providers&apos; technical logs for a limited time before it is permanently
            erased.
          </li>
        </ul>
      </Section>

      <Section title="6. How we protect it">
        <p>
          Connections are encrypted (HTTPS). Access is by invitation only, and permissions by center and by circle are
          enforced in the database itself. Passwords are stored as hashes, invitation and password reset links are single-use
          and expire, and technical logs do not include clinical content. No system is completely invulnerable, which is why
          we review these measures on an ongoing basis.
        </p>
      </Section>

      <Section title="7. Your rights">
        <p>
          You may request access to your data or its rectification, updating, or deletion, and you may withdraw your consent,
          by writing to <ContactLink />. You may access your data free of charge at intervals of no less than six months,
          unless you demonstrate a legitimate interest (Article 14, subsection 3, of Ley 25.326). If you are a patient of a
          professional who uses BataGris, you may submit your request to that professional or to their center, or write to
          us and we will forward it.
        </p>
        <p className="text-body-sm text-ink-muted">
          The Agencia de Acceso a la Información Pública (AAIP, Argentina&apos;s Agency for Access to Public Information),
          in its capacity as the Supervisory Authority of Ley 25.326, has the power to handle the complaints and claims
          filed by those whose rights are affected by non-compliance with the regulations in force on personal data
          protection.
        </p>
      </Section>

      <section aria-labelledby="formulario-web" className="space-y-3">
        <h2 id="formulario-web" className="text-body font-semibold text-ink">
          Website form
        </h2>
        <p>
          If you write to us through the form on labatagris.com, we store what you enter (profile, name, contact details,
          the information you choose to provide, and your message) in order to reply to you, and we receive an email
          notification. To prevent abuse, we store a code derived from your IP address, not the IP address itself. We keep
          this information for up to 12 months, after which it is deleted automatically. You may ask us to delete it
          sooner by writing to {CONTACT}. Do not enter health data in the form.
        </p>
      </section>

      <Section title="8. Minors">
        <p>
          Accounts are for adults. Data about minors is entered only by their healthcare professionals or by the adults
          responsible for their care.
        </p>
      </Section>

      <Section title="9. Changes">
        <p>If we change this policy, we will publish the new version on this page and update the date at the top.</p>
      </Section>
    </article>
  )
}
