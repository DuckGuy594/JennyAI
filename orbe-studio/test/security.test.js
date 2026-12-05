import { test } from "node:test";
import assert from "node:assert/strict";

import {
  allowedHostnames,
  checkRequestSource,
  hostAllowed,
  isLoopbackHostname,
  isWildcardHost,
  originAllowed,
  parseHostHeader
} from "../src/security.js";

test("reconhece loopback, IPv6 e hosts wildcard", () => {
  assert.equal(isLoopbackHostname("localhost"), true);
  assert.equal(isLoopbackHostname("127.0.0.1"), true);
  assert.equal(isLoopbackHostname("127.8.9.10"), true);
  assert.equal(isLoopbackHostname("::1"), true);
  assert.equal(isLoopbackHostname("[::1]"), true);
  assert.equal(isLoopbackHostname("example.com"), false);
  assert.equal(isWildcardHost("0.0.0.0"), true);
  assert.equal(isWildcardHost("::"), true);
  assert.equal(isWildcardHost("127.0.0.1"), false);
});

test("parseHostHeader remove a porta e os colchetes do IPv6", () => {
  assert.equal(parseHostHeader("127.0.0.1:4316"), "127.0.0.1");
  assert.equal(parseHostHeader("localhost:4316"), "localhost");
  assert.equal(parseHostHeader("[::1]:4316"), "::1");
  assert.equal(parseHostHeader("Example.COM."), "example.com");
  assert.equal(parseHostHeader(""), "");
});

test("Host aceita loopback e o host configurado", () => {
  assert.equal(hostAllowed("127.0.0.1:4316", { host: "127.0.0.1" }), true);
  assert.equal(hostAllowed("localhost:4316", { host: "127.0.0.1" }), true);
  assert.equal(hostAllowed("[::1]:4316", { host: "127.0.0.1" }), true);
  assert.equal(hostAllowed("192.168.1.50:4316", { host: "192.168.1.50" }), true);
  assert.equal(hostAllowed("orbe.local:4316", { host: "orbe.local" }), true);
  assert.equal(allowedHostnames({ host: "orbe.local" }).has("orbe.local"), true);
});

test("Host recusa domínio externo, vazio e porta de outro host", () => {
  assert.equal(hostAllowed("evil.example", { host: "127.0.0.1" }), false);
  assert.equal(hostAllowed("", { host: "127.0.0.1" }), false);
  assert.equal(hostAllowed("192.168.1.50:4316", { host: "127.0.0.1" }), false);
});

test("Origin aceita ausência, loopback e o host configurado na mesma porta", () => {
  assert.equal(originAllowed(undefined, { host: "127.0.0.1", port: 4316 }), true);
  assert.equal(originAllowed("", { host: "127.0.0.1", port: 4316 }), true);
  assert.equal(originAllowed("http://127.0.0.1:4316", { host: "127.0.0.1", port: 4316 }), true);
  assert.equal(originAllowed("http://localhost:4316", { host: "127.0.0.1", port: 4316 }), true);
  assert.equal(originAllowed("http://[::1]:4316", { host: "127.0.0.1", port: 4316 }), true);
  assert.equal(originAllowed("http://192.168.1.50:4316", { host: "192.168.1.50", port: 4316 }), true);
});

test("Origin recusa site externo, null, esquema inválido e porta errada", () => {
  assert.equal(originAllowed("https://evil.example", { host: "127.0.0.1", port: 4316 }), false);
  assert.equal(originAllowed("http://127.0.0.1:9999", { host: "127.0.0.1", port: 4316 }), false);
  assert.equal(originAllowed("http://127.0.0.1", { host: "127.0.0.1", port: 4316 }), false);
  assert.equal(originAllowed("null", { host: "127.0.0.1", port: 4316 }), false);
  assert.equal(originAllowed("file:///C:/temp/test.html", { host: "127.0.0.1", port: 4316 }), false);
  assert.equal(originAllowed("not a url", { host: "127.0.0.1", port: 4316 }), false);
});

test("wildcard desliga a checagem estrita de Host e Origin", () => {
  const config = { host: "0.0.0.0", port: 4316 };
  assert.equal(hostAllowed("evil.example", config), true);
  assert.equal(originAllowed("https://evil.example", config), true);
  assert.deepEqual(checkRequestSource({
    headers: { host: "evil.example", origin: "https://evil.example" }
  }, config), { ok: true });
});

test("checkRequestSource combina Host e Origin", () => {
  const config = { host: "127.0.0.1", port: 4316 };
  assert.deepEqual(checkRequestSource({
    headers: { host: "127.0.0.1:4316" }
  }, config), { ok: true });
  assert.deepEqual(checkRequestSource({
    headers: { host: "127.0.0.1:4316", origin: "http://127.0.0.1:4316" }
  }, config), { ok: true });
  assert.deepEqual(checkRequestSource({
    headers: { host: "evil.example", origin: "http://127.0.0.1:4316" }
  }, config), { ok: false, reason: "host" });
  assert.deepEqual(checkRequestSource({
    headers: { host: "127.0.0.1:4316", origin: "https://evil.example" }
  }, config), { ok: false, reason: "origin" });
});
