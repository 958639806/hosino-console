#!/usr/bin/env python3
"""Prepare five offline files and reversible patches for a matching gateway.

Only read a trusted local source tree. No imports of user-supplied JS, downloads,
service operations or changes to existing files. The output is private.
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys

HERE = Path(__file__).resolve().parent
GATE = "gate/index.js"
RUNTIME = "gate/conversation-runtime.mjs"
SDK = "qqbot/index.cjs"
BINDING = "outbound/release.mjs"
SINK = "outbound/site-qq-delivered.mjs"
FILES = (SDK, BINDING, SINK, RUNTIME, GATE)
LIMITS = {SDK: 12 << 20, BINDING: 512, SINK: 32768, RUNTIME: 1 << 20, GATE: 2 << 20}
HEX = r"[a-f0-9]{64}"


class Refuse(ValueError):
    pass


def require(ok, message):
    if not ok:
        raise Refuse(message)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def unique(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "Duplicate JSON field")
    return obj


def read_plain(path, limit):
    p = Path(path).absolute()
    require(p.resolve(strict=True) == p and not p.is_symlink(), "Unexpected linked path")
    st = p.stat()
    require(stat.S_ISREG(st.st_mode) and st.st_nlink == 1 and 0 < st.st_size <= limit, "Unexpected file properties")
    with p.open("rb") as stream:
        require(os.path.samestat(os.fstat(stream.fileno()), st), "Input changed")
        data = stream.read(limit + 1)
    end = p.stat()
    require(os.path.samestat(st, end) and len(data) == st.st_size and
            st.st_mtime_ns == end.st_mtime_ns and st.st_ctime_ns == end.st_ctime_ns, "Input moved")
    return data


def parse(data):
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=unique)


def encode(value):
    return (json.dumps(value, indent=2, ensure_ascii=False) + "\n").encode()


def package():
    catalog = {}
    for line in read_plain(HERE / "SHA256SUMS", 1 << 18).decode().splitlines():
        m = re.fullmatch(f"({HEX})  ([a-zA-Z0-9_./-]+)", line)
        require(m is not None, "Invalid checksums")
        checksum, name = m.groups()
        require(name not in catalog and all(part not in ("", ".", "..") for part in name.split("/")), "Invalid kit path")
        data = read_plain(HERE / name, 2 << 20).replace(b"\r\n", b"\n")
        require(digest(data) == checksum, "Kit checksum mismatch")
        catalog[name] = data
    modules = {"modules/social-" + k + ".mjs" for k in ("growth", "adapter", "hook", "runtime", "receipt")}
    require(modules | {"prepare.py", "bundle.json", "edits.json"} <= set(catalog), "Incomplete package")
    return catalog


def read_inputs(root):
    root = Path(root).absolute()
    require(root.resolve(strict=True) == root and root.is_dir() and
            set(p.name for p in root.iterdir()) == {"gate", "qqbot", "outbound"}, "Use an isolated input directory")
    for folder in ("gate", "qqbot", "outbound"):
        require({folder + "/" + f.name for f in (root / folder).iterdir()} ==
                {n for n in FILES if n.startswith(folder + "/")}, "Stage exactly five source files")
    return {n: read_plain(root / n, LIMITS[n]) for n in FILES}


def fingerprint(files):
    return {n: digest(files[n]) for n in FILES}


def only(source, before, after):
    require(source.count(before) == 1, "Missing or ambiguous module binding")
    return source.replace(before, after)


def bundle(parts, guard):
    """Static module assembly. Reject changed exports and unexpected imports."""
    require(re.fullmatch(HEX, guard), "Bad sink digest")
    recipe = parse(parts["bundle.json"])
    out = [recipe["prefix"]]
    require(list(recipe["interfaces"]) == ["growth", "receipt", "hook", "adapter", "runtime"], "Invalid module order")
    for kind, pairs in recipe["interfaces"].items():
        name = "social-" + kind + ".mjs"
        text = parts["modules/" + name].decode()
        if kind == "runtime":
            text = only(text, "__REVIEWED_ARCHIVE_SINK_SHA256__", guard)
            text = only(text, *recipe["lazy"])
        public = recipe["exposed"][kind]
        require(re.findall(r"^export (?:async )?(?:const |function )(\w+)", text, re.M) == public, "Changed exports")
        require([s for s in text.splitlines() if s.startswith("import ")] == [a for a, b in pairs], "Changed imports")
        lines = [dict(pairs).get(s, s.removeprefix("export ")) for s in text.split("\n")]
        body = "\n".join(lines)
        require(body.endswith("\n") and "import(" not in body, "Unexpected module loading")
        head = "function beginAdapter28() {\n" if kind == "adapter" else "const " + kind + "28=(()=>{\n"
        tail = "}\n" if kind == "adapter" else "})();\n"
        out.extend((head, "// Begin " + name + "\n", body, "// End " + name + "\n",
                    "return {" + ",".join(public) + "};\n", tail))
    return "".join(out) + recipe["suffix"]


def transform(text, edits, name):
    lines = text.splitlines(keepends=True)
    cursor = 0
    out = []
    for i, match in enumerate(edits, start=1):
        before = match["before"]
        require(before and match["after"] and before != match["after"], "Invalid change")
        sites = [n for n, line in enumerate(lines) if line == before[0] and lines[n:n+len(before)] == before]
        require(len(sites) == 1 and sites[0] >= cursor, f"{name} change {i} missing or ambiguous")
        out.extend(lines[cursor:sites[0]])
        out.extend(match["after"])
        cursor = sites[0] + len(before)
    return "".join(out + lines[cursor:])


def prepare(raw, expected, parts):
    require(set(expected) == set(raw) == set(FILES) and
            all(isinstance(v, str) and re.fullmatch(HEX, v) for v in expected.values()), "Expected five SHA-256 digests")
    require(fingerprint(raw) == expected, "Originals differ from the reviewed manifest")
    txt = {n: v.decode() for n, v in raw.items()}
    # Unmodified legacy lines may use CRLF. Never normalize input bytes.
    require(all(v.endswith("\n") and not v.startswith("\ufeff") and "\x00" not in v
                and "\r" not in v.replace("\r\n", "") for v in txt.values()),
            "Expected newline-terminated UTF-8 without BOM")
    m = re.fullmatch(f'export const archiveRelease = "({HEX})";\\nexport const bundleSha256 = "({HEX})";\\n', txt[BINDING])
    require(m and m[2] == expected[SDK], "SDK binding does not match the source")
    require(txt[SDK].count('Object.defineProperty(module.exports,"qqArchiveRelease",{value:"' + m[1] + '"});') == 1,
            "Wrong archive release")
    require("buildSocialModules28" not in txt[GATE] and "__qqSettledProofs" not in txt[SDK] and
            "linkSocial" not in txt[RUNTIME] and not txt[GATE].startswith("#!"), "Already patched or unsupported")
    for label, markers in (
        (GATE, ("QQ_STABLE_WRAPPER_GROUP_KEYS", "classifyTurn35", "onSceneDispatch111",
                "proactive111", "sceneAddress111", "stopped111", "observer35", "bridgeKey", "mediaCfg")),
        (SDK, ("__qqArchiveTurns", "__qqArchiveDigest", "subscribeConfirmedQqArchiveText",
               "settledReceipt", "opHash", "__qqRequestSignal")),
        (RUNTIME, ("const inbound", "single", "scope", "function playRound", "order", "runs")),
    ):
        require(all(word in txt[label] for word in markers), f"{label} lacks a required integration")
    rules = parse(parts["edits.json"].replace(b"@@ARCHIVE_VERSION@@", m[1].encode()))
    require({k: len(v) for k, v in rules.items()} == {GATE:15, RUNTIME:2, SDK:6, SINK:1}, "Unexpected recipe")
    for name, edits in rules.items():
        txt[name] = transform(txt[name], edits, name)
    txt[BINDING] = only(txt[BINDING], 'bundleSha256 = "' + m[2] + '"', 'bundleSha256 = "' + digest(txt[SDK].encode()) + '"')
    txt[GATE] = bundle(parts, digest(txt[SINK].encode())) + txt[GATE]
    after = {name: txt[name].encode() for name in FILES}
    require(all(raw[k] != after[k] and len(after[k]) <= LIMITS[k] for k in FILES), "Incomplete output")
    return after


def diff_bytes(a, b):
    out = []
    for name in FILES:
        out.extend(difflib.diff_bytes(difflib.unified_diff, a[name].splitlines(True), b[name].splitlines(True),
                                      ("a/" + name).encode(), ("b/" + name).encode(), n=3))
    return b"".join(out)


def create(root, dest, approved):
    root, dest, approved = [Path(n).absolute() for n in (root, dest, approved)]
    require(not os.path.lexists(dest) and dest.resolve() == dest and dest.parent.is_dir() and
            not dest.is_relative_to(root) and not dest.is_relative_to(HERE), "Output must be a new sibling directory")
    require(not approved.is_relative_to(root), "Keep the review file outside the source tree")
    parts = package()
    raw = read_inputs(root)
    before = parse(read_plain(approved, 8192))
    after = prepare(raw, before, parts)
    report = {"format": 1, "before": before, "after": fingerprint(after)}
    forward = diff_bytes(raw, after)
    reverse = diff_bytes(after, raw)
    report.update(forward=digest(forward), reverse=digest(reverse))
    require(read_inputs(root) == raw and before == parse(read_plain(approved, 8192)), "Inputs changed during preparation")
    dest.mkdir(mode=0o700)
    for name, value in list(after.items()) + [("forward.patch", forward), ("reverse.patch", reverse), ("manifest.json", encode(report))]:
        target = dest / name
        target.parent.mkdir(mode=0o700, exist_ok=True)
        require(target.parent.resolve(strict=True) == target.parent, "Output path changed")
        with os.fdopen(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os,"O_BINARY",0), 0o600), "wb") as stream:
            stream.write(value)
        require(read_plain(target, len(value)) == value, "Output readback failed")
    return report


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="action", required=True)
    scan = commands.add_parser("inspect")
    scan.add_argument("input")
    build = commands.add_parser("prepare")
    build.add_argument("input")
    build.add_argument("output")
    build.add_argument("--baseline", required=True)
    args = cli.parse_args()
    if args.action == "inspect":
        value = fingerprint(read_inputs(args.input))
    else:
        value = create(args.input, args.output, args.baseline)
    sys.stdout.buffer.write(encode(value))


if __name__ == "__main__":
    try:
        main()
    except (OSError, Refuse, UnicodeError, json.JSONDecodeError, KeyError) as error:
        message = str(error) if type(error) is Refuse else type(error).__name__
        sys.exit("Preparation refused: " + message)
