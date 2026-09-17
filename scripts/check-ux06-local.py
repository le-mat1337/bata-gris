"""Auditoría UX-06 local de solo lectura: no imprime claves ni contenido de filas."""
import json
import pathlib
import subprocess

out = pathlib.Path('docs/ux/evidence/ux-06')
out.mkdir(parents=True, exist_ok=True)

def sql(query):
    return subprocess.check_output(['psql', 'postgresql://postgres:postgres@127.0.0.1:55322/postgres', '-v', 'ON_ERROR_STOP=1', '-Atc', query], text=True).strip()

source = pathlib.Path('supabase/migrations/202609160001_ux05_patient_admin.sql').read_text()
checks = {}
for name in ['guard_patient_admin_write', 'ux05_search_patients', 'ux05_search_consultations', 'ux05_write_patient']:
    body = source[source.index('create function public.' + name):].split('$$', 2)[1].strip()
    current = sql("select prosrc from pg_proc where proname='" + name + "' and pronamespace='public'::regnamespace")
    checks[name + '_coincide'] = body == current
    checks[name + '_invoker'] = sql("select not prosecdef from pg_proc where proname='" + name + "' and pronamespace='public'::regnamespace") == 't'
checks['rls_clinica'] = sql("select bool_and(relrowsecurity) from pg_class where oid in ('public.patients'::regclass,'public.consultations'::regclass,'public.audit_logs'::regclass,'public.consultation_usage_events'::regclass)") == 't'
checks['sin_transcripciones_ux06'] = sql("select count(*) from consultations c join doctors d on c.doctor_id=d.id where d.email like 'ux06-%@example.test' and (coalesce(original_transcript,'')<>'' or coalesce(corrected_transcript,'')<>'')") == '0'
checks['sin_marcadores_audit_usage'] = sql("select count(*) from (select concat(before,after) as value from audit_logs union all select metadata::text from consultation_usage_events) t where value like '%UX06-PRIVACIDAD%' or value like '%UX06-TEMPORAL%' or value like '%UX05-DOCUMENTO%' or value like '%EDICION LOCAL FICTICIA%'") == '0'
markers = ['UX06-PRIVACIDAD', 'UX06-TEMPORAL', 'UX05-DOCUMENTO', 'UX05-PAGINA', 'EDICION LOCAL FICTICIA', 'Resumen ficticio UX06.']
app = pathlib.Path('/tmp/ux06-server.log').read_text()
checks['sin_marcadores_log_app'] = not any(m in app for m in markers)
logs = subprocess.run(['docker', 'logs', '--since', '3h', 'supabase_db_batagris'], capture_output=True, text=True, check=True)
checks['sin_marcadores_log_postgres'] = not any(m in logs.stdout + logs.stderr for m in markers)
checks['referencias_csp_intactas'] = subprocess.run(['git', 'diff', '--quiet', 'a0bb644', '--', 'docs/ux/references'], check=False).returncode == 0
result = {
    'checks': checks,
    'migraciones_locales': sql('select version || chr(32) || name from supabase_migrations.schema_migrations order by version').splitlines(),
    'parametros_logs': {n: sql('show ' + n) for n in ['log_statement', 'log_parameter_max_length', 'log_parameter_max_length_on_error']},
    'deriva': '0012/0013 fuera de rama, no usadas/revertidas/incorporadas. No certifica instalación limpia ni toda la observabilidad.',
}
(out / 'auditoria-local.json').write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n')
assert all(checks.values()), 'Falló auditoría: ver indicadores sin contenido en auditoria-local.json'
print('Auditoría local correcta: cuerpos RPC, invoker, RLS, transcripciones, marcadores y CSP')
