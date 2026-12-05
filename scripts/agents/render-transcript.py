#!/usr/bin/env python3
"""Render Claude Code JSONL and OpenCode export JSON transcripts to redacted Markdown.

usage: render.py claude <in.jsonl> <out.md> <title>
       render.py opencode <in.json> <out.md> <title>
"""
import json
import os
import re
import sys
from datetime import datetime, timezone

MAX_TOOL_OUT = 3000
MAX_TOOL_IN = 4000

REDACTIONS = [
    (re.compile(r"[A-Za-z0-9._%+-]+@(?!anthropic\.com|users\.noreply\.github\.com|example\.(?:com|org|test)|test\b)[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "[email]"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}"), "[github-token]"),
    (re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}"), "[github-token]"),
    (re.compile(r"\bsk-[A-Za-z0-9_-]{20,}"), "[api-key]"),
    (re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"), "[slack-token]"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "[aws-key]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}"), "[jwt]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9._~+/=-]{16,}"), r"\1[token]"),
    (re.compile(r'(?i)("?(?:token|access_token|refresh_token|secret|webhook_secret|signing_secret|password|api_key|apikey)"?\s*[:=]\s*"?)[^"\s,}]{8,}'), r"\1[redacted]"),
    # 32-byte base64url values (app tokens, ticket codes, secrets)
    (re.compile(r"(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-]))(?=[^ ]*[A-Z])(?=[^ ]*[0-9])[A-Za-z0-9_-]{43}"), "[secret]"),
    # 64-hex values (hashes, generated db passwords)
    (re.compile(r"\b[0-9a-f]{64}\b"), "[hex64]"),
    (re.compile(r"(?i)(x-gatehouse-signature[\"']?\s*[:=]\s*[\"']?)[A-Za-z0-9=,._-]{16,}"), r"\1[signature]"),
    (re.compile(r'"(accountUuid|organizationUuid)":"[^"]+"'), r'"\1":"[redacted]"'),
]
# Extra terms come from the environment, never the repo:
# TRANSCRIPT_REDACT="regex1|regex2" (case-insensitive). Parts matching the TRANSCRIPT_DROP regex
# (case-insensitive) are replaced with a placeholder.
if os.environ.get("TRANSCRIPT_REDACT"):
    REDACTIONS.append((re.compile("(?i)" + os.environ["TRANSCRIPT_REDACT"]), "[personal]"))
DROP = re.compile("(?i)" + os.environ.get("TRANSCRIPT_DROP", "userEmail"))


def redact(s: str) -> str:
    for rx, rep in REDACTIONS:
        s = rx.sub(rep, s)
    return s


def strip_reminders(s: str) -> str:
    s = re.sub(r"<system-reminder>.*?</system-reminder>", "", s, flags=re.S)
    return s.strip()


def clip(s: str, n: int) -> str:
    if len(s) <= n:
        return s
    return s[:n] + f"\n… [{len(s) - n} more characters truncated]"


def fence(s: str, lang: str = "") -> str:
    ticks = "```"
    while ticks in s:
        ticks += "`"
    return f"{ticks}{lang}\n{s}\n{ticks}"


def fmt_input(name: str, inp) -> str:
    if isinstance(inp, dict):
        if "command" in inp and isinstance(inp["command"], str):
            extra = {k: v for k, v in inp.items() if k not in ("command", "description")}
            out = fence(clip(inp["command"], MAX_TOOL_IN), "sh")
            if inp.get("description"):
                out = f"_{inp['description']}_\n\n" + out
            if extra:
                out += "\n" + fence(clip(json.dumps(extra, indent=2), 800), "json")
            return out
        return fence(clip(json.dumps(inp, indent=2, ensure_ascii=False), MAX_TOOL_IN), "json")
    return fence(clip(str(inp), MAX_TOOL_IN))


def result_text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for c in content:
            if isinstance(c, dict):
                if c.get("type") == "text":
                    parts.append(c.get("text", ""))
                elif c.get("type") == "image":
                    parts.append("[image]")
                else:
                    parts.append(json.dumps(c)[:300])
            else:
                parts.append(str(c))
        return "\n".join(parts)
    return json.dumps(content)


def ts(ms_or_iso) -> str:
    try:
        if isinstance(ms_or_iso, (int, float)):
            d = datetime.fromtimestamp(ms_or_iso / 1000, tz=timezone.utc)
        else:
            d = datetime.fromisoformat(ms_or_iso.replace("Z", "+00:00"))
        return d.strftime("%H:%M:%SZ")
    except Exception:
        return ""


def details(summary: str, body: str) -> str:
    return f"<details><summary>{summary}</summary>\n\n{body}\n\n</details>\n"


def render_claude(path: str):
    out = []
    first_ts = None
    for line in open(path, encoding="utf-8"):
        try:
            e = json.loads(line)
        except json.JSONDecodeError:
            continue
        t = e.get("type")
        if t not in ("user", "assistant"):
            continue
        if e.get("isMeta"):
            continue
        msg = e.get("message") or {}
        content = msg.get("content")
        when = ts(e.get("timestamp", ""))
        first_ts = first_ts or e.get("timestamp")
        if t == "user":
            if isinstance(content, str):
                text = strip_reminders(content)
                if not text or text.startswith("<local-command") or text.startswith("<command-name>/") and False:
                    continue
                out.append(f"### 👤 User · {when}\n\n{text}\n")
            elif isinstance(content, list):
                for c in content:
                    if c.get("type") == "text":
                        text = strip_reminders(c.get("text", ""))
                        if text:
                            out.append(f"### 👤 User · {when}\n\n{text}\n")
                    elif c.get("type") == "tool_result":
                        body = clip(strip_reminders(result_text(c.get("content"))), MAX_TOOL_OUT)
                        label = "Tool error" if c.get("is_error") else "Tool result"
                        out.append(details(label, fence(body)))
        else:
            if not isinstance(content, list):
                continue
            for c in content:
                ct = c.get("type")
                if ct == "text" and c.get("text", "").strip():
                    out.append(f"### 🤖 Assistant · {when}\n\n{c['text'].strip()}\n")
                elif ct == "thinking" and c.get("thinking", "").strip():
                    out.append(details("Thinking", c["thinking"].strip()))
                elif ct == "tool_use":
                    out.append(f"**Tool call: `{c.get('name')}`**\n\n{fmt_input(c.get('name'), c.get('input'))}\n")
    return out, first_ts


def render_opencode(path: str):
    d = json.load(open(path, encoding="utf-8"))
    out = []
    info = d.get("info", {})
    model = (info.get("model") or {}).get("id", "")
    head = f"- Model: `{model}`\n- Directory: `{(info.get('location') or {}).get('directory', '')}`\n"
    out.append(head)
    for m in d.get("messages", []):
        mt = m.get("type")
        when = ts((m.get("time") or {}).get("created", 0))
        if mt == "user":
            text = strip_reminders(m.get("text") or "")
            if text:
                out.append(f"### 👤 User · {when}\n\n{text}\n")
        elif mt == "assistant":
            for p in m.get("content") or []:
                pt = p.get("type")
                if pt == "text" and (p.get("text") or "").strip():
                    out.append(f"### 🤖 Assistant · {when}\n\n{p['text'].strip()}\n")
                elif pt == "reasoning" and (p.get("text") or "").strip():
                    out.append(details("Thinking", p["text"].strip()))
                elif pt == "tool":
                    st = p.get("state") or {}
                    out.append(f"**Tool call: `{p.get('name')}`**\n\n{fmt_input(p.get('name'), st.get('input'))}\n")
                    body = result_text(st.get("content") or st.get("output") or st.get("error") or "")
                    meta = st.get("metadata") or {}
                    child = meta.get("sessionId") or meta.get("sessionID")
                    if child:
                        body = f"[subagent session {child}, see its own transcript]\n" + body
                    label = "Tool error" if st.get("status") == "error" else "Tool result"
                    out.append(details(label, fence(clip(strip_reminders(body), MAX_TOOL_OUT))))
        elif mt == "compaction":
            out.append("> _Context compacted._\n")
    return out, info.get("time", {}).get("created")


def main():
    kind, src, dst, title = sys.argv[1:5]
    parts, _ = render_claude(src) if kind == "claude" else render_opencode(src)
    kept = [p if not DROP.search(p) else "> _[Part omitted for privacy.]_\n" for p in parts]
    body = f"# {title}\n\n" + "\n".join(kept)
    body = redact(body)
    with open(dst, "w", encoding="utf-8") as f:
        f.write(body)


if __name__ == "__main__":
    main()
