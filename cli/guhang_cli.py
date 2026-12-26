#!/usr/bin/env python3
"""guhang public CLI (stdlib only): auth/doctor/query/quote/bars/pack/dataset/sse/skill/webhook.

Exit codes: 0 ok, 1 API error, 2 usage/config error, 3 network error.
Config: ~/.guhang/config.json (token/server); env GUHANG_TOKEN / GUHANG_SERVER override.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

CLI_VERSION = "0.17.0"
DEFAULT_SERVER = "https://guhang123.com"
COMMANDS = [
    "auth", "doctor", "query", "quote", "bars", "screen", "pack", "dataset", "sse",
    "skill", "webhook", "snapshot", "completion",
]
PKG_DIRS = ("scripts", "references", "assets", "examples")
SCRIPT_EXTS = (".py", ".sh", ".bash", ".ps1", ".js", ".mjs", ".ts", ".rb", ".pl",
               ".bat", ".cmd")


class CliError(Exception):
    def __init__(self, message: str, code: str = "error", status: int = 0,
                 hint: str = "", exit_code: int = 1):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status
        self.hint = hint
        self.exit_code = exit_code


def _config_path() -> Path:
    return Path.home() / ".guhang" / "config.json"


def _load_config() -> dict:
    p = _config_path()
    if p.is_file():
        try:
            data = json.loads(p.read_text(encoding="utf-8"))
            return data if isinstance(data, dict) else {}
        except Exception:  # noqa: BLE001
            return {}
    return {}


def _save_config(data: dict) -> None:
    p = _config_path()
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    try:
        os.chmod(p, 0o600)
    except OSError:
        pass


def _server(args) -> str:
    cfg = _load_config()
    return str(getattr(args, "server", None) or os.environ.get("GUHANG_SERVER")
               or cfg.get("server") or DEFAULT_SERVER).rstrip("/")


def _token(args) -> str:
    cfg = _load_config()
    return str(getattr(args, "token", None) or os.environ.get("GUHANG_TOKEN")
               or cfg.get("token") or "").strip()


def _mask(token: str) -> str:
    if not token:
        return "(none)"
    return token[:6] + "***" + token[-4:] if len(token) > 12 else "***"


def _request(args, method: str, path: str, params: dict | None = None,
             body: dict | None = None, raw_body: bytes | None = None,
             content_type: str = "", raw: bool = False, auth: bool = True,
             extra_headers: dict | None = None):
    base = _server(args)
    url = base + path
    qs = {k: v for k, v in (params or {}).items() if v is not None and v != ""}
    if qs:
        url += ("&" if "?" in url else "?") + urllib.parse.urlencode(qs, doseq=True)
    headers = {"Accept": "application/json, application/octet-stream, text/event-stream"}
    if auth:
        tok = _token(args)
        if tok:
            headers["Authorization"] = "Bearer " + tok
    if content_type:
        headers["Content-Type"] = content_type
    if extra_headers:
        headers.update(extra_headers)
    data = raw_body
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
        headers.setdefault("Content-Type", "application/json")
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            content = resp.read()
            if raw:
                return resp.status, content, dict(resp.headers)
            if content_type and resp.headers.get("content-type", "").startswith("application/zip"):
                return resp.status, content, dict(resp.headers)
            text = content.decode("utf-8", "replace")
            try:
                return resp.status, json.loads(text), dict(resp.headers)
            except ValueError:
                return resp.status, text, dict(resp.headers)
    except urllib.error.HTTPError as exc:
        payload = exc.read()
        try:
            data = json.loads(payload.decode("utf-8", "replace"))
            msg = data.get("error") or data.get("message") or str(exc.code)
            hint = data.get("hint") or ""
            code = data.get("code") or "http_error"
            rid = data.get("request_id") or ""
        except Exception:  # noqa: BLE001
            msg, hint, code, rid = payload.decode("utf-8", "replace")[:300], "", "http_error", ""
        suffix = f" [request_id={rid}]" if rid else ""
        raise CliError(f"{exc.code} {msg}{suffix}", code=code, status=exc.code,
                       hint=str(hint), exit_code=1) from None
    except urllib.error.URLError as exc:
        raise CliError(f"network error: {exc.reason}", code="network_error",
                       exit_code=3) from None


def _emit(args, data) -> None:
    if getattr(args, "json", False):
        print(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    else:
        print(json.dumps(data, ensure_ascii=False, indent=2))


def cmd_auth(args) -> int:
    cfg = _load_config()
    if args.auth_cmd == "set":
        tok = (args.token or os.environ.get("GUHANG_TOKEN") or "").strip()
        if not tok:
            raise CliError("token is required (--token or GUHANG_TOKEN)", "usage", exit_code=2)
        cfg["token"] = tok
        if args.server:
            cfg["server"] = args.server.rstrip("/")
        _save_config(cfg)
        _emit(args, {"ok": True, "config": str(_config_path()), "server": _server(args),
                     "token": _mask(tok)})
        return 0
    if args.auth_cmd == "clear":
        cfg.pop("token", None)
        _save_config(cfg)
        _emit(args, {"ok": True, "cleared": True})
        return 0
    _emit(args, {"ok": True, "config": str(_config_path()), "server": _server(args),
                 "token": _mask(_token(args)), "env_token": bool(os.environ.get("GUHANG_TOKEN"))})
    return 0


def cmd_doctor(args) -> int:
    _, sc, _ = _request(args, "GET", "/v1/meta/selfcheck")
    try:
        _, usage, _ = _request(args, "GET", "/v1/me/usage")
    except CliError as exc:
        usage = {"error": exc.message}
    ok = bool(isinstance(sc, dict) and sc.get("ok") is not False)
    out = {"ok": ok, "server": _server(args), "selfcheck": sc, "usage": usage}
    _emit(args, out)
    return 0 if ok else 1


def cmd_query(args) -> int:
    params = {
        "table": args.table, "date": args.date, "code": args.code, "codes": args.codes,
        "start_date": args.start_date, "end_date": args.end_date, "filter": args.filter,
        "fields": args.fields, "limit": args.limit, "offset": args.offset,
        "cursor": args.cursor,
    }
    _, data, _ = _request(args, "GET", "/v1/query/market", params)
    _emit(args, data)
    return 0


def cmd_quote(args) -> int:
    _, data, _ = _request(args, "GET", "/v1/quote", {"symbols": args.symbols})
    _emit(args, data)
    return 0


def cmd_bars(args) -> int:
    params = {"symbol": args.symbol, "mins": args.mins, "date": args.date,
              "limit": args.limit, "include_auction": str(args.include_auction).lower()}
    _, data, _ = _request(args, "GET", "/v1/bars", params)
    _emit(args, data)
    return 0


def cmd_screen(args) -> int:
    params = {
        "date": args.date, "board": args.board,
        "exclude_st": str(args.exclude_st).lower(), "filter": args.filter,
        "sort": args.sort, "order": args.order, "limit": args.limit,
        "offset": args.offset, "fields": args.fields,
    }
    _, data, _ = _request(args, "GET", "/v1/screen", params)
    _emit(args, data)
    return 0


def cmd_snapshot(args) -> int:
    if args.snapshot_cmd == "list":
        _, data, _ = _request(args, "GET", "/v1/snapshots",
                              {"pack": args.pack, "limit": args.limit, "offset": args.offset})
        _emit(args, data)
        return 0
    if args.snapshot_cmd == "get":
        _, data, _ = _request(args, "GET", f"/v1/snapshots/{urllib.parse.quote(args.id)}")
        _emit(args, data)
        return 0
    raise CliError("snapshot supports list|get", "usage", exit_code=2)


def cmd_pack(args) -> int:
    name = args.name.strip()
    if name == "stock":
        if not args.code:
            raise CliError("pack stock requires --code", "usage", exit_code=2)
        path = f"/v1/packs/stock/{urllib.parse.quote(args.code)}"
    elif name == "stock-sheet":
        if not args.code:
            raise CliError("pack stock-sheet requires --code", "usage", exit_code=2)
        path = f"/v1/packs/stock/{urllib.parse.quote(args.code)}"
    else:
        mapping = {"review": "review", "limit-ladder": "limit-ladder", "morning": "morning",
                   "theme": "theme", "sector": "sector", "events": "events", "micro": "micro",
                   "portfolio": "portfolio", "intraday": "intraday"}
        if name not in mapping:
            raise CliError(f"unknown pack: {name}", "usage", exit_code=2)
        path = "/v1/packs/" + mapping[name]
    params = {"date": args.date, "compact": str(args.compact).lower() if args.compact is not None else None,
              "sections": args.sections, "limit": args.limit, "offset": args.offset,
              "codes": args.codes, "symbols": args.symbols}
    for item in args.param or []:
        if "=" not in item:
            raise CliError(f"invalid --param {item!r}; expected k=v", "usage", exit_code=2)
        k, v = item.split("=", 1)
        params[k] = v
    _, data, _ = _request(args, "GET", path, params)
    _emit(args, data)
    return 0


def cmd_dataset(args) -> int:
    if args.dataset_cmd == "eod":
        path = "/v1/dataset/eod"
        params = {"date": args.date}
    elif args.dataset_cmd == "daily":
        path = "/v1/dataset/daily"
        params = {"date": args.date, "tables": args.tables}
    else:
        path = "/v1/dataset/limit-daily-stats"
        params = {"start_date": args.start_date, "end_date": args.end_date, "days": args.days}
    _, content, headers = _request(args, "GET", path, params, raw=True)
    if not isinstance(content, (bytes, bytearray)):
        content = json.dumps(content, ensure_ascii=False).encode("utf-8")
    out = Path(args.out or f"{args.dataset_cmd}-{args.date or 'latest'}.zip")
    out.write_bytes(content)
    _emit(args, {"ok": True, "path": str(out), "bytes": len(content),
                 "sha256": hashlib.sha256(content).hexdigest(),
                 "etag": headers.get("ETag") or headers.get("etag")})
    return 0


def cmd_sse(args) -> int:
    path = args.path if args.path.startswith("/") else "/" + args.path
    if args.query and "?" not in path:
        path += "?" + args.query
    deadline = time.time() + args.seconds if args.seconds else None
    last_id = args.last_event_id or ""
    count = 0
    while True:
        if deadline and time.time() >= deadline:
            return 0
        if args.max_events and count >= args.max_events:
            return 0
        _, ticket, _ = _request(args, "POST", "/v1/stream/ticket", body={"path": path})
        tk = ticket.get("ticket") if isinstance(ticket, dict) else ""
        if not tk:
            raise CliError("ticket response missing ticket", "bad_response", exit_code=1)
        url = _server(args) + path + ("&" if "?" in path else "?") + "ticket=" + urllib.parse.quote(tk)
        headers = {"Accept": "text/event-stream", "Authorization": "Bearer " + _token(args)}
        if last_id:
            headers["Last-Event-ID"] = last_id
        req = urllib.request.Request(url, headers=headers, method="GET")
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                ev = {"event": "message", "id": "", "data": ""}
                while True:
                    if deadline and time.time() >= deadline:
                        return 0
                    raw = resp.readline()
                    if not raw:
                        break
                    line = raw.decode("utf-8", "replace").rstrip("\r\n")
                    if line.startswith(":"):
                        continue
                    if line == "":
                        if ev["data"]:
                            try:
                                data = json.loads(ev["data"])
                            except ValueError:
                                data = ev["data"]
                            _emit(args, {"event": ev["event"], "id": ev["id"], "data": data})
                            if ev["id"]:
                                last_id = ev["id"]
                            count += 1
                            if args.max_events and count >= args.max_events:
                                return 0
                        ev = {"event": "message", "id": "", "data": ""}
                        continue
                    if line.startswith("event:"):
                        ev["event"] = line[6:].strip()
                    elif line.startswith("id:"):
                        ev["id"] = line[3:].strip()
                    elif line.startswith("data:"):
                        ev["data"] += line[5:].strip()
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "replace")[:300]
            print(json.dumps({"type": "sse_error", "status": exc.code, "body": body}),
                  file=sys.stderr)
        except Exception as exc:  # noqa: BLE001
            print(json.dumps({"type": "sse_error", "error": str(exc)}), file=sys.stderr)
        if deadline is None and not args.reconnect:
            return 0
        time.sleep(args.backoff)


def _skill_md_meta(text: str) -> tuple[str, str]:
    if not text.startswith("---\n"):
        raise CliError("SKILL.md must start with YAML frontmatter", "bad_request", exit_code=2)
    end = text.find("\n---\n", 4)
    if end < 0:
        raise CliError("SKILL.md frontmatter closing --- not found", "bad_request", exit_code=2)
    fm = text[4:end]
    name = re.search(r"(?m)^name:\s*['\"]?([a-z0-9][a-z0-9-]{2,48})['\"]?\s*$", fm)
    ver = re.search(r"(?m)^\s*version:\s*['\"]?([0-9]+\.[0-9]+\.[0-9]+[^'\"\s]*)['\"]?\s*$", fm)
    if not name:
        raise CliError("frontmatter name missing/invalid", "bad_request", exit_code=2)
    return name.group(1), (ver.group(1) if ver else "1.0.0")


def _skill_files(src: Path) -> tuple[str, dict[str, bytes]]:
    if not src.is_dir():
        raise CliError(f"skill dir not found: {src}", "not_found", exit_code=2)
    md = src / "SKILL.md"
    if not md.is_file():
        raise CliError("SKILL.md not found in directory", "bad_request", exit_code=2)
    files: dict[str, bytes] = {"SKILL.md": md.read_bytes()}
    for sub in PKG_DIRS:
        base = src / sub
        if not base.is_dir():
            continue
        for p in sorted(base.rglob("*")):
            if not p.is_file():
                continue
            rel = p.relative_to(src).as_posix()
            if any(part.startswith(".") or part == "__pycache__" for part in p.relative_to(src).parts):
                continue
            files[rel] = p.read_bytes()
    if len(files) > 40 or sum(len(v) for v in files.values()) > 1_500_000:
        raise CliError("skill package too large (max 40 files / 1.5MB)", "bad_request", exit_code=2)
    slug, _ = _skill_md_meta(files["SKILL.md"].decode("utf-8"))
    return slug, files


def _skill_zip(slug: str, files: dict[str, bytes]) -> bytes:
    import io
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in sorted(files):
            zi = zipfile.ZipInfo(f"{slug}/{rel}", date_time=(2026, 1, 1, 0, 0, 0))
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = (0o644 & 0xFFFF) << 16
            zf.writestr(zi, files[rel])
    return buf.getvalue()


def cmd_skill(args) -> int:
    if args.skill_cmd == "pack":
        slug, files = _skill_files(Path(args.path))
        blob = _skill_zip(slug, files)
        out = Path(args.out or f"{slug}.zip")
        out.write_bytes(blob)
        _emit(args, {"ok": True, "slug": slug, "out": str(out), "bytes": len(blob),
                     "files": sorted(files)})
        return 0
    if args.skill_cmd == "push":
        p = Path(args.path)
        if p.is_dir():
            slug, files = _skill_files(p)
            blob = _skill_zip(slug, files)
        elif p.is_file():
            blob = p.read_bytes()
        else:
            raise CliError(f"skill path not found: {p}", "not_found", exit_code=2)
        _, data, _ = _request(args, "POST", "/v1/skills/publish",
                              params={"visibility": args.visibility}, raw_body=blob,
                              content_type="application/zip")
        _emit(args, data)
        return 0
    if args.skill_cmd == "pull":
        _, content, _ = _request(args, "GET", f"/v1/skills/{urllib.parse.quote(args.slug)}/download",
                                 params={"version": args.version}, raw=True)
        dest = Path(args.dir or (Path.home() / ".agents" / "skills")) / args.slug
        dest.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(__import__("io").BytesIO(content)) as zf:
            written = []
            for info in zf.infolist():
                if info.is_dir():
                    continue
                name = info.filename.replace("\\", "/")
                if name.startswith(args.slug + "/"):
                    name = name[len(args.slug) + 1:]
                if not name or name.startswith("/") or ".." in name.split("/"):
                    continue
                target = dest / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(zf.read(info))
                written.append(name)
        _emit(args, {"ok": True, "slug": args.slug, "dir": str(dest), "files": sorted(written)})
        return 0
    raise CliError("unknown skill command", "usage", exit_code=2)


def cmd_webhook(args) -> int:
    sub = args.webhook_cmd
    if sub == "list":
        _, data, _ = _request(args, "GET", "/v1/webhooks")
    elif sub == "create":
        body = {"url": args.url, "events": args.events,
                "codes": args.codes or [], "label": args.label or ""}
        _, data, _ = _request(args, "POST", "/v1/webhooks", body=body)
    elif sub == "update":
        body = {}
        if args.url:
            body["url"] = args.url
        if args.events:
            body["events"] = args.events
        if args.codes:
            body["codes"] = args.codes
        if args.label is not None:
            body["label"] = args.label
        if args.active is not None:
            body["active"] = args.active
        _, data, _ = _request(args, "PATCH", f"/v1/webhooks/{args.id}", body=body)
    elif sub == "delete":
        _, data, _ = _request(args, "DELETE", f"/v1/webhooks/{args.id}")
    elif sub == "test":
        _, data, _ = _request(args, "POST", f"/v1/webhooks/{args.id}/test", body={})
    elif sub == "rotate":
        _, data, _ = _request(args, "POST", f"/v1/webhooks/{args.id}/rotate-secret", body={})
    elif sub == "deliveries":
        _, data, _ = _request(args, "GET", f"/v1/webhooks/{args.id}/deliveries",
                              params={"limit": args.limit, "offset": args.offset})
    else:
        raise CliError(f"unknown webhook command: {sub}", "usage", exit_code=2)
    _emit(args, data)
    return 0


def cmd_completion(args) -> int:
    shell = args.shell or "bash"
    if shell in ("bash", "zsh"):
        lines = [f"# guhang {shell} completion (add to your shell profile)",
                 "_guhang_complete() {",
                 "  local cur=\"${COMP_WORDS[COMP_CWORD]}\"",
                 f"  COMPREPLY=( $(compgen -W \"{' '.join(COMMANDS)}\" -- \"$cur\") )",
                 "}",
                 "complete -F _guhang_complete guhang"]
        print("\n".join(lines))
    elif shell == "powershell":
        print("Register-ArgumentCompleter -Native -CommandName guhang -ScriptBlock {")
        print("  param($wordToComplete, $commandAst, $cursorPosition)")
        print("  @('" + "','".join(COMMANDS) + "') | Where-Object { $_ -like \"$wordToComplete*\" }")
        print("}")
    else:
        raise CliError("shell must be bash|zsh|powershell", "usage", exit_code=2)
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="guhang", description="guhang public CLI (stdlib only)")
    ap.add_argument("--version", action="version", version=f"guhang-cli {CLI_VERSION}")
    ap.add_argument("--server", default=None, help="server URL (default env GUHANG_SERVER/config)")
    ap.add_argument("--token", default=None, help="API key (default env GUHANG_TOKEN/config)")
    ap.add_argument("--json", action="store_true", help="compact JSON output")
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("auth", help="save/list/clear local token config")
    asub = p.add_subparsers(dest="auth_cmd", required=True)
    a = asub.add_parser("set")
    a.add_argument("--token", default="")
    a.add_argument("--server", default="")
    a.set_defaults(func=cmd_auth)
    asub.add_parser("status").set_defaults(func=cmd_auth)
    asub.add_parser("clear").set_defaults(func=cmd_auth)

    sub.add_parser("doctor", help="run selfcheck + usage").set_defaults(func=cmd_doctor)

    p = sub.add_parser("query", help="query_market (market.* tables)")
    p.add_argument("table")
    p.add_argument("--date", default="")
    p.add_argument("--code", default="")
    p.add_argument("--codes", default="")
    p.add_argument("--start-date", default="")
    p.add_argument("--end-date", default="")
    p.add_argument("--filter", default="")
    p.add_argument("--fields", default="")
    p.add_argument("--limit", type=int, default=20)
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--cursor", default="")
    p.set_defaults(func=cmd_query)

    p = sub.add_parser("quote", help="latest quote snapshot")
    p.add_argument("symbols", help="comma separated, e.g. 600519,000001.SZ")
    p.set_defaults(func=cmd_quote)

    p = sub.add_parser("bars", help="L1 minute bars")
    p.add_argument("symbol")
    p.add_argument("--mins", type=int, default=1)
    p.add_argument("--date", default="")
    p.add_argument("--limit", type=int, default=60)
    p.add_argument("--include-auction", action="store_true")
    p.set_defaults(func=cmd_bars)

    p = sub.add_parser("screen", help="server-side market screener (/v1/screen)")
    p.add_argument("--date", default="")
    p.add_argument("--board", default="all")
    p.add_argument("--exclude-st", action=argparse.BooleanOptionalAction, default=True)
    p.add_argument("--filter", default="")
    p.add_argument("--sort", default="pct_chg")
    p.add_argument("--order", default="desc")
    p.add_argument("--limit", type=int, default=50)
    p.add_argument("--offset", type=int, default=0)
    p.add_argument("--fields", default="")
    p.set_defaults(func=cmd_screen)

    p = sub.add_parser("pack", help=("scenario pack (review/limit-ladder/stock/morning/"
                                     "theme/sector/events/micro/portfolio/intraday)"))
    p.add_argument("name")
    p.add_argument("--code", default="")
    p.add_argument("--date", default="")
    p.add_argument("--compact", action=argparse.BooleanOptionalAction, default=None)
    p.add_argument("--sections", default="")
    p.add_argument("--limit", type=int, default=None)
    p.add_argument("--offset", type=int, default=None)
    p.add_argument("--codes", default="")
    p.add_argument("--symbols", default="")
    p.add_argument("-p", "--param", action="append", default=[])
    p.set_defaults(func=cmd_pack)

    p = sub.add_parser("dataset", help="download dataset ZIP")
    dsub = p.add_subparsers(dest="dataset_cmd", required=True)
    d = dsub.add_parser("eod")
    d.add_argument("--date", required=True)
    d.add_argument("--out", default="")
    d.set_defaults(func=cmd_dataset)
    d = dsub.add_parser("daily")
    d.add_argument("--date", default="")
    d.add_argument("--tables", default="")
    d.add_argument("--out", default="")
    d.set_defaults(func=cmd_dataset)
    d = dsub.add_parser("limit-daily-stats")
    d.add_argument("--start-date", default="")
    d.add_argument("--end-date", default="")
    d.add_argument("--days", type=int, default=60)
    d.add_argument("--out", default="")
    d.set_defaults(func=cmd_dataset)

    p = sub.add_parser("sse", help="SSE stream with ticket exchange and Last-Event-ID reconnect")
    p.add_argument("--path", default="/v1/stream/events")
    p.add_argument("--query", default="types=news,openwin")
    p.add_argument("--seconds", type=float, default=30)
    p.add_argument("--max-events", type=int, default=0)
    p.add_argument("--last-event-id", default="")
    p.add_argument("--reconnect", action="store_true")
    p.add_argument("--backoff", type=float, default=2.0)
    p.set_defaults(func=cmd_sse)

    p = sub.add_parser("skill", help="SkillHub pack/push/pull")
    ssub = p.add_subparsers(dest="skill_cmd", required=True)
    s = ssub.add_parser("pack")
    s.add_argument("path")
    s.add_argument("--out", default="")
    s.set_defaults(func=cmd_skill)
    s = ssub.add_parser("push")
    s.add_argument("path")
    s.add_argument("--visibility", choices=["private", "public"], default="private")
    s.set_defaults(func=cmd_skill)
    s = ssub.add_parser("pull")
    s.add_argument("slug")
    s.add_argument("--version", default="")
    s.add_argument("--dir", default="")
    s.set_defaults(func=cmd_skill)

    p = sub.add_parser("webhook", help="self-service webhook management")
    wsub = p.add_subparsers(dest="webhook_cmd", required=True)
    wsub.add_parser("list").set_defaults(func=cmd_webhook)
    w = wsub.add_parser("create")
    w.add_argument("url")
    w.add_argument("--events", default="news")
    w.add_argument("--codes", default="")
    w.add_argument("--label", default="")
    w.set_defaults(func=cmd_webhook)
    w = wsub.add_parser("update")
    w.add_argument("id", type=int)
    w.add_argument("--url", default="")
    w.add_argument("--events", default="")
    w.add_argument("--codes", default="")
    w.add_argument("--label", default=None)
    w.add_argument("--active", action=argparse.BooleanOptionalAction, default=None)
    w.set_defaults(func=cmd_webhook)
    w = wsub.add_parser("delete")
    w.add_argument("id", type=int)
    w.set_defaults(func=cmd_webhook)
    w = wsub.add_parser("test")
    w.add_argument("id", type=int)
    w.set_defaults(func=cmd_webhook)
    w = wsub.add_parser("rotate")
    w.add_argument("id", type=int)
    w.set_defaults(func=cmd_webhook)
    w = wsub.add_parser("deliveries")
    w.add_argument("id", type=int)
    w.add_argument("--limit", type=int, default=20)
    w.add_argument("--offset", type=int, default=0)
    w.set_defaults(func=cmd_webhook)

    p = sub.add_parser("snapshot", help="list/replay archived point-in-time pack snapshots")
    ssub2 = p.add_subparsers(dest="snapshot_cmd", required=True)
    s2 = ssub2.add_parser("list")
    s2.add_argument("--pack", default="")
    s2.add_argument("--limit", type=int, default=50)
    s2.add_argument("--offset", type=int, default=0)
    s2.set_defaults(func=cmd_snapshot)
    s2 = ssub2.add_parser("get")
    s2.add_argument("id")
    s2.set_defaults(func=cmd_snapshot)

    p = sub.add_parser("completion", help="print shell completion")
    p.add_argument("--shell", choices=["bash", "zsh", "powershell"], default="bash")
    p.set_defaults(func=cmd_completion)
    return ap


def _normalize_argv(argv: list[str]) -> list[str]:
    """Allow global flags (--json/--token/--server) anywhere in the command line."""
    front: list[str] = []
    rest: list[str] = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--json":
            front.append(a)
        elif a in ("--token", "--server"):
            front.append(a)
            if i + 1 < len(argv):
                front.append(argv[i + 1])
                i += 1
        elif a.startswith("--token=") or a.startswith("--server="):
            front.append(a)
        else:
            rest.append(a)
        i += 1
    return front + rest


def main(argv: list[str] | None = None) -> int:
    ap = build_parser()
    raw = list(sys.argv[1:] if argv is None else argv)
    args = ap.parse_args(_normalize_argv(raw))
    try:
        return int(args.func(args))
    except CliError as exc:
        if getattr(args, "json", False):
            print(json.dumps({"error": exc.message, "code": exc.code, "status": exc.status,
                              "hint": exc.hint}, ensure_ascii=False))
        else:
            msg = f"error: {exc.message}"
            if exc.hint:
                msg += f"\nhint: {exc.hint}"
            print(msg, file=sys.stderr)
        return exc.exit_code
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
