#!/usr/bin/env python3
"""Idempotent Airtable attachments -> Cloudflare R2 private media migration.

Fresh-fetches current (non-expired) Airtable attachment URLs by attachment ID,
uploads each binary to private Cloudflare R2 under a tenant-scoped object key:
  {household_id}/{entity_type}/{entity_id}/{airtable_attachment_id}{ext}
and updates Neon Postgres media_assets.storage_url to that durable R2 key.

Usage:
  AIRTABLE_TOKEN=... R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
    DATABASE_URL=... python3 setup/migrate_media_to_r2.py --base appXXXX --apply
"""
import argparse
import concurrent.futures
import json
import mimetypes
import os
import sys
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from _airtable import API, call_json, fetch_all  # noqa: E402

MIME_EXT = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "image/heif": ".heif",
    "image/gif": ".gif",
}


def fetch_fresh_attachment_urls(token, base_id):
    """Map airtable_attachment_id -> (fresh_url, mime_type) across all attachment fields."""
    targets = [
        ("My Wardrobe", "Photos"),
        ("Shopping Shortlist", "Images"),
        ("Outfits", "On-person image"),
        ("Config", "Reference photos"),
    ]
    meta = {t["name"]: t for t in call_json(token, f"{API}/meta/bases/{base_id}/tables")["tables"]}
    urls = {}
    for tname, fname in targets:
        if tname not in meta:
            continue
        existing = {f["name"] for f in meta[tname]["fields"]}
        if fname not in existing:
            continue
        rows = fetch_all(token, f"{API}/{base_id}/{meta[tname]['id']}", params=[("fields[]", fname)], retry_429=True)
        for r in rows:
            for att in r.get("fields", {}).get(fname) or []:
                aid = att.get("id")
                url = att.get("url")
                if aid and url:
                    urls[aid] = (url, att.get("type") or "image/jpeg")
    return urls


def ext_for_mime(mime):
    m = str(mime or "").split(";")[0].strip().lower()
    if m in MIME_EXT:
        return MIME_EXT[m]
    return mimetypes.guess_extension(m) or ".bin"


def make_r2_client():
    try:
        import boto3
        from botocore.config import Config
    except ImportError:
        sys.exit("Install boto3 (`pip install boto3`) to upload media to Cloudflare R2.")
    acct = os.environ.get("R2_ACCOUNT_ID", "").strip()
    key = os.environ.get("R2_ACCESS_KEY_ID", "").strip()
    sec = os.environ.get("R2_SECRET_ACCESS_KEY", "").strip()
    if not (acct and key and sec):
        sys.exit("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY.")
    return boto3.client(
        "s3",
        endpoint_url=f"https://{acct}.r2.cloudflarestorage.com",
        aws_access_key_id=key,
        aws_secret_access_key=sec,
        region_name="auto",
        config=Config(signature_version="s3v4"),
    )


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", required=True, help="Airtable base ID (app...)")
    ap.add_argument("--bucket", default=os.environ.get("R2_BUCKET_NAME", "shopforme-media"))
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--apply", action="store_true")
    args = ap.parse_args()
    if not args.dry_run and not args.apply:
        ap.error("specify --dry-run or --apply")

    try:
        import psycopg
    except ImportError:
        sys.exit("Install psycopg (`pip install psycopg[binary]`) to update Neon media_assets.")

    token = os.environ.get("AIRTABLE_TOKEN", "")
    db_url = os.environ.get("DATABASE_URL", "")
    if not token or not db_url:
        sys.exit("Set AIRTABLE_TOKEN and DATABASE_URL.")

    with psycopg.connect(db_url) as conn:
        with conn.cursor() as cur:
            cur.execute("""
                SELECT id, household_id, entity_type, entity_id, storage_url, mime_type, airtable_attachment_id
                FROM media_assets
                WHERE storage_url LIKE 'https://%' OR storage_url LIKE 'http://%'
                ORDER BY entity_type, entity_id, sort_order
            """)
            pending = cur.fetchall()

    print(f"Pending media_assets with external URLs: {len(pending)}")
    if not pending:
        print("All media_assets already point to durable R2 object keys.")
        return

    fresh = fetch_fresh_attachment_urls(token, args.base)
    print(f"Fresh Airtable attachment URLs fetched: {len(fresh)}")

    if args.dry_run:
        matched = sum(1 for row in pending if row[6] in fresh)
        print(json.dumps({"pending": len(pending), "fresh_matched": matched, "missing": len(pending) - matched}, indent=2))
        return

    s3 = make_r2_client()
    from botocore.exceptions import ClientError

    def upload_one(row):
        mid, hh_id, etype, eid, old_url, mime, aid = row
        fresh_entry = fresh.get(aid)
        src_url = fresh_entry[0] if fresh_entry else old_url
        actual_mime = (fresh_entry[1] if fresh_entry else mime) or "image/jpeg"
        ext = ext_for_mime(actual_mime)
        obj_key = f"{hh_id}/{etype}/{eid}/{aid or mid}{ext}"

        # Skip upload if object already exists in R2
        exists = False
        try:
            s3.head_object(Bucket=args.bucket, Key=obj_key)
            exists = True
        except ClientError:
            pass

        byte_len = 0
        if not exists:
            req = urllib.request.Request(src_url, headers={"User-Agent": "shopforme-etl/1.0"})
            with urllib.request.urlopen(req, timeout=60) as resp:
                data = resp.read()
                byte_len = len(data)
            s3.put_object(
                Bucket=args.bucket,
                Key=obj_key,
                Body=data,
                ContentType=actual_mime,
                CacheControl="private, max-age=31536000, immutable",
            )
        return (mid, obj_key, actual_mime, byte_len, exists)

    uploaded, skipped_r2, failed = 0, 0, []
    total_bytes = 0
    updates = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as pool:
        futs = {pool.submit(upload_one, row): row for row in pending}
        for fut in concurrent.futures.as_completed(futs):
            row = futs[fut]
            try:
                mid, obj_key, actual_mime, nbytes, existed = fut.result()
                updates.append((obj_key, actual_mime, mid))
                total_bytes += nbytes
                if existed:
                    skipped_r2 += 1
                else:
                    uploaded += 1
            except Exception as exc:
                failed.append({"media_id": str(row[0]), "attachment_id": row[6], "error": str(exc)[:200]})

    if updates:
        with psycopg.connect(db_url) as conn:
            with conn.cursor() as cur:
                cur.executemany(
                    "UPDATE media_assets SET storage_url = %s, thumbnail_url = NULL, mime_type = %s WHERE id = %s",
                    updates,
                )
            conn.commit()

    print(json.dumps({
        "bucket": args.bucket,
        "uploaded_new": uploaded,
        "already_in_r2": skipped_r2,
        "db_rows_updated": len(updates),
        "bytes_uploaded": total_bytes,
        "mb_uploaded": round(total_bytes / (1024 * 1024), 2),
        "failed_count": len(failed),
        "failed_sample": failed[:5],
    }, indent=2))
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
