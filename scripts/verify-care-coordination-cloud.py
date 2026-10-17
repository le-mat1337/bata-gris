"""Compare sanitized Cloud metadata with local definitions and pre-migration hashes."""
import datetime
import hashlib
import json
from pathlib import Path

root = Path("docs/cuidador/evidence/cu-08")
cloud = json.loads(Path("/tmp/cu08-cloud-schema-raw.json").read_text())["rows"][0]["result"]
local = json.loads(Path("/tmp/cu08-local-schema.raw").read_text())
before = json.loads((root / "cloud-before.json").read_text())
after = json.loads(Path("/tmp/cu08-cloud-after-raw.json").read_text())["rows"][0]["snapshot"]
for key in ["functions", "tables", "constraints", "triggers", "contracts", "checks"]:
    assert cloud[key] == local[key], f"Cloud/local mismatch: {key}"
for key in before:
    assert before[key] == after[key], f"Pre-existing state changed: {key}"
assert all(cloud["checks"].values())
assert all(not value for value in cloud["configuration"].values())
assert len(cloud["tables"]) == 3
assert all(t["rls"] and not t["anon"] and not t["authenticated"] and not t["service"] for t in cloud["tables"])
assert [m["version"] for m in cloud["migrations"]] == [f"2026101700{i:02d}" for i in range(8, 13)]

def save(name, value):
    (root / name).write_text(json.dumps(value, indent=2) + "\n")

save("cloud-after.json", after)
save("cloud-schema.json", cloud)
save("cloud-files.json", [{"file": str(p), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
                           for p in sorted(Path("supabase/migrations").glob("2026101700*_care_coordination*.sql"))])
result = {
    "at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
    "project": "mvqonjpsxzrxevtgpgjv",
    "migrations": [m["version"] for m in cloud["migrations"]],
    "matchingLocal": {k: len(cloud[k]) for k in ["functions", "tables", "constraints", "triggers", "contracts"]},
    "preExistingTableFingerprintsPreserved": len(before["data"]),
    "unrelatedSchemaAndPermissionsPreserved": True,
    "anonymousDenialsAndStrictContract": cloud["checks"],
    "dispatch": cloud["configuration"],
    "reset": False,
    "remoteFixturesCreated": False,
}
save("cloud-migration.json", result)
print(json.dumps(result, indent=2))
