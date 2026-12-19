# Setup & Private API Helpers

Standard-library Python 3.10+ helpers for base provisioning, family migration, and private try-on uploads. Never store `AIRTABLE_TOKEN` or personal photos in this repo or paste them in chat.

## 1. Base provisioning (`build_base.py`)

```bash
export AIRTABLE_TOKEN=...   # scopes: schema.bases:read, schema.bases:write, data.records:write
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Family - Wardrobe" --dry-run
python3 setup/build_base.py --workspace wspXXXXXXXXXXXXXX --name "Family - Wardrobe"
# Existing v4 base (additive only):
python3 setup/build_base.py --base appXXXXXXXXXXXXXX --interface-published
```

## 2. Direct try-on attachment upload (`upload_tryon.py`)

Single-look direct Airtable attachment uploader for `jobs/07-generate-on-person-images.md`. Accepts a live look (`v2` signature) or a shopping look (`v3` signature, picks visible and with photos). Supports **one attachment only** (for two-image warm-layer looks, use a private route that uploads and verifies the complete ordered set; do not run this helper twice).

One-time setup:
1. Create a personal access token at https://airtable.com/create/tokens with scopes `data.records:read`, `data.records:write`, `schema.bases:read`, limited to the intended wardrobe base(s).
2. Set `AIRTABLE_TOKEN` via the execution environment's secret manager.
3. Read-only preflight (proves read access, schema, and reference attachment count—not write permission):
   ```bash
   python3 setup/upload_tryon.py --base BASE_ID --user USER_RECORD_ID --check
   ```
4. Upload one quality-approved look (max 5 MB PNG/JPEG in private local scratch; pass `--refresh` only when replacing a valid image):
   ```bash
   python3 setup/upload_tryon.py --base BASE_ID --user USER_RECORD_ID \
     --record REC_ID --signature SIG --occasion OCCASION \
     --reference-id ATT1 --reference-id ATT2 --reference-id ATT3 \
     --agent AGENT_ID --image /private/tryon.png --quality-and-rules-reviewed
   ```
   Verify the first look's carousel in the signed-in interface before repeating. On any failed/uncertain write or concurrency error, re-read the record before retrying.

## 3. Tests

```bash
python3 -m unittest discover -s setup -p "test_*.py"
```
