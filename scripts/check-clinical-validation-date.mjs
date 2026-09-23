import assert from 'node:assert/strict'
import { load } from './lib/load-ts.mjs'
import { fixture } from './fixtures/ux04b.mjs'

const { clinicalValidationSchema, buildSectionOriginals, SECTION_LABELS } = load('lib/schemas/clinical-validation.ts')
const originals = buildSectionOriginals(fixture)
const output = {
  validationVersion: 'clinical-validation.v1', sourceAiMetadata: fixture.metadata,
  sections: Object.entries(originals).map(([sectionKey, original]) => ({
    sectionKey, label: SECTION_LABELS[sectionKey], action: 'accepted', original, final: original,
  })),
}
for (const value of ['2026-09-21T23:10:00.123Z', '2026-09-21T23:10:00.123456+00:00', '2026-09-21T20:10:00.123456-03:00'])
  assert.equal(clinicalValidationSchema.safeParse({ ...output, validatedByDoctorAt: value }).success, true, value)
for (const value of ['2026-09-21T23:10:00', '2026-09-21', 'fecha inválida'])
  assert.equal(clinicalValidationSchema.safeParse({ ...output, validatedByDoctorAt: value }).success, false, value)
console.log('OK: informe acepta fechas ISO de Next y PostgreSQL; rechaza fechas sin zona o inválidas')
