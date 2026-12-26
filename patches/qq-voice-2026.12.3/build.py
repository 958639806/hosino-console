"""Build an opt-in Fish daily speech candidate from the bundled template, offline."""
import argparse
import hashlib
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "openclaw" / "workspace-scripts" / "xingye_tts.py"
SOURCE_SHA256 = "1d8a5ea64ff9c6b5f4179a3d3e225cea7b9f6072c5b8fdf08fc5c6a6a48d8db3"


def build(source=SOURCE):
    text = source.read_text(encoding="utf-8")  # Git worktrees may have CRLF.
    if hashlib.sha256(text.encode()).hexdigest() != SOURCE_SHA256:
        raise ValueError("Unexpected xingye_tts.py template. Use the unmodified file from this release.")
    anchor = '    f, r = cfg["fish"], raw.get("fish") if isinstance(raw.get("fish"), dict) else {}'
    check = '''    if fcfg.get("model") != "s3-pro-free":
        raise FishFailed("fish_model_not_free")'''
    if text.count(anchor) != 1 or text.count(check) != 1:
        raise ValueError("Template structure changed")
    text = text.replace(anchor, anchor + '''
    # A stale, incomplete, or unrelated configuration cannot opt into billing.
    if (os.environ.get("HS_QQ_TTS_ALLOW_PAID") == "1" and raw.get("provider") == "fish"
            and r.get("model") == "s3-pro" and r.get("fallback") == "none"):
        f["model"] = "s3-pro"''')
    text = text.replace(check, '''    model = fcfg.get("model")
    if model != "s3-pro-free" and not (
            model == "s3-pro" and os.environ.get("HS_QQ_TTS_ALLOW_PAID") == "1"
            and fcfg.get("fallback") == "none"):
        raise FishFailed("fish_model_not_allowed")''')
    text = text.replace("使用 Fish s3-pro-free 合成星野语音", "默认使用 Fish 免费版，按服务器和工作区的明确选择启用 S3 Pro")
    compile(text, "xingye_tts.py", "exec")
    return text


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, help="New local output file. Omit for a dry run.")
    args = parser.parse_args()
    candidate = build().encode()
    if args.output is not None:
        with args.output.open("xb") as dest:
            dest.write(candidate)
    print(hashlib.sha256(candidate).hexdigest(), " candidate" if args.output is None else args.output.name)


if __name__ == "__main__":
    main()
