import {assert,randomUUID,f,context,command,receipt,detail,listing,setZone,make,report,sql,q,j,claims,connection,waitBlocked,lockedAccount} from './lib/care-wellbeing-local.mjs'
const pass=report('races'),uid=f.accounts.owner.id
const ctx=await setZone(), note=make(ctx)
assert.equal((await command(note)).status,200)
const tests=[['context',()=>context()],['list',()=>listing('note')],['detail',()=>detail(note.id)],['receipt',()=>receipt(note.operationId)],['command',()=>command(make(ctx))]]
for(const [label,run] of tests){
 await lockedAccount(async(c,pid)=>{
  const response=run();await waitBlocked(pid)
  sql(`update auth.users set banned_until=clock_timestamp()+interval '1 day' where id=${q(uid)}`)
  await c.run('commit');assert.equal((await response).status,404)
 })
 sql(`update auth.users set banned_until=null where id=${q(uid)}`)
 pass(label+' waits on real personal lock and reauthorizes after global ban, same JWT')
}
// Ban already holds Auth while a command owns the personal lock: no deadlock.
const ban=await connection()
try {
 await ban.run('begin');const pid=Number(await ban.run('select pg_backend_pid()'))
 await ban.run(`update auth.users set banned_until=clock_timestamp()+interval '1 day' where id=${q(uid)}`)
 const response=command(make(ctx));await waitBlocked(pid);await ban.run('commit');assert.equal((await response).status,404)
} finally {await ban.close();sql(`update auth.users set banned_until=null where id=${q(uid)}`)}
pass('Auth-row wait behind uncommitted ban denies operation after commit; lock order has no circle or trigger cycle')
// Forced edit/delete overlap, with first actual operation uncommitted.
for(const winner of ['note_correct','delete']){
 const b=make(ctx);assert.equal((await command(b)).status,200)
 const c=await connection()
 try{
  await c.run('begin');const pid=Number(await c.run('select pg_backend_pid()'));await c.run(claims(uid))
  const first={action:winner,id:b.id,operationId:randomUUID(),expectedVersion:1,reviewed:true,...(winner==='note_correct'?{text:'CORRECCION PRIVADA FICTICIA'}:{})}
  const r=JSON.parse(await c.run(`select public.care_wellbeing_command(${j(first)})`));assert.equal(r.status,200)
  const second={action:winner==='delete'?'note_correct':'delete',id:b.id,operationId:randomUUID(),expectedVersion:1,reviewed:true,...(winner==='delete'?{text:'LATE_PRIVATE'}:{})}
  const response=command(second);await waitBlocked(pid);await c.run('commit');assert.equal((await response).status,winner==='delete'?404:409)
  assert.equal((await receipt(first.operationId)).current.deleted,winner==='delete')
 }finally{await c.close()}
}
pass('Actual blocked correction-versus-deletion in both orders; no silent overwrite or resurrection')
// Two daily creates queued together, then force one commit before the other.
const dayCtx=await context(),a=make(dayCtx,'checkin'),b=make(dayCtx,'checkin')
await lockedAccount(async(c,pid)=>{const ra=command(a),rb=command(b);await waitBlocked(pid);await c.run('commit');assert.deepEqual((await Promise.all([ra,rb])).map(x=>x.status).sort(),[200,409])})
pass('Two devices creating same day while truly blocked result in one identity and one explicit conflict')
// Deletion must take effect in a queued receipt; operation result != live content.
const doomed=make(ctx);assert.equal((await command(doomed)).status,200)
const deletion=await connection()
try{
 await deletion.run('begin');await deletion.run(claims(uid));const pid=Number(await deletion.run('select pg_backend_pid()'))
 await deletion.run(`select public.care_wellbeing_command(${j({action:'delete',id:doomed.id,operationId:randomUUID(),expectedVersion:1,reviewed:true})})`)
 const response=receipt(doomed.operationId);await waitBlocked(pid);await deletion.run('commit');assert.equal((await response).current.deleted,true)
}finally{await deletion.close()}
pass('Receipt waiting behind deletion reports eliminated state and never returns historic text')
