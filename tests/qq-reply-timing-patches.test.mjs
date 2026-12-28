// Keep the offline adapters and the console's reader under the same test command.
import "../patches/qq-reply-timing-2026.12.3/ingress/ingress.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/setup/probe.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/relay/tests/guards.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/relay/tests/integration.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/roundtrip.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/preclock/preclock.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/mailbox/qq-wait.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/mailbox/readers.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/handoff/handoff.test.mjs";
import "../patches/qq-reply-timing-2026.12.3/preparation.test.mjs";
