"""Public synthetic fixtures. No installed programs, user records or network."""
from pathlib import Path
import copy
import json
import runpy
import shutil
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parents[1]
api = runpy.run_path(str(HERE / "prepare.py"))
G, R, S, B, A = [api[k] for k in ("GATE", "RUNTIME", "SDK", "BINDING", "SINK")]
Refuse = api["Refuse"]
fingerprint = api["fingerprint"]


def fixture(parts):
    # Structural anchors alone illustrate the mechanics; these snippets are
    # deliberately not an application or evidence of compatibility with a host.
    release = api["digest"](b"offline-archive")
    rules = json.loads(parts["edits.json"].replace(b"@@ARCHIVE_VERSION@@", release.encode()))
    source = {}
    for key, edits in rules.items():
        source[key] = "\n".join("".join(item["before"]) for item in edits).encode()
    source[G] = b"// classifyTurn35 stopped111 bridgeKey mediaCfg sceneAddress111\n" + source[G]
    source[R] = b"// const inbound single scope order runs\n" + source[R]
    source[S] = b"// subscribeConfirmedQqArchiveText settledReceipt __qqArchiveDigest __qqRequestSignal opHash\n" + source[S]
    sdk = api["digest"](source[S])
    source[B] = f'export const archiveRelease = "{release}";\nexport const bundleSha256 = "{sdk}";\n'.encode()
    return source


class Prepare(unittest.TestCase):
    def setUp(self):
        self.parts = api["package"]()
        self.raw = fixture(self.parts)
        self.expected = fingerprint(self.raw)
        suite = tempfile.TemporaryDirectory(prefix="social-offline-")
        self.addCleanup(suite.cleanup)
        self.directory = Path(suite.name).resolve()
        self.root = self.directory / "input"
        for name, data in self.raw.items():
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
        self.dest = self.directory / "out"
        self.approved = self.directory / "approved.json"
        self.approved.write_bytes(api["encode"](self.expected))

    def test_forward_and_binding(self):
        saved = copy.deepcopy(self.raw)
        after = api["prepare"](self.raw, self.expected, self.parts)
        self.assertEqual(self.raw, saved)
        self.assertEqual(len(after), 5)
        self.assertIn(api["digest"](after[A]).encode(), after[G])
        self.assertIn(api["digest"](after[S]).encode(), after[B])
        self.assertNotIn(b"__REVIEWED_ARCHIVE_SINK_", after[G])
        self.assertIn(b"takeSettledProof", after[S])
        self.assertIn(b"linkSocial", after[R])
        self.assertIn(b"scanSocial28", after[G])
        self.assertEqual(after, api["prepare"](self.raw, self.expected, self.parts))

    def test_wrong_binding_with_matching_file_list(self):
        changed = {**self.raw, S: self.raw[S] + b"// SDK changed\n"}
        with self.assertRaises(Refuse):
            api["prepare"](changed, fingerprint(changed), self.parts)

    def test_originals_and_ambiguous_matches(self):
        for k in self.raw:
            with self.subTest(k), self.assertRaises(Refuse):
                api["prepare"]({**self.raw, k: self.raw[k] + b"\n"}, self.expected, self.parts)
        for k in (G, R, A):
            changed = {**self.raw, k: self.raw[k] * 2}
            with self.subTest(k), self.assertRaises(Refuse):
                api["prepare"](changed, fingerprint(changed), self.parts)

    def test_no_replay(self):
        after = api["prepare"](self.raw, self.expected, self.parts)
        with self.assertRaises(Refuse):
            api["prepare"](after, fingerprint(after), self.parts)

    def test_no_extra_file_or_overwrite(self):
        extra = self.root / "local.json"
        extra.write_bytes(b"{}")
        with self.assertRaises(Refuse):
            api["create"](self.root, self.dest, self.approved)
        self.assertFalse(self.dest.exists())
        extra.unlink()
        self.dest.mkdir()
        with self.assertRaises(Refuse):
            api["create"](self.root, self.dest, self.approved)

    def test_missing_anchors_create_nothing(self):
        p = self.root / G
        p.write_bytes(self.raw[G].replace(b"playRound", b"renamed").replace(b"json(dir", b"changed(dir"))
        self.approved.write_bytes(api["encode"](fingerprint(api["read_inputs"](self.root))))
        with self.assertRaises(Refuse):
            api["create"](self.root, self.dest, self.approved)
        self.assertFalse(self.dest.exists())

    def test_bundle_syntax_and_patch_roundtrip(self):
        report = api["create"](self.root, self.dest, self.approved)
        self.assertEqual(api["read_inputs"](self.root), self.raw)
        self.assertEqual(report["before"], self.expected)
        for n in ("forward", "reverse"):
            self.assertEqual(api["digest"]((self.dest / (n + ".patch")).read_bytes()), report[n])
        if shutil.which("node"):
            block = api["bundle"](self.parts, report["after"][A])
            subprocess.run(["node", "--input-type=module", "--check"], input=block.encode(), check=True)
        if not shutil.which("git"):
            self.skipTest("Git required for the patch round trip")
        work = self.directory / "dry-run"
        shutil.copytree(self.root, work)
        # Use a throw-away repository to prevent top-level discovery.
        subprocess.run(["git", "init", "--quiet"], cwd=work, check=True)
        for direction, key in (("forward", "after"), ("reverse", "before")):
            patch = self.dest / (direction + ".patch")
            for flags in (["--check"], []):
                subprocess.run(["git", "-c", "core.autocrlf=false", "apply", *flags, str(patch)], cwd=work, check=True)
            self.assertEqual({name: api["digest"]((work / name).read_bytes()) for name in self.raw}, report[key])


if __name__ == "__main__":
    unittest.main()
