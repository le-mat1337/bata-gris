"""Compare sanitized Cloud metadata with local definitions and pre-migration hashes."""
import datetime
import hashlib
import json
from pathlib import Path

root = Path("docs/cuidador/evidence/cu-09")
cloud = json.loads(Path("/tmp/cu09-cloud-schema-raw.json").read_text())["rows"][0]["result"]
local = json.loads(Path("/tmp/cu09-local-schema.raw").read_text())
before = json.loads((root / "cloud-before.json").read_text())
after = json.loads(Path("/tmp/cu09-cloud-after-raw.json").read_text())["rows"][0]["snapshot"]
keys = ["functions", "tables", "constraints", "indexes", "policies", "triggers", "contracts", "checks"]
for key in keys:
    assert cloud[key] == local[key], f"Cloud/local mismatch: {key}"
for key in before:
    assert before[key] == after[key], f"Pre-existing state changed: {key}"
assert all(cloud["checks"].values())
assert all(not value for value in cloud["configuration"].values())
assert len(cloud["tables"]) == 5
assert all(t["rls"] and not t["anon"] and not t["authenticated"] and not t["service"] for t in cloud["tables"])
assert sum(f["authenticated"] for f in cloud["functions"]) == 5
assert all(not f["anon"] and not f["service"] for f in cloud["functions"])
assert [m["version"] for m in cloud["migrations"]] == [f"2026101700{i:02d}" for i in range(13, 17)]

def save(name, value):
    (root / name).write_text(json.dumps(value, indent=2) + "\n")

files = [{"file": str(p), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
         for p in sorted(Path("supabase/migrations").glob("2026101700*_care_wellbeing*.sql"))]
assert len(files) == 4
local_files = json.loads((root / "migrations.json").read_text())["files"]
assert [f["sha256"] for f in files] == [f["sha256"] for f in local_files]
save("cloud-after.json", after)
save("cloud-schema.json", cloud)
save("cloud-files.json", files)
result = {
    "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "project": "mvqonjpsxzrxevtgpgjv",
    "migrations": [m["version"] for m in cloud["migrations"]],
    "matchingLocal": {k: len(cloud[k]) for k in keys if k != "checks"},
    "preExistingTableFingerprintsPreserved": len(before["data"]),
    "unrelatedSchemaAndPermissionsPreserved": True,
    "anonymousDenialsAndStrictContract": cloud["checks"],
    "dispatch": cloud["configuration"],
    "reset": False,
    "remoteFixturesCreated": False,
}
save("cloud-migration.json", result)
print(json.dumps(result, indent=2))
