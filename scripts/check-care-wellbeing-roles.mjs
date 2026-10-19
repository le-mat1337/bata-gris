import {assert,clients,context,setZone,command,detail,receipt,listing,make,randomUUID,report} from './lib/care-wellbeing-local.mjs'
const pass=report('roles')
for(const key of ['owner','carer','doctor','admin','zero']){
 const c=clients[key],ctx=await setZone(c),note=make(ctx,'note',{text:'CU09_OWN_ROLE_'+key}),check=make(ctx,'checkin')
 for(const cmd of [note,check])assert.equal((await command(cmd,c)).status,200)
 assert.equal((await detail(note.id,c)).entry.content.text,note.text);assert((await listing('note',null,c)).items.some(e=>e.id===note.id))
 for(const [otherKey,other] of Object.entries(clients))if(otherKey!==key){assert.deepEqual(await detail(note.id,other),await detail(randomUUID(),other));assert.deepEqual(await receipt(note.operationId,other),await receipt(randomUUID(),other))}
 const corrected={action:'note_correct',operationId:randomUUID(),id:note.id,expectedVersion:1,reviewed:true,text:'CORRECCIÓN PROPIA'};assert.equal((await command(corrected,c)).status,200);assert.equal((await command({action:'delete',operationId:randomUUID(),id:note.id,expectedVersion:2,reviewed:true},c)).status,200);assert.equal((await command(note,c)).current.deleted,true)
}
for(const key of ['secretary','stranger','otherDoctor','doctorB'])assert.equal((await context(clients[key])).status,404)
pass('Self-care patient, caregiver, medical/admin with own care profile and zero-circle account each create/read/correct/delete their own data; all pairwise details and receipts isolated; staff without care profile stays denied')
