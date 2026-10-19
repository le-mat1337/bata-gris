import {assert,fs,f,owner,carer,rpc,command,detail,listing,setZone,make,sample,report,sql,q,randomUUID,shiftDay,load} from './lib/care-wellbeing-local.mjs'
const pass=report('edges');let ctx=await setZone()
const notes=[]
for(let i=0;i<25;i++){const cmd=make(ctx,'note',{text:`CU09_PAGINATION_${i}`});assert.equal((await command(cmd)).status,200);notes.push(cmd)}
let first=await listing('note');assert.equal(first.items.length,20);assert.equal(first.items[0].id,notes[24].id);assert.equal(first.next,notes[5].id)
assert.equal((await command({action:'delete',id:first.next,expectedVersion:1,operationId:randomUUID(),reviewed:true})).status,200)
const second=await listing('note',null,owner,first.next);assert.equal(second.items.length,5);assert.equal(second.items[0].id,notes[4].id)
assert.equal(new Set([...first.items,...second.items].map(x=>x.id)).size,25)
assert.deepEqual(await listing('note',null,carer,first.next),await listing('note',null,carer,randomUUID()))
for(let v=1;v<56;v++)assert.equal((await command({action:'note_correct',id:notes[24].id,expectedVersion:v,operationId:randomUUID(),reviewed:true,text:`CU09_VERSION_${v+1}`})).status,200)
const history=await detail(notes[24].id);assert.equal(history.history.length,50);assert.equal(history.next,7)
const older=await rpc(owner,'care_wellbeing_detail',{p_id:notes[24].id,p_before:history.next});assert.deepEqual(older.history.map(x=>x.version),[6,5,4,3,2,1]);assert.equal(older.next,null)
assert(!JSON.stringify(history.history).includes('VERSION'));pass('25 notes use chronological stable pagination, including deleted cursor; foreign and unknown cursors equal; 56 metadata-only revisions paginate without content retention')
const old=make(ctx,'checkin',{day:shiftDay(ctx.today,-30)});assert.equal((await command(old)).status,200)
// Historic fixture aged only in a private test transaction statement; production has no clock override.
sql(`update public.care_wellbeing_entries set day=day-40 where owner_id=${q(f.accounts.owner.id)} and id=${q(old.id)}`)
assert.equal((await command({action:'checkin_correct',id:old.id,expectedVersion:1,operationId:randomUUID(),reviewed:true,content:{...sample,activity:null}})).status,200);assert.equal((await detail(old.id)).entry.day,shiftDay(ctx.today,-70))
for(const zone of ['America/New_York','Pacific/Kiritimati','Pacific/Pago_Pago']){ctx=await setZone(owner,zone);assert.equal((await detail(old.id)).entry.day,shiftDay(old.referenceDay,-70));assert.equal((await detail(old.id)).entry.zone,'America/Argentina/Tucuman');assert.equal(ctx.today,sql(`select (clock_timestamp() at time zone ${q(zone)})::date`))}
pass('Aged historic fixture remains correctable; server IANA calendar in UTC−11/UTC+14/DST zone differs from device and never moves history')
// New real authorized membership does not own existing data or revive deleted content.
const kept=notes[0],deleted=notes[5]
sql(`update public.care_memberships set revoked_at=clock_timestamp(),revoked_by=${q(f.accounts.admin.id)} where user_id=${q(f.accounts.owner.id)} and revoked_at is null`)
assert.equal((await rpc(owner,'care_session_read',{})).patients.length,0);assert.equal((await detail(kept.id)).status,200)
const {createClient}=await import('@supabase/supabase-js'),config=JSON.parse(fs.readFileSync('/tmp/batagris-supabase-status.json','utf8')),svc=createClient(config.API_URL,config.SERVICE_ROLE_KEY,{auth:{persistSession:false}}),hash=randomUUID().replaceAll('-','').repeat(2)
assert.equal((await rpc(svc,'care_admin_command',{p_actor:f.accounts.admin.id,p_token_hash:hash,p_command:{kind:'invite',input:{operationId:randomUUID(),patientId:f.patientA,hospitalId:f.hospitalA,email:f.accounts.owner.email,name:'Cuenta personal conservada',role:'patient',identityVerified:true}}})).status,200)
assert.equal((await rpc(svc,'care_accept',{p_hash:hash,p_user:f.accounts.owner.id})).status,200)
assert.equal((await rpc(owner,'care_session_read',{})).patients.length,1);assert.equal((await detail(kept.id)).status,200);assert.equal((await detail(deleted.id)).status,404);assert.equal((await command(deleted)).current.deleted,true)
pass('Revocation of every circle followed by a newly authorized self-care membership conserves own notes without restoring eliminated content or the other patient')
// Quotas tested by isolated rollback, never growing a real fixture to lifetime maximum.
const {connection,claims}=await import('./lib/care-wellbeing-local.mjs'),conn=await connection()
try{await conn.run('begin');await conn.run(claims(f.accounts.zero.id));await conn.run(`select public.care_wellbeing_command(${q(JSON.stringify({action:'zone',zone:'UTC',expectedVersion:0,operationId:randomUUID(),reviewed:true}))}::jsonb)`);await conn.run(`insert into public.care_wellbeing_operations(owner_id,operation_id,request_hash,receipt,at) select ${q(f.accounts.zero.id)},gen_random_uuid(),'x'::bytea,'{}',clock_timestamp() from generate_series(1,500)`);const z=JSON.parse(await conn.run('select public.care_wellbeing_context()'));assert.equal(JSON.parse(await conn.run(`select public.care_wellbeing_command(${q(JSON.stringify(make(z)))}::jsonb)`)).code,'volume_limit')}finally{await conn.close()}
const {wellbeingCommandSchema}=load('lib/care/wellbeing.ts');assert(!wellbeingCommandSchema.safeParse(make(ctx,'note',{text:'\u00a0'.repeat(10)})).success)
pass('24-hour command quota enforced in rollback-only fixture; nonbreaking whitespace is not a note')
