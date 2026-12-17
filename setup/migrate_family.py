#!/usr/bin/env python3
"""Staging-only, per-person two-pass Airtable migration. Python 3.10+, stdlib.

Read-only default: --source app... --target app... --user rec... (inactive).
Apply requires --apply and --confirm-target identical to target. Use freshly
built v4 staging with inactive Users rows; no source mutations, no record deletes.
Token from private environment only; never log private data or attachment URLs.
Run one source/user at a time. Existing Migration keys are refused: if a run
fails, audit staging before a retry (do not blindly duplicate or overwrite).
"""
import argparse, json, os, sys, time
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.parse import urlencode, quote
from urllib.error import HTTPError

API = "https://api.airtable.com/v0"
SCHEMA = Path(__file__).resolve().parents[1] / "schema/wardrobe-base.schema.json"
ROLES = ("Wardrobe Items", "Warm layer", "Insulation")
DERIVED = {"Look"}
SYSTEM = {"schema_version", "repo_version"}
LEGACY = {("My Wardrobe", "Purchase Date"): "Legacy Purchase Date",
          ("Shopping Shortlist", "Price"): "Legacy Price",
          ("Shopping Shortlist", "Last Checked"): "Legacy Last Checked"}

def key(users, primary, facet=None):
    return json.dumps([sorted(users), *([facet] if facet is not None else []), primary],
                      ensure_ascii=False, separators=(",", ":"))

def signature(fields):
    return "v1:" + json.dumps([sorted(set(fields.get(r, []))) for r in ROLES], separators=(",", ":"))

def attachment_meta(values):
    return [(a.get("filename"), a.get("size"), a.get("type")) for a in values]

def counts(records):
    ff = [r["fields"] for r in records]
    return {"total":len(ff),"live":sum(not (f.get("Reject") or f.get("Retired") or f.get("Shopping picks")) for f in ff),
            "locked":sum(bool(f.get("Locked")) for f in ff),"rejected":sum(bool(f.get("Reject")) for f in ff),
            "retired":sum(bool(f.get("Retired")) for f in ff)}

class APIError(Exception): pass

class Airtable:
    def __init__(self, token): self.token = token
    def call(self, verb, path, payload=None):
        time.sleep(.24)
        req = Request(API+path, method=verb, headers={"Authorization":"Bearer "+self.token,"Content-Type":"application/json"},
                      data=json.dumps(payload).encode() if payload is not None else None)
        try:
            with urlopen(req, timeout=60) as res: return json.load(res)
        except HTTPError as exc:
            raise APIError(f"{verb} returned HTTP {exc.code}; inspect staging before retry") from None
    def tables(self, base):
        return {t["name"]:t for t in self.call("GET",f"/meta/bases/{base}/tables")["tables"]}
    def rows(self, base, table):
        out=[]; offset=None
        while True:
            query={"pageSize":100}
            if offset: query["offset"]=offset
            page=self.call("GET",f"/{base}/{table}?"+urlencode(query))
            out.extend(page["records"]);offset=page.get("offset")
            if not offset:return out
    def write(self,verb,base,table,records):
        for i in range(0,len(records),10):
            yield from self.call(verb,f"/{base}/{table}",{"records":records[i:i+10]})["records"]

def prepare(schema, source, dest, rows, source_id, user_id, user_key):
    """Pure preflight: no writes; exhaustively check names, forward links, media."""
    records={r["id"]:(table,r) for table,rs in rows.items() for r in rs}
    by_schema={t["name"]:t for t in schema["tables"]}
    result={}; issues=[]
    for table, rs in rows.items():
        if table not in by_schema or table not in dest: raise ValueError("Missing target table")
        spec=by_schema[table]; d={f["name"]:f for f in dest[table]["fields"]}
        ss={f["name"]:f for f in source[table]["fields"]}; primary=spec["fields"][0]["name"]
        links={f["name"]:f["links_to"] for f in spec["fields"] if f["type"]=="multipleRecordLinks" and f["name"]!="Users"}
        result[table]=[]
        for r in rs:
            f=r["fields"]; values={}; pending={}; expected_attachments={}
            name=f.get(primary,"")
            if table=="Config" and name in SYSTEM: name="legacy."+name
            for n,v in f.items():
                if n in links:
                    for rid in v:
                        if rid not in records or records[rid][0]!=links[n]: raise ValueError(f"Unresolved {table}.{n} link")
                    pending[n]=v; continue
                st=ss.get(n,{}).get("type")
                if st in ("multipleRecordLinks","multipleLookupValues","lookup","formula","rollup","count") or n in DERIVED: continue
                if n=="On-person image signature": continue
                if n not in d: raise ValueError(f"Unmapped source field {table}.{n}")
                if n==primary:v=name
                if st=="multipleAttachments":
                    if not all(a.get("url","").startswith("https://") and a.get("filename") for a in v): raise ValueError(f"Missing attachment URL {table}.{n}")
                    expected_attachments[n]=attachment_meta(v)
                    v=[{"url":a["url"],"filename":a["filename"]} for a in v]
                if st=="singleLineText" and d[n]["type"] in ("date","currency","number"):
                    raw=v; legacy=LEGACY.get((table,n))
                    if not legacy or legacy not in d: raise ValueError(f"No preservation field {table}.{n}")
                    values[legacy]=raw
                    try:
                        v=date.fromisoformat(raw).isoformat() if d[n]["type"]=="date" else float(raw.replace("$","").replace(",","").strip())
                    except (ValueError,AttributeError):
                        issues.append(f"Unconverted legacy {table}.{n}");continue
                values[n]=v
            values.update({"Users":[user_id],"Scoped key":key([user_key],name,f.get("Facet") if table=="Terms" else None),
                           "Migration key":f"{source_id}/{source[table]['id']}/{r['id']}"})
            result[table].append((r,values,pending,expected_attachments))
    return result,issues

def validate(source_rows, plan, actual, mapping):
    failures=[]; summaries={}
    for table, items in plan.items():
        actual_by_id={r["id"]:r["fields"] for r in actual[table]}
        expected_ids={mapping[r["id"]] for r,_,_,_ in items}
        if len(items)!=len(actual_by_id) or set(actual_by_id)!=expected_ids: failures.append(f"{table}: record count/ID mismatch")
        nmedia=0; nlinks=0
        for r,v,links,media in items:
            found=actual_by_id.get(mapping[r["id"]],{})
            for n,value in v.items():
                if n in media: continue
                if found.get(n,False if isinstance(value,bool) else None)!=value: failures.append(f"{table}.{n}: copied value mismatch")
            for n,ids in links.items():
                nlinks+=len(ids)
                if found.get(n,[])!=[mapping[x] for x in ids]: failures.append(f"{table}.{n}: link mismatch")
            for n,meta in media.items():
                nmedia+=len(meta)
                if attachment_meta(found.get(n,[]))!=meta: failures.append(f"{table}.{n}: attachment metadata mismatch")
            if table=="Outfits":
                original=r["fields"]
                old=original.get("On-person image signature")
                expected=signature({n:[mapping[x] for x in original.get(n,[])] for n in ROLES}) if old and old==signature(original) else old
                if found.get("On-person image signature")!=expected: failures.append("Outfits: try-on signature mismatch")
        summaries[table]={"source":len(items),"destination":len(actual_by_id),"attachments":nmedia,"forward_links":nlinks}
    if counts(source_rows["Outfits"])!=counts(actual["Outfits"]): failures.append("Outfit status counts mismatch")
    return {"tables":summaries,"source_looks":counts(source_rows["Outfits"]),"target_looks":counts(actual["Outfits"]),"failures":failures}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source",required=True);p.add_argument("--target",required=True);p.add_argument("--user",required=True)
    p.add_argument("--apply",action="store_true");p.add_argument("--confirm-target");p.add_argument("--allow-preserved-legacy",action="store_true",help="After reviewing conversion issues, allow original strings preserved in Legacy fields; typed cells stay blank");a=p.parse_args()
    if a.source==a.target: p.error("source and target must differ")
    if a.apply and a.confirm_target!=a.target: p.error("explicit target confirmation required")
    token=os.environ.get("AIRTABLE_TOKEN")
    if not token: p.error("Set AIRTABLE_TOKEN securely in private runtime")
    api=Airtable(token);schema=json.loads(SCHEMA.read_text());source=api.tables(a.source);dest=api.tables(a.target)
    if "Users" in source or "Users" not in dest: raise ValueError("Source must be legacy, target v4")
    users=api.rows(a.target,dest["Users"]["id"]);u=[r for r in users if r["id"]==a.user]
    if len(u)!=1 or u[0]["fields"].get("Active") or not u[0]["fields"].get("User key"):raise ValueError("Need exact inactive staging User")
    rows={t:api.rows(a.source,source[t]["id"]) for t in source}
    plan,issues=prepare(schema,source,dest,rows,a.source,a.user,u[0]["fields"]["User key"])
    print(json.dumps({"mode":"apply" if a.apply else "preflight","source_counts":{t:len(r) for t,r in rows.items()},"looks":counts(rows["Outfits"]),"issues":issues},indent=2))
    if not a.apply:return
    if issues and not a.allow_preserved_legacy:raise ValueError("Review conversion issues before apply; if original strings are to be preserved without conversion, explicitly pass --allow-preserved-legacy")
    for table in plan:
        old=api.rows(a.target,dest[table]["id"])
        if any(a.user in r["fields"].get("Users",[]) for r in old):raise ValueError("Target user has existing rows; audit first")
    # First pass copies scalar fields / signed Airtable attachment URLs into the
    # new family base. No public hosting; do not log URLs or other personal data.
    mapping={}
    for table,items in plan.items():
        created=list(api.write("POST",a.target,dest[table]["id"],[{"fields":v} for _,v,_,_ in items]))
        indexed={r["fields"]["Migration key"]:r["id"] for r in created}
        for src,v,_,_ in items:mapping[src["id"]]=indexed[v["Migration key"]]
    # Only forward links are written; Airtable populates inverse links.
    for table,items in plan.items():
        updates=[]
        for src,_,links,_ in items:
            values={n:[mapping[x] for x in ids] for n,ids in links.items()}
            if table=="Outfits":
                old=src["fields"].get("On-person image signature")
                if old:
                    values["On-person image signature"]=signature(values) if old==signature(src["fields"]) else old
            if values:updates.append({"id":mapping[src["id"]],"fields":values})
        list(api.write("PATCH",a.target,dest[table]["id"],updates))
    # Polling/manual inspection may be necessary for asynchronous attachment ingest.
    actual={t:[r for r in api.rows(a.target,dest[t]["id"]) if a.user in r["fields"].get("Users",[])] for t in plan}
    report=validate(rows,plan,actual,mapping);print(json.dumps(report,indent=2))
    if report["failures"]:raise ValueError("Validation failed; do not cut over")
    print("Metadata validation passed. Independently inspect photos and full UI before activating user.")

if __name__=="__main__":
    try:main()
    except (ValueError,APIError,KeyError,OSError) as exc:
        print(str(exc) if isinstance(exc,(ValueError,APIError)) else "Private API or schema failure; inspect staging",file=sys.stderr);sys.exit(1)
