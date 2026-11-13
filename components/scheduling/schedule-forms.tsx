"use client";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, Check, Info, UserPlus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { DayInput, isCompleteDay } from "@/components/ui/day-input";
import { StatusTag } from "@/components/ui/status-tag";
import { confirmAction } from "@/components/ui/confirm-dialog";
import { TimePicker } from "./time-picker";
import { NewPatientModal } from "@/components/patients/new-patient-modal";
import type {
  ScheduleData,
  Appointment,
  FollowupRequest,
} from "@/lib/scheduling/contracts";
import { patientDocument, searchQuery } from "@/lib/ui-patient";
import { usePatientText } from "@/components/patients/use-patient-text";
import { capitalize } from "@/lib/i18n/format";
import { cn } from "@/lib/utils";
import {
  clockLabel,
  dateLabel,
  dayWords,
  displayTime,
  dueLabel,
  localTime,
  shortDayLabel,
  type Command,
} from "./schedule-utils";

const DURATIONS = [15, 20, 30, 45, 60];

function PatientPicker({
  value,
  onChange,
  disabled,
  locked,
  onCreate,
}: {
  value: string;
  onChange: (id: string) => void;
  disabled: boolean;
  locked: boolean;
  onCreate?: () => void;
}) {
  const t = useTranslations("schedule.patientPicker");
  const text = usePatientText();
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<
    { id: string; full_name: string; dni: string | null }[]
  >([]);
  // Código del error (schedule.patientPicker.*): el texto se arma al mostrar.
  const [error, setError] = useState<"" | "unavailable" | "searchFailed">("");
  const [selected, setSelected] = useState({
    id: "",
    name: "",
    dni: null as string | null,
  });
  useEffect(() => {
    if (!value) return;
    const c = new AbortController();
    fetch(`/api/patients/${value}`, { signal: c.signal })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        setSelected({
          id: value,
          name: d.patient.full_name,
          dni: d.patient.dni ?? null,
        });
      })
      .catch(() => {
        if (!c.signal.aborted) setError("unavailable");
      });
    return () => c.abort();
  }, [value]);
  useEffect(() => {
    const c = new AbortController();
    const timer = setTimeout(() => {
      fetch("/api/patients/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery(query) }),
        signal: c.signal,
      })
        .then(async (r) => {
          const d = await r.json();
          if (!r.ok) throw Error(d.error);
          setRows(d.patients);
          setError("");
        })
        .catch(() => {
          if (!c.signal.aborted) setError("searchFailed");
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [query]);
  if (value) {
    const row = rows.find((r) => r.id === value);
    const name = selected.id === value ? selected.name : row?.full_name;
    const dni = selected.id === value ? selected.dni : row?.dni;
    return (
      <div className="flex items-center gap-3 rounded-control border border-brand-border bg-brand-soft p-3">
        <div className="min-w-0 flex-1">
          <p className="break-words text-body font-semibold">
            {name ?? t("selected")}
          </p>
          {name && (
            <p className="text-body-sm text-ink-muted tabular-nums">
              {patientDocument({ dni }, text)}
            </p>
          )}
        </div>
        {!locked && (
          <Button
            type="button"
            variant="ghost"
            disabled={disabled}
            onClick={() => onChange("")}
          >
            {t("change")}
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="space-y-1.5">
        <label
          htmlFor="turno-buscar"
          className="block text-body-sm font-semibold"
        >
          {t("label")}
        </label>
        <Input
          id="turno-buscar"
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("placeholder")}
        />
      </div>
      <div
        className="max-h-56 overflow-y-auto rounded-control border border-line"
        role="group"
        aria-label={t("results")}
      >
        {rows.map((r) => (
          <button
            type="button"
            key={r.id}
            disabled={disabled}
            onClick={() => onChange(r.id)}
            className="block min-h-11 w-full border-b border-line px-3 py-2 text-left last:border-0 hover:bg-surface-muted focus-visible:bg-surface-muted"
          >
            <span className="block text-body-sm font-semibold">
              {r.full_name}
            </span>
            <span className="block text-meta text-ink-muted tabular-nums">
              {patientDocument({ dni: r.dni }, text)}
            </span>
          </button>
        ))}
        {!rows.length && (
          <p className="p-3 text-body-sm text-ink-muted">
            {query ? t("noResults") : t("hint")}
          </p>
        )}
      </div>
      {onCreate && (
        <Button
          type="button"
          variant="ghost"
          tone="brand"
          className="-ml-3"
          disabled={disabled}
          onClick={onCreate}
        >
          <UserPlus aria-hidden="true" />
          {t("new")}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-body-sm text-danger-ink">
          {t(error)}
        </p>
      )}
    </div>
  );
}

function Choice({
  name,
  checked,
  onChange,
  disabled,
  children,
  className,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className="cursor-pointer">
      <input
        type="radio"
        name={name}
        className="peer sr-only"
        checked={checked}
        disabled={disabled}
        onChange={onChange}
      />
      <span
        className={cn(
          "flex min-h-11 items-center justify-center rounded-control border px-3 text-body-sm font-semibold tabular-nums peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2 peer-disabled:opacity-50",
          checked
            ? "border-brand bg-brand text-white"
            : "border-line-strong bg-surface hover:bg-surface-muted",
          className,
        )}
      >
        {children}
      </span>
    </label>
  );
}

export function Booking({
  data,
  day,
  initialPatient,
  initialDoctor,
  initialStart,
  walkin = false,
  appointment,
  request,
  sourceConsultationId,
  disabled,
  command,
  onClose,
  feedback,
}: {
  data: ScheduleData;
  day: string;
  initialPatient?: string;
  initialDoctor?: string;
  initialStart?: string;
  walkin?: boolean;
  appointment?: Appointment;
  request?: FollowupRequest;
  sourceConsultationId?: string;
  disabled: boolean;
  command: Command;
  onClose: () => void;
  feedback?: ReactNode;
}) {
  const t = useTranslations("schedule");
  const locale = useLocale();
  const [patient, setPatient] = useState(initialPatient ?? "");
  const [doctor, setDoctor] = useState(
    appointment?.doctor_id ??
      initialDoctor ??
      request?.requester_id ??
      data.doctors.find((d) => d.active)?.id ??
      "",
  );
  const [date, setDate] = useState(appointment?.service_day ?? day);
  const [minutes, setMinutes] = useState(
    appointment?.starts_at
      ? (Date.parse(appointment.ends_at!) - Date.parse(appointment.starts_at)) /
          60000
      : (data.doctors.find((d) => d.id === doctor)?.minutes ?? 30),
  );
  const validDate = isCompleteDay(date);
  const slotKey = `${doctor}:${date}:${minutes}:${appointment?.id ?? ""}`;
  const [slotResult, setSlotResult] = useState<{
    key: string;
    rows: { start: string; label: string }[];
  }>({ key: "", rows: [] });
  const slots = slotResult.key === slotKey ? slotResult.rows : [];
  const [selection, setSelection] = useState({
    key: slotKey,
    value: initialStart ?? appointment?.starts_at ?? "",
  });
  const chosen = selection.key === slotKey ? selection.value : "";
  const start =
    slots.find((s) => Date.parse(s.start) === Date.parse(chosen))?.start ?? "";
  const setStart = (value: string) => setSelection({ key: slotKey, value });
  // `failed` y no el texto: el mensaje se arma al mostrar, con el idioma de la pantalla.
  const [slotFailure, setSlotFailure] = useState({ key: "", failed: false });
  const slotError = slotFailure.key === slotKey && slotFailure.failed ? t("booking.availabilityFailed") : "";
  const [overbook, setOverbook] = useState(appointment?.overbook ?? false);
  const [creating, setCreating] = useState(false);
  const [reason, setReason] = useState("");
  const [time, setTime] = useState(
    initialStart || appointment?.starts_at
      ? localTime(initialStart ?? appointment!.starts_at!, data.hospital.zone)
      : "09:00",
  );
  const [room, setRoom] = useState(appointment?.room ?? "");
  const zone = data.hospital.zone;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone }).format(
    new Date(),
  );
  const activeDoctors = data.doctors.filter((d) => d.active);
  const doctorName = data.doctors.find((d) => d.id === doctor)?.name ?? "";
  const needsReason =
    overbook || !!appointment || (!!request && request.requester_id !== doctor);
  useEffect(() => {
    if (!doctor || !isCompleteDay(date)) return;
    const c = new AbortController();
    fetch(
      `/api/scheduling?mode=slots&doctor=${doctor}&day=${date}&minutes=${minutes}${appointment ? `&exclude=${appointment.id}` : ""}`,
      {
        signal: c.signal,
      },
    )
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        setSlotResult({ key: slotKey, rows: d.slots });
        setSlotFailure({ key: slotKey, failed: false });
      })
      .catch(() => {
        if (!c.signal.aborted)
          setSlotFailure({ key: slotKey, failed: true });
      });
    return () => c.abort();
  }, [doctor, date, minutes, appointment, slotKey, data]);
  const end = (from: string) =>
    displayTime(new Date(Date.parse(from) + minutes * 60000).toISOString(), zone, locale);
  const shortDay = (value: string) => {
    const text = shortDayLabel(value, locale);
    return capitalize(locale, value === today ? t("todayDate", { date: text }) : text);
  };
  const summary = walkin
    ? ""
    : overbook && validDate && time
      ? t("booking.summaryOverbook", { date: shortDay(date), time: clockLabel(time, locale), doctor: doctorName })
      : start
        ? t("booking.summary", { date: shortDay(date), from: displayTime(start, zone, locale), until: end(start), doctor: doctorName })
        : "";
  const slotMessage =
    slotError ||
    (!validDate
      ? t("completeDate")
      : slotResult.key !== slotKey
        ? t("booking.checkingTimes")
        : !slots.length
          ? t("booking.noTimes")
          : chosen && !start
            ? t("booking.timeTaken")
            : "");
  return (
    <>
      <form
        className="flex min-h-0 flex-1 flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          void command(walkin ? "walk_in" : "appointment", {
            id: appointment?.id ?? crypto.randomUUID(),
            version: appointment?.version ?? 0,
            doctorId: doctor,
            patientId: patient,
            ...(!walkin
              ? {
                  ...(overbook ? { localStart: `${date}T${time}` } : { start }),
                  minutes,
                  room,
                  overbook,
                  reason,
                  ...(sourceConsultationId && !request && !appointment
                    ? { sourceConsultationId }
                    : {}),
                  ...(request
                    ? { requestId: request.id, requestVersion: request.version }
                    : {}),
                }
              : {}),
          });
        }}
      >
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          {feedback}
          <fieldset disabled={disabled} className="space-y-6">
            {request && (
              <p className="flex items-start gap-2 rounded-control border border-brand-border bg-brand-soft p-3 text-body-sm">
                <Info
                  className="mt-0.5 size-4 shrink-0 text-brand-ink"
                  aria-hidden="true"
                />
                <span>
                  {t("booking.requestNote", {
                    requester: request.requester_name,
                    date: dayWords(request.due_date, locale),
                  })}
                </span>
              </p>
            )}
            <section aria-labelledby="turno-paciente" className="space-y-3">
              <h3 id="turno-paciente" className="text-block">
                {t("booking.patient")}
              </h3>
              <PatientPicker
                value={patient}
                onChange={setPatient}
                disabled={disabled}
                locked={!!appointment || !!request || !!sourceConsultationId}
                onCreate={
                  !appointment && !request && !sourceConsultationId
                    ? () => setCreating(true)
                    : undefined
                }
              />
            </section>
            <section aria-labelledby="turno-cuando" className="space-y-4">
              <h3 id="turno-cuando" className="text-block">
                {walkin ? t("booking.withWhom") : t("booking.when")}
              </h3>
              <div className="space-y-1.5">
                <label
                  htmlFor="turno-medico"
                  className="block text-body-sm font-semibold"
                >
                  {t("doctor")}
                </label>
                <NativeSelect
                  id="turno-medico"
                  required
                  value={doctor}
                  onChange={(e) => {
                    setDoctor(e.target.value);
                    setMinutes(
                      data.doctors.find((d) => d.id === e.target.value)
                        ?.minutes ?? 30,
                    );
                  }}
                >
                  {activeDoctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              {!walkin && (
                <>
                  <fieldset className="space-y-1.5">
                    <legend className="text-body-sm font-semibold">
                      {t("date")}
                    </legend>
                    <DayInput
                      id="turno-fecha"
                      value={date}
                      onChange={setDate}
                      invalid={!!date && !validDate}
                      describedBy="turno-fecha-texto"
                      after={
                        <p
                          id="turno-fecha-texto"
                          className="pb-2.5 text-body-sm text-ink-muted first-letter:uppercase"
                        >
                          {validDate
                            ? [dateLabel(date, locale), date === today && t("booking.todayLower")].filter(Boolean).join(" · ")
                            : ""}
                        </p>
                      }
                    />
                  </fieldset>
                  <fieldset className="space-y-1.5">
                    <legend className="text-body-sm font-semibold">
                      {t("booking.duration")}
                    </legend>
                    <div className="flex flex-wrap items-center gap-2">
                      {DURATIONS.map((m) => (
                        <Choice
                          key={m}
                          name="turno-duracion"
                          checked={minutes === m}
                          onChange={() => setMinutes(m)}
                        >
                          {t("booking.minutes", { minutes: m })}
                        </Choice>
                      ))}
                      <label className="flex items-center gap-2 text-body-sm">
                        <span className="sr-only">
                          {t("booking.otherDuration")}
                        </span>
                        <Input
                          type="number"
                          min={5}
                          max={480}
                          className="w-24 tabular-nums"
                          placeholder={t("booking.other")}
                          value={DURATIONS.includes(minutes) ? "" : minutes}
                          onChange={(e) =>
                            e.target.value && setMinutes(Number(e.target.value))
                          }
                        />
                        <span className="text-ink-muted" aria-hidden="true">
                          {t("booking.minutesUnit")}
                        </span>
                      </label>
                    </div>
                  </fieldset>
                  {data.role === "doctor" && (
                    <label className="flex min-h-11 items-start gap-3 py-1">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-5 shrink-0 accent-[var(--brand)]"
                        checked={overbook}
                        onChange={(e) => {
                          if (e.target.checked && start)
                            setTime(localTime(start, zone));
                          if (!e.target.checked)
                            setStart(
                              slots.find((s) => s.label === time)?.start ?? "",
                            );
                          setOverbook(e.target.checked);
                        }}
                      />
                      <span>
                        <span className="block text-body-sm font-semibold">
                          {t("booking.overbook")}
                        </span>
                        <span className="block text-body-sm text-ink-muted">
                          {t("booking.overbookHint")}
                        </span>
                      </span>
                    </label>
                  )}
                  {overbook ? (
                    <div className="space-y-1.5">
                      <span className="block text-body-sm font-semibold">
                        {t("booking.hospitalTime")}
                      </span>
                      <TimePicker
                        label={t("booking.hospitalTime")}
                        value={time}
                        onChange={setTime}
                        disabled={disabled}
                      />
                    </div>
                  ) : (
                    <fieldset
                      className="space-y-1.5"
                      aria-describedby="turno-horarios-estado"
                    >
                      <legend className="text-body-sm font-semibold">
                        {t("booking.openTimes")}
                      </legend>
                      {slots.length > 0 && (
                        // En 12 h («10:30 AM») la etiqueta no entra en cinco columnas: una menos en inglés.
                        <div className={cn("grid gap-2", locale === "es-AR" ? "grid-cols-4 sm:grid-cols-5" : "grid-cols-3 sm:grid-cols-4")}>
                          {slots.map((s) => (
                            <Choice
                              key={s.start}
                              name="turno-horario"
                              checked={start === s.start}
                              onChange={() => setStart(s.start)}
                            >
                              {clockLabel(s.label, locale)}
                            </Choice>
                          ))}
                        </div>
                      )}
                      <p
                        id="turno-horarios-estado"
                        role="status"
                        className="text-body-sm text-ink-muted"
                      >
                        {slotMessage ||
                          (start
                            ? t("booking.endsAt", { time: end(start) })
                            : t("booking.chooseTime"))}
                      </p>
                    </fieldset>
                  )}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="turno-consultorio"
                      className="block text-body-sm font-semibold"
                    >
                      {t.rich("booking.room", {
                        muted: (chunks) => (
                          <span className="font-normal text-ink-muted">
                            {chunks}
                          </span>
                        ),
                      })}
                    </label>
                    <Input
                      id="turno-consultorio"
                      value={room}
                      maxLength={120}
                      onChange={(e) => setRoom(e.target.value)}
                    />
                  </div>
                  {needsReason && (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="turno-motivo-cambio"
                        className="block text-body-sm font-semibold"
                      >
                        {t("booking.reason")}
                      </label>
                      <Input
                        id="turno-motivo-cambio"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        maxLength={300}
                        required
                        aria-describedby="turno-motivo-cambio-ayuda"
                      />
                      <p
                        id="turno-motivo-cambio-ayuda"
                        className="text-body-sm text-ink-muted"
                      >
                        {t("noClinicalInfo")}
                      </p>
                    </div>
                  )}
                </>
              )}
            </section>
          </fieldset>
        </div>
        <div className="shrink-0 space-y-3 border-t border-line px-5 py-4">
          {summary && (
            <p className="flex items-center gap-2 text-body-sm font-semibold tabular-nums">
              <CalendarDays
                className="size-4 text-brand-ink"
                aria-hidden="true"
              />
              {summary}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={
                disabled ||
                !patient ||
                !doctor ||
                (!walkin && (!validDate || (overbook ? !time : !start)))
              }
            >
              <Check aria-hidden="true" />
              {walkin ? t("checkIn") : t("booking.save")}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      </form>
      {creating && (
        <NewPatientModal
          onClose={() => setCreating(false)}
          onComplete={(p) => {
            setPatient(p.id);
            setCreating(false);
          }}
        />
      )}
    </>
  );
}

export function RequestCard({
  request: r,
  today,
  disabled,
  command,
  onBook,
}: {
  request: FollowupRequest;
  today: string;
  disabled: boolean;
  command: Command;
  onBook: () => void;
}) {
  const t = useTranslations("schedule.requests");
  const locale = useLocale();
  const [draft, setDraft] = useState<{
    contact: string;
    version: number;
  } | null>(null);
  const contact = draft?.contact ?? r.contact;
  const due = dueLabel(r.due_date, today);
  const noteId = `control-nota-${r.id}`;
  async function save(state: "in_progress" | "cancelled") {
    if (
      await command("request_status", {
        id: r.id,
        version: draft?.version ?? r.version,
        state,
        contact,
      })
    )
      setDraft(null);
  }
  return (
    <article
      className="space-y-4 rounded-card border border-line bg-surface p-5 shadow-card"
      aria-labelledby={`control-${r.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`control-${r.id}`} className="break-words text-block">
            {r.patient_name}
          </h3>
          <p className="text-body-sm text-ink-muted">
            {t("requestedBy", { name: r.requester_name })}
          </p>
        </div>
        <StatusTag tone={r.state === "in_progress" ? "brand" : "warning"}>
          {r.state === "in_progress" ? t("inProgress") : t("pending")}
        </StatusTag>
      </div>
      <p className="flex flex-wrap items-center gap-2 text-body-sm">
        <CalendarDays className="size-4 text-ink-muted" aria-hidden="true" />
        <span>
          {t.rich("dueBy", {
            date: dayWords(r.due_date, locale),
            b: (chunks) => <strong>{chunks}</strong>,
          })}
        </span>
        <StatusTag tone={due.tone}>{t("due", { kind: due.kind, days: due.days })}</StatusTag>
      </p>
      {r.legacy_id && (
        <p className="text-body-sm">
          {t("legacy", {
            date: r.legacy_schedule?.date ? dayWords(r.legacy_schedule.date, locale) : "",
            // En español se muestra tal cual se migró («HH:MM:SS»), como hasta ahora.
            time: !r.legacy_schedule?.time ? "" : locale === "es-AR" ? r.legacy_schedule.time : clockLabel(r.legacy_schedule.time, locale),
          })}
        </p>
      )}
      <div className="space-y-1.5">
        <label htmlFor={noteId} className="block text-body-sm font-semibold">
          {t("note")}
        </label>
        <textarea
          id={noteId}
          className="field-input"
          rows={2}
          maxLength={300}
          value={contact}
          aria-describedby={`${noteId}-ayuda`}
          onChange={(e) =>
            setDraft((old) => ({
              contact: e.target.value,
              version: old?.version ?? r.version,
            }))
          }
          placeholder={t("notePlaceholder")}
        />
        <p id={`${noteId}-ayuda`} className="text-body-sm text-ink-muted">
          {t("noteHelp")}
        </p>
      </div>
      {draft && draft.version !== r.version && (
        <p role="status" className="text-body-sm text-caution-ink">
          {t("changed")}{" "}
          <Button variant="link" onClick={() => setDraft(null)}>
            {t("loadCurrent")}
          </Button>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={disabled} onClick={onBook}>
          <CalendarDays aria-hidden="true" />
          {t("book")}
        </Button>
        <Button
          variant="outline"
          disabled={disabled}
          onClick={() => void save("in_progress")}
        >
          {t("saveNote")}
        </Button>
        <Button
          variant="ghost"
          tone="danger"
          disabled={disabled}
          onClick={async () => {
            if (
              await confirmAction({
                title: t("closeTitle", { name: r.patient_name }),
                description: t("closeDescription"),
                confirmLabel: t("close"),
                tone: "danger",
              })
            )
              void save("cancelled");
          }}
        >
          {t("close")}
        </Button>
      </div>
    </article>
  );
}
export { Availability } from "./weekly-hours";
