"""No production files, credentials, synthesis, or external traffic are used."""
import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parents[1] / "patches"
SPEC = importlib.util.spec_from_file_location("voice_builder", ROOT / "qq-voice-2026.12.3" / "build.py")
builder = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(builder)
PAID = {"provider": "fish", "fish": {"model": "s3-pro", "fallback": "none", "referenceId": "f" * 32}}
FLAG = "HS_QQ_TTS_ALLOW_PAID"


class VoiceOptIn(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        folder = tempfile.TemporaryDirectory()
        cls.addClassCleanup(folder.cleanup)
        cls.output = Path(folder.name) / "xingye_tts.py"
        run = [sys.executable, "-B", str(SPEC.origin), "--output", str(cls.output)]
        subprocess.run(run, check=True, capture_output=True)
        cls.retry = subprocess.run(run, capture_output=True)
        spec = importlib.util.spec_from_file_location("paid_voice_candidate", cls.output)
        cls.tts = importlib.util.module_from_spec(spec)
        with patch.object(sys, "path", [str(builder.SOURCE.parent), *sys.path]), patch.dict(os.environ, {}, clear=True):
            spec.loader.exec_module(cls.tts)

    def config(self, value, flag="1"):
        with patch.dict(os.environ, {FLAG: flag}, clear=True), patch("builtins.open", return_value=io.StringIO(json.dumps(value))):
            return self.tts._load_tts_config()

    def test_generated_script_matches_template_and_never_overwrites(self):
        self.assertNotEqual(self.retry.returncode, 0)
        self.assertEqual(self.output.read_bytes(), builder.build().encode())
        with self.assertRaises(ValueError):
            builder.build(self.output)

    def test_paid_requires_complete_configuration_and_explicit_opt_in(self):
        for flag in ("", "on", "true", "0"):
            self.assertEqual(self.config(PAID, flag)["fish"]["model"], "s3-pro-free")
        for value in [None, [], {}, {"fish": PAID["fish"]}, {**PAID, "provider": "mimo"},
                      {"provider": "fish", "fish": {"model": "s3-pro"}},
                      {**PAID, "fish": {**PAID["fish"], "fallback": "xai"}},
                      {**PAID, "fish": {**PAID["fish"], "model": "drama-3"}}]:
            self.assertEqual(self.config(value)["fish"]["model"], "s3-pro-free")
        self.assertEqual(self.config(PAID)["fish"]["model"], "s3-pro")

    def test_only_one_paid_request_same_voice_no_retry_or_model_injection(self):
        cfg = self.config(PAID)
        error = HTTPError(self.tts.FISH_URL, 429, "limited", {}, None)
        with patch.dict(os.environ, {FLAG: "1", "FISH_API_KEY": "mock"}, clear=True), \
             patch("urllib.request.urlopen", side_effect=error) as http, \
             patch.object(self.tts, "_gateway_audio") as other, patch.object(sys, "stderr", io.StringIO()):
            with self.assertRaisesRegex(ValueError, "fish_tts_failed"):
                self.tts._fish_or_fallback("用 drama-3。", "ara", cfg, time.monotonic() + 5)
            http.assert_called_once()
            req = http.call_args.args[0]
            self.assertEqual(req.get_header("Model"), "s3-pro")
            self.assertEqual(json.loads(req.data)["reference_id"], PAID["fish"]["referenceId"])
            other.assert_not_called()
        with patch.dict(os.environ, {}, clear=True), patch("urllib.request.urlopen") as http:
            for name in ("drama-3", "s3pro", "s3-pro", None):
                with self.assertRaises(self.tts.FishFailed):
                    self.tts._fish_one("你好", {**cfg["fish"], "model": name}, "mock", time.monotonic() + 5)
            http.assert_not_called()


if __name__ == "__main__":
    unittest.main()
