import assert from 'node:assert/strict'
import {load} from './lib/load-ts.mjs'
const c=load('lib/clinical/contracts.ts'),{verifyICD11}=load('lib/clinical/terminology.ts')
const id='23000000-0000-4000-8000-000000000001'
assert(!c.dateSchema.safeParse('2026-02-30').success)
assert(!c.appointmentSchema.safeParse({operationId:id,id,version:0,date:'2026-09-23',time:null,zone:'America/Argentina/Tucuman',status:'confirmada_por_medico'}).success)
assert(!c.appointmentSchema.safeParse({operationId:id,id,version:0,date:'2026-09-23',time:'13:00',zone:'invented',status:'propuesta'}).success)
assert(c.populationPreferencesSchema.safeParse({enabled:[]}).success)
assert(!c.populationPreferencesSchema.safeParse({enabled:['edad','edad']}).success)
assert(!c.contextRequestSchema.safeParse({operationId:id,expectedContextId:null,expectedSummaryAt:null,preparedSummary:'Ficticio',references:[],arbitraryHistory:'No'}).success)
const credentials={clientId:'fixture',clientSecret:'fixture'},seen=[]
const entity='http://id.who.int/icd/release/11/2026-01/mms/123'
const transport=async(url,options)=>{seen.push({url,options});return new Response(JSON.stringify(url.includes('connect/token')?{access_token:'fixture'}:url.includes('codeinfo')?{code:'1A00',stemCode:'1A00',stemId:entity}:{code:'1A00',title:{'@language':'es','@value':'Descripción ficticia'}}))}
const verified=await verifyICD11('1A00',credentials,transport)
assert.equal(verified.estado,'verificado');assert.equal(verified.entidad,entity);assert.equal(seen.length,3);assert.equal(seen[1].options.headers['Accept-Language'],'es')
assert.equal((await verifyICD11('1A00&X',credentials,transport)).estado,'no_verificado');assert.equal(seen.length,3)
assert.equal((await verifyICD11('1A00',credentials,async()=>new Response('',{status:503}))).estado,'no_verificado')
assert.equal((await verifyICD11('1A00',credentials,async url=>url.includes('token')?new Response('{"access_token":"fixture"}'):new Response('',{status:404}))).estado,'invalido')
assert.equal((await verifyICD11('1A00',credentials,async url=>new Response(JSON.stringify(url.includes('token')?{access_token:'fixture'}:{code:'1A00',stemCode:'1A00',stemId:'http://attacker.invalid/'})))).estado,'no_verificado')
console.log('OK: fechas, citas, preferencias vacías, contexto cerrado, OMS simulado verificado/404/no disponible/expresión compleja/URI ajena')

const validContext={operationId:id,expectedContextId:null,expectedSummaryAt:null,preparedSummary:'Actual ficticio',references:[]}
assert(c.contextRequestSchema.safeParse(validContext).success)
assert(!c.contextRequestSchema.safeParse({...validContext,expectedSummaryAt:'ayer'}).success)
const {buildContextPrompt}=load('lib/prompts/clinical-analysis.v3.ts')
const prompt=buildContextPrompt({id,consultation_id:id,doctor_id:'private-doctor',patient_id:'private-patient',created_at:'2026-09-23T12:00:00Z',original_summary:'Identificador original oculto',prepared_summary:'Actual ficticio preparado',sources:[{consultationId:'private-consultation',signedAt:'2026-09-22T12:00:00Z',date:'2026-09-22T12:00:00Z',kind:'uncertain',text:'Identificador histórico oculto',preparedText:'Fuente histórica preparada',observations:[],redactions:[]}]})
assert(prompt.prompt.includes('Actual ficticio preparado')&&prompt.prompt.includes('Fuente histórica preparada'))
for(const administrative of ['private-doctor','private-patient','private-consultation','Identificador original oculto','Identificador histórico oculto'])assert(!prompt.prompt.includes(administrative))
assert(!prompt.system.includes('ni a la historia clínica'))
console.log('OK: contexto versionado y prompt v3 con preparación separada, sin agregar identificadores administrativos')
