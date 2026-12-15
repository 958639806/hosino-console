"""Offline contract tests for the optional OpenClaw TTS script."""

import importlib.util
import io
import json
import os
from pathlib import Path
import sys
import time
import unittest
from unittest.mock import patch
import urllib.error

SCRIPTS = Path(__file__).resolve().parents[1] / "patches" / "openclaw" / "workspace-scripts"
SPEC = importlib.util.spec_from_file_location("voice_under_test", SCRIPTS / "xingye_tts.py")
tts = importlib.util.module_from_spec(SPEC)
with patch.object(sys, "path", [str(SCRIPTS), *sys.path]), patch.dict(os.environ, {}, clear=True):
    SPEC.loader.exec_module(tts)


class FreeVoice(unittest.TestCase):
    def test_unavailable_and_stale_settings_cannot_select_a_paid_engine(self):
        ref = "a" * 32
        stale = {"provider": "mimo", "fish": {"model": "s3-pro", "fallback": "xai",
                                             "referenceId": ref, "temperature": 0.7}}
        for raw in [None, "{", "[]", "{}", json.dumps(stale)]:
            with self.subTest(raw=raw), patch("builtins.open") as file:
                if raw is None:
                    file.side_effect = FileNotFoundError
                else:
                    file.return_value = io.StringIO(raw)
                cfg = tts._load_tts_config()
                self.assertEqual(cfg["provider"], "fish")
                self.assertEqual(cfg["fish"]["model"], "s3-pro-free")
                self.assertEqual(cfg["fish"]["fallback"], "none")
        self.assertEqual(cfg["fish"]["referenceId"], ref)
        self.assertEqual(cfg["fish"]["temperature"], 0.7)

    def test_invalid_header_never_reaches_the_network(self):
        with patch("urllib.request.urlopen") as http:
            for model in [None, "", "s3profree", "s2.1-pro-free", "s3-pro"]:
                with self.subTest(model=model), self.assertRaises(tts.FishFailed):
                    tts._fish_one("你好", {"model": model}, "stub", time.monotonic() + 5)
            http.assert_not_called()

    def test_rate_limit_stops_after_the_first_free_request(self):
        with patch("builtins.open", side_effect=FileNotFoundError):
            cfg = tts._load_tts_config()
        cfg["fish"]["referenceId"] = "a" * 32
        error = urllib.error.HTTPError(tts.FISH_URL, 429, "limited", {}, None)
        with patch.dict(os.environ, {"FISH_API_KEY": "stub"}, clear=True),                 patch("urllib.request.urlopen", side_effect=error) as http,                 patch.object(tts, "_gateway_audio") as gateway, patch.object(tts, "_mimo_mp3") as mimo,                 patch.object(sys, "stderr", io.StringIO()):
            with self.assertRaisesRegex(ValueError, "fish_tts_failed"):
                tts._fish_or_fallback("你好。再见。", "ara", cfg, time.monotonic() + 5)
            http.assert_called_once()
            req = http.call_args.args[0]
            self.assertEqual(req.full_url, "https://api.fish.audio/v1/tts")
            self.assertEqual(req.get_header("Model"), "s3-pro-free")
            self.assertNotIn("latency", json.loads(req.data))
            gateway.assert_not_called()
            mimo.assert_not_called()


if __name__ == "__main__":
    unittest.main()
