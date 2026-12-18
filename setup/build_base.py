#!/usr/bin/env python3
"""Build (or top up) a wardrobe base from schema/wardrobe-base.schema.json.

Usage:
  AIRTABLE_TOKEN=... python3 setup/build_base.py --workspace wspXXXX --name "Kid - Wardrobe"
  AIRTABLE_TOKEN=... python3 setup/build_base.py --base appXXXX      # add what's missing only
  python3 setup/build_base.py --workspace wspXXXX --name X --dry-run  # print the plan, call nothing

The token needs the scopes schema.bases:read, schema.bases:write and
data.records:write, and access to the workspace or base. It is read from the
environment only; never put it in a file or in this repo.

What it does:
  1. Creates the base (with --workspace) or reads it (with --base).
  2. Creates every table and field in the schema that the base doesn't have,
     matched by name. It never renames, retypes or deletes anything.
  3. Adds link fields in a second pass, once every table exists.
  4. Seeds missing framework Terms and Config keys; never overwrites user settings.
  5. Sets Config schema_version to the schema's version, and lists tables and
     fields the base has but the schema doesn't (to ask about, never deleted).
  6. Prints the fields marked "manual" (types the API can't create) and the
     interface steps (interface/outfits-v2-spec.md), which are done by hand.
Standard library only.
"""
import argparse, json, os, sys, time, urllib.request, urllib.error
from urllib.parse import urlencode

API = "https://api.airtable.com/v0"
HERE = os.path.dirname(os.path.abspath(__file__))
SCHEMA = os.path.join(HERE, "..", "schema", "wardrobe-base.schema.json")
COLORS = ["blueLight2", "cyanLight2", "tealLight2", "greenLight2", "yellowLight2",
          "orangeLight2", "redLight2", "pinkLight2", "purpleLight2", "grayLight2"]


def missing_select_choices(existing, wanted):
    """Choice names the schema wants that the field does not already have."""
    have = {c.get("name") for c in existing if c.get("name")}
    return [name for name in wanted if name not in have]


def merged_select_choices(existing, wanted, colors=COLORS):
    """Append missing choices. None when there is nothing to add, or when an
    existing choice has no id (sending that update would drop options)."""
    missing = missing_select_choices(existing, wanted)
    if not missing or not existing or any("id" not in c or not c.get("name") for c in existing):
        return None
    merged = []
    for c in existing:
        item = {"id": c["id"], "name": c["name"]}
        if c.get("color"):
            item["color"] = c["color"]
        merged.append(item)
    start = len(merged)
    for i, name in enumerate(missing):
        merged.append({"name": name, "color": colors[(start + i) % len(colors)]})
    return merged


class Api:
    def __init__(self, token, dry):
        self.token, self.dry = token, dry

    def call(self, method, path, body=None):
        if self.dry and method != "GET":
            print(f"  [dry-run] {method} {path}")
            return {}
        req = urllib.request.Request(API + path, method=method,
                                     data=json.dumps(body).encode() if body is not None else None,
                                     headers={"Authorization": f"Bearer {self.token}",
                                              "Content-Type": "application/json"})
        for attempt in range(5):
            try:
                with urllib.request.urlopen(req) as r:
                    time.sleep(0.25)  # stay under 5 requests a second
                    return json.loads(r.read() or b"{}")
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    time.sleep(30)
                    continue
                sys.exit(f"Airtable said {e.code} on {method} {path}: {e.read().decode()[:500]}")
        sys.exit("Airtable kept rate-limiting; try again later.")


def field_body(f):
    """Airtable field JSON for a schema field. Returns None for manual fields."""
    if f.get("manual"):
        return None
    t, body = f["type"], {"name": f["name"], "type": f["type"]}
    if f.get("description"):
        body["description"] = f["description"][:20000]
    if t in ("singleSelect", "multipleSelects"):
        body["options"] = {"choices": [{"name": c, "color": COLORS[i % len(COLORS)]}
                                       for i, c in enumerate(f["choices"])]}
    elif t == "checkbox":
        body["options"] = {"icon": "check", "color": "greenBright"}
    elif t == "date":
        body["options"] = {"dateFormat": {"name": "iso"}}
    elif t in ("number", "currency"):
        body["options"] = f.get("options", {"precision": 0})
    elif t == "multipleRecordLinks":
        body["options"] = {"linkedTableId": None}  # filled in pass 2
    return body


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--workspace", help="workspace id (wsp...) to create a new base in")
    ap.add_argument("--name", help="name of the new base")
    ap.add_argument("--base", help="existing base id (app...): add what's missing only")
    ap.add_argument("--dry-run", action="store_true", help="print the plan; change nothing")
    ap.add_argument("--no-seed", action="store_true", help="skip seeding the Terms table")
    ap.add_argument("--interface-published", action="store_true", help="existing shared base only: advance schema_version after verifying the updated interface is published")
    a = ap.parse_args()
    if not a.base and not (a.workspace and a.name):
        ap.error("give --base, or --workspace and --name")

    schema = json.load(open(SCHEMA))
    changes = open(os.path.join(os.path.dirname(SCHEMA), "CHANGES.md")).read()
    if f"Current version: {schema['version']}" not in changes:
        sys.exit("schema/CHANGES.md and the schema disagree on the version; fix one first.")
    tables = schema["tables"]
    token = os.environ.get("AIRTABLE_TOKEN", "")
    if not token and not a.dry_run:
        sys.exit("Set AIRTABLE_TOKEN in the environment (a personal access token).")
    api = Api(token, a.dry_run)

    # 1. base
    existing = {}
    if a.base:
        base_id = a.base
        if token:
            for t in api.call("GET", f"/meta/bases/{base_id}/tables")["tables"]:
                existing[t["name"]] = {"id": t["id"], "fields": {f["name"]: f for f in t["fields"]}}
        if token and "Users" not in existing:
            sys.exit("Refusing in-place upgrade: create a fresh v4 staging base and migrate.")
        print(f"Base {base_id}: {len(existing)} tables found.")
    else:
        first = tables[0]
        primary = field_body(first["fields"][0])
        print(f"Creating base '{a.name}' with table '{first['name']}'")
        res = api.call("POST", "/meta/bases", {"name": a.name, "workspaceId": a.workspace,
                                                "tables": [{"name": first["name"], "description": first.get("description", ""),
                                                            "fields": [primary]}]})
        base_id = res.get("id", "appDRYRUN")
        for t in res.get("tables", []):
            existing[t["name"]] = {"id": t["id"], "fields": {f["name"]: f for f in t["fields"]}}

    # 2. tables and plain fields
    manual = []
    manual_choices = []
    for t in tables:
        plain = [f for f in t["fields"] if f["type"] != "multipleRecordLinks"]
        if t["name"] not in existing:
            body = [field_body(plain[0])] + [b for b in map(field_body, plain[1:]) if b]
            print(f"+ table {t['name']} ({len(body)} fields)")
            res = api.call("POST", f"/meta/bases/{base_id}/tables",
                           {"name": t["name"], "description": t.get("description", ""), "fields": body})
            existing[t["name"]] = {"id": res.get("id", "tblDRYRUN"),
                                   "fields": {f["name"]: f for f in res.get("fields", body)}}
        else:
            have = existing[t["name"]]["fields"]
            for f in plain:
                if f["name"] in have:
                    current = have[f["name"]]
                    if current.get("type") not in (None, f["type"]):
                        print(f"! {t['name']}.{f['name']} is {current['type']}, schema says {f['type']}. Left as is.")
                    elif f["type"] in ("singleSelect", "multipleSelects") and not f.get("person_defined") and f.get("choices"):
                        existing_choices = (current.get("options") or {}).get("choices") or []
                        missing = missing_select_choices(existing_choices, f["choices"])
                        merged = merged_select_choices(existing_choices, f["choices"])
                        if merged and current.get("id"):
                            print(f"+ choice {t['name']}.{f['name']}: {', '.join(missing)}")
                            api.call("PATCH", f"/meta/bases/{base_id}/tables/{existing[t['name']]['id']}/fields/{current['id']}",
                                     {"options": {"choices": merged}})
                        elif missing:
                            manual_choices.append((t["name"], f["name"], missing))
                    continue
                b = field_body(f)
                if b:
                    print(f"+ field {t['name']}.{f['name']}")
                    api.call("POST", f"/meta/bases/{base_id}/tables/{existing[t['name']]['id']}/fields", b)
                    have[f["name"]] = b
        manual += [(t["name"], f) for f in t["fields"] if f.get("manual") and f["name"] not in existing[t["name"]]["fields"]]

    # 3. link fields (Airtable creates the inverse field on the other table)
    for t in tables:
        have = existing[t["name"]]["fields"]
        for f in t["fields"]:
            if f["type"] != "multipleRecordLinks" or f["name"] in have:
                continue
            target = existing[f["links_to"]]["id"]
            b = field_body(f)
            b["options"] = {"linkedTableId": target}
            print(f"+ link {t['name']}.{f['name']} -> {f['links_to']}")
            res = api.call("POST", f"/meta/bases/{base_id}/tables/{existing[t['name']]['id']}/fields", b)
            have[f["name"]] = b
            inv = f.get("inverse_name")
            inv_id = res.get("options", {}).get("inverseLinkFieldId")
            if inv and inv_id:
                api.call("PATCH", f"/meta/bases/{base_id}/tables/{target}/fields/{inv_id}", {"name": inv})
                existing[f["links_to"]]["fields"][inv] = {"type": "multipleRecordLinks"}

    # 4. seed Terms
    if not a.no_seed and "Terms" in existing:
        have_terms = set()
        if token and not base_id.endswith("DRYRUN"):
            offset = None
            while True:
                q = f"/{base_id}/{existing['Terms']['id']}?pageSize=100" + (f"&offset={offset}" if offset else "")
                page = api.call("GET", q)
                for r in page.get("records", []):
                    if not r["fields"].get("Users"):
                        have_terms.add((r["fields"].get("Facet"), r["fields"].get("Term")))
                offset = page.get("offset")
                if not offset:
                    break
        new = [dict(t, **{"Scoped key":json.dumps([[],t["Facet"],t["Term"]],ensure_ascii=False,separators=(",",":"))}) for t in schema["seed"]["Terms"] if (t["Facet"], t["Term"]) not in have_terms]
        print(f"+ {len(new)} terms")
        for i in range(0, len(new), 10):
            api.call("POST", f"/{base_id}/{existing['Terms']['id']}",
                     {"records": [{"fields": t} for t in new[i:i + 10]], "typecast": True})

    # 5. record the schema version; list what the schema no longer has
    if "Config" in existing and token and not base_id.endswith("DRYRUN"):
        cfg = existing["Config"]["id"]
        rows = []
        offset = None
        while True:
            q = f"/{base_id}/{cfg}?pageSize=100" + (f"&offset={offset}" if offset else "")
            page = api.call("GET", q)
            rows.extend(page.get("records", []))
            offset = page.get("offset")
            if not offset:
                break
        have_keys = {r["fields"].get("Key") for r in rows}
        missing_config = [r for r in schema["seed"].get("Config", []) if r["Key"] not in have_keys]
        if missing_config:
            api.call("POST", f"/{base_id}/{cfg}", {"records": [{"fields": r} for r in missing_config]})
        versions = [r for r in rows if r["fields"].get("Key") == "schema_version" and not r["fields"].get("Users")]
        if len(versions)>1: sys.exit("Ambiguous global schema_version.")
        row = versions[0] if versions else None
        fields = {"Key": "schema_version", "Value": schema["version"], "Scoped key":json.dumps([[],"schema_version"],separators=(",",":"))}
        if a.base and a.interface_published and tuple(map(int, schema["version"].split("."))) >= (4, 2):
            # Additive setup does not perform a person's scoped weather migration.
            # Refuse version advancement while old active terms or tags remain.
            for name in ("Terms", "Rules", "Dressing Scenarios"):
                offset = None
                while True:
                    q = f"/{base_id}/{existing[name]['id']}?pageSize=100" + (f"&offset={offset}" if offset else "")
                    page = api.call("GET", q)
                    for record in page.get("records", []):
                        f = record["fields"]
                        if name == "Terms":
                            invalid = f.get("Facet") == "Weather band" and f.get("Term") in ("Pleasant", "Cool") and (not f.get("Retired") or f.get("Maps to") != "Cold")
                        else:
                            invalid = bool(set(f.get("Weather bands", [])) & {"Pleasant", "Cool"})
                        if invalid:
                            sys.exit("4.2 weather migration incomplete; follow schema/CHANGES.md before advancing schema_version.")
                    offset = page.get("offset")
                    if not offset:
                        break
        if a.base and a.interface_published and tuple(map(int, schema["version"].split("."))) >= (4, 3):
            offset = None
            while True:
                q = f"/{base_id}/{existing['Gaps']['id']}?pageSize=100" + (f"&offset={offset}" if offset else "")
                page = api.call("GET", q)
                for record in page.get("records", []):
                    f = record["fields"]
                    if len(f.get("Users", [])) != 1 or f.get("Insight status") not in ("Open", "Accepted", "Rejected", "Closed"):
                        sys.exit("4.3 Insights migration incomplete; follow schema/CHANGES.md.")
                offset = page.get("offset")
                if not offset:
                    break
        if a.base and a.interface_published and tuple(map(int, schema["version"].split("."))) >= (4, 9):
            canonical = set(next(f["choices"] for t in tables if t["name"] == "My Wardrobe" for f in t["fields"] if f["name"] == "Category"))
            metadata = api.call("GET", f"/meta/bases/{base_id}/tables")
            wardrobe = next(t for t in metadata["tables"] if t["name"] == "My Wardrobe")
            choices = next(f["options"]["choices"] for f in wardrobe["fields"] if f["name"] == "Category")
            if len(choices) != len(canonical) or {c["name"] for c in choices} != canonical:
                sys.exit("4.9 Category dropdown not canonical; follow schema/CHANGES.md.")
            for name in ("My Wardrobe", "Shopping Shortlist", "Gaps", "Sizes", "Budget Rules"):
                offset = None
                while True:
                    q = f"/{base_id}/{existing[name]['id']}?pageSize=100" + (f"&offset={offset}" if offset else "")
                    page = api.call("GET", q)
                    for record in page.get("records", []):
                        category = record["fields"].get("Category")
                        if category and category not in canonical:
                            sys.exit(f"4.9 noncanonical Category in {name}: {record['id']}.")
                    offset = page.get("offset")
                    if not offset:
                        break
            mirrors = [r for r in rows if r["fields"].get("Key") == "repo_version" and not r["fields"].get("Users")]
            if len(mirrors) > 1:
                sys.exit("Ambiguous global repo_version.")
        if not a.base or a.interface_published:
            if row:
                updates = [{"id": row["id"], "fields": fields}]
                if a.base and a.interface_published and tuple(map(int, schema["version"].split("."))) >= (4, 9):
                    updates += [{"id": r["id"], "fields": {"Value": schema["version"]}} for r in mirrors]
                api.call("PATCH", f"/{base_id}/{cfg}", {"records": updates})
            else:
                api.call("POST", f"/{base_id}/{cfg}", {"records": [{"fields": fields}]})
    if a.base and not a.interface_published:
        print("Existing base: schema_version unchanged until interface is verified; rerun with --interface-published.")
    else:
        print(f"Config schema_version = {schema['version']}")
    names = {t["name"]: {f["name"] for f in t["fields"]} | {f.get("inverse_name") for f in t["fields"]} for t in tables}
    inverse = {f.get("inverse_name") for t in tables for f in t["fields"]}
    for tname, t in existing.items():
        if tname not in names:
            print(f"? table {tname} is not in the schema (ask before deleting)")
            continue
        for fname in t["fields"]:
            if fname not in names[tname] and fname not in inverse:
                print(f"? field {tname}.{fname} is not in the schema (ask before deleting)")

    # 6. what's left by hand
    print("\nDone with the API part. By hand:")
    for tname, f in manual:
        print(f"  - {tname}: add field '{f['name']}' ({f['type']}). {f.get('description', '')}")
    for tname, fname, missing in manual_choices:
        print(f"  - {tname}.{fname}: add select choice(s) {', '.join(missing)}.")
    print("  - Person-defined choices (Occasion, Scenario preference): set them to the")
    print("    person's own terms in Terms, then in each select field.")
    print("  - Interface: follow interface/outfits-v2-spec.md (custom element on Outfits).")
    print(f"\nBase id: {base_id}. Give an agent this id and the repo; it starts at START_HERE.md.")


if __name__ == "__main__":
    main()
