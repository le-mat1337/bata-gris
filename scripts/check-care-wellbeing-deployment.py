import subprocess,json,pathlib,sys,datetime
commit=sys.argv[1]
assert len(commit)==40 and all(c in '0123456789abcdef' for c in commit)
team='team_eg6eh4AyLYW2fNHl9mlCLilQ'; project='prj_qXwza1gFnZCAgVWDAJYMimpyKEuw'
def get(endpoint):
 r=subprocess.run(['vercel','api',endpoint,'--method','GET','--raw'],capture_output=True,text=True)
 if r.returncode: raise SystemExit('Vercel read failed')
 return json.loads(r.stdout)
d=get(f'/v6/deployments?projectId={project}&teamId={team}&limit=20')
matches=[x for x in d['deployments'] if x.get('meta',{}).get('githubCommitSha')==commit]
if not matches: print('PENDING: deployment not listed yet');sys.exit(0)
x=get(f"/v13/deployments/{matches[0]['uid']}?teamId={team}")
a=get(f'/v4/aliases/batagris.vercel.app?teamId={team}')
r={'checkedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'project':project,'team':team,'id':x['id'],'state':x['readyState'],'commit':x.get('meta',{}).get('githubCommitSha'),'target':x.get('target'),'regions':x.get('regions'),'url':x.get('url'),'aliases':x.get('alias'),'productionAlias':a.get('alias'),'aliasDeploymentId':a.get('deploymentId'),'aliasMatches':a.get('deploymentId')==x['id']}
assert r['commit']==commit and x.get('projectId')==project
print(json.dumps(r,indent=2))
if r['state']=='READY' and r['aliasMatches'] and '--no-save' not in sys.argv:
 p=pathlib.Path('docs/cuidador/evidence/cu-09/production')/('deployment-'+commit[:7]+'.json');p.write_text(json.dumps(r,indent=2)+'\n')
if r['state'] in ['ERROR','CANCELED']:sys.exit(1)
