/** Sections share the indigo identity. Status tones and clinical priority remain independent. */
export const uiTones = {
  brand: "tone-brand",
  home: "tone-home",
  patient: "tone-patient",
  analysis: "tone-analysis",
  account: "tone-account",
  success: "tone-success",
  warning: "tone-warning",
  danger: "tone-danger",
  neutral: "tone-neutral",
} as const

export type UITone = keyof typeof uiTones
