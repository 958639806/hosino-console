import assert from "node:assert/strict";
import test from "node:test";

import { countEstablished } from "../xray-port.mjs";

test("counts connections and distinct peer IPs in four-column ss output", () => {
  const rows = [
    "0 0 192.0.2.10:2087 198.51.100.21:44001",
    "0 2 192.0.2.10:2087 198.51.100.21:44002",
    "3 0 [2001:db8::10]:2087 [2001:db8::21]:44003",
  ];

  assert.deepEqual(countEstablished(rows.join("\n")), { connections: 3, uniqueClients: 2 });
});

test("supports ss protocol and state prefixes and optional trailing details", () => {
  const rows = [
    "ESTAB 0 0 2001:db8::10:2087 2001:db8::21:44001",
    " tcp ESTAB 2 0 [2001:db8::10]:2087 [2001:db8::21]:44002 users:((\"xray\",pid=123,fd=7))",
    "tcp 0 0 192.0.2.10:2087 198.51.100.22:44003",
  ];

  assert.deepEqual(countEstablished(rows.join("\r\n")), { connections: 3, uniqueClients: 2 });
});

test("ignores malformed rows and reports zero when no sockets are present", () => {
  const rows = [
    "State Recv-Q Send-Q Local Address:Port Peer Address:Port",
    "0 0 192.0.2.10:2087",
    "0 0 192.0.2.10:2087 nowhere:44004",
    "0 0 bogus:2087 198.51.100.21:44005",
    "LISTEN 0 100 192.0.2.10:2087 0.0.0.0:*",
    "",
  ];

  assert.deepEqual(countEstablished(rows.join("\n")), { connections: 0, uniqueClients: 0 });
  assert.deepEqual(countEstablished(""), { connections: 0, uniqueClients: 0 });
});
