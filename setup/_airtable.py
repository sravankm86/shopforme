"""Shared stdlib Airtable REST client for setup scripts (no external deps)."""
import json
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://api.airtable.com/v0"
CONTENT = "https://content.airtable.com/v0"
_last_request = 0.0


class AirtableError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


class NoRedirect(HTTPRedirectHandler):
    """Never forward Authorization header across redirects."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def call_json(token, url, method="GET", body=None, *, timeout=60, retry_429=False):
    global _last_request
    data = None if body is None else json.dumps(body).encode()
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    opener = build_opener(NoRedirect())
    attempts = 5 if retry_429 else 1
    for _ in range(attempts):
        time.sleep(max(0.0, 0.24 - (time.monotonic() - _last_request)))
        _last_request = time.monotonic()
        req = Request(url, data=data, method=method, headers=headers)
        try:
            with opener.open(req, timeout=timeout) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else {}
        except HTTPError as e:
            if retry_429 and e.code == 429:
                time.sleep(30)
                continue
            detail = ""
            try:
                detail = e.read().decode("utf-8", "replace")[:500]
            except OSError:
                pass
            raise AirtableError(f"Airtable HTTP {e.code} ({method})", status=e.code) from (
                None if not detail else Exception(detail)
            )
        except (URLError, TimeoutError, ValueError):
            raise AirtableError(f"Airtable {method} could not be verified") from None
    raise AirtableError("Airtable rate-limited after retries", status=429)


def fetch_all(token, table_url, *, params=None, retry_429=False):
    rows, offset = [], None
    base_params = list(params.items()) if isinstance(params, dict) else list(params or [])
    while True:
        q = list(base_params) + [("pageSize", 100)]
        if offset:
            q.append(("offset", offset))
        page = call_json(token, f"{table_url}?{urlencode(q)}", retry_429=retry_429)
        rows.extend(page.get("records", []))
        offset = page.get("offset")
        if not offset:
            return rows
