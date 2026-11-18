import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import ts from "typescript";
import { SESSION_ERROR, CONNECTION_ERROR, jsonAPIOptions, normalizeAPIResponse } from "../app/api-response.ts";

const html = "<!DOCTYPE html><html><title>Sign in</title><body>Private page</body></html>";

test("JSON success is returned unchanged and remains readable by its caller", async () => {
  const response = Response.json({ note: { id: 5, back: "$x^2$" } }, { status: 201, headers: { "X-Request-ID": "note-save" } });
  assert.equal(await normalizeAPIResponse(response), response);
  assert.equal(response.bodyUsed, false);
  assert.equal(response.headers.get("X-Request-ID"), "note-save");
  assert.deepEqual(await response.json(), { note: { id: 5, back: "$x^2$" } });
});

test("structured JSON application errors preserve their message and status", async () => {
  for (const status of [400, 403, 404, 409, 429, 500, 503]) {
    const response = Response.json({ error: "Mensaje específico de Margen" }, { status });
    assert.equal(await normalizeAPIResponse(response), response);
    assert.equal(response.bodyUsed, false);
    assert.equal((await response.json()).error, "Mensaje específico de Margen");
  }
});

test("HTML success, empty bodies and broken JSON become safe JSON errors", async () => {
  for (const body of [html, "", "{\"note\":", "null", "[]", "true", '"not a response object"']) {
    const response = await normalizeAPIResponse(new Response(body, { headers: { "Content-Type": "text/html" } }));
    assert.equal(response.status, 502);
    assert.match(response.headers.get("Content-Type"), /application\/json/);
    assert.match(response.headers.get("Cache-Control"), /no-store/);
    const payload = await response.json();
    assert.match(payload.error, /tu texto sigue abierto/);
    assert.doesNotMatch(payload.error, /<!DOCTYPE|Private page|Unexpected token|<html>/);
  }
});

test("HTML gateway failures keep HTTP status but never expose a parser error", async () => {
  for (const status of [502, 503, 504]) {
    const response = await normalizeAPIResponse(new Response(html, { status }));
    assert.equal(response.status, status);
    assert.match((await response.json()).error, /respuesta válida del servidor/);
  }
});

test("authorization and rate-limiting HTML errors remain actionable", async () => {
  const forbidden = await normalizeAPIResponse(new Response(html, { status: 403 }));
  assert.equal(forbidden.status, 403);
  assert.match((await forbidden.json()).error, /cuenta no tiene acceso/);
  const limited = await normalizeAPIResponse(new Response(html, { status: 429 }));
  assert.equal(limited.status, 429);
  assert.match((await limited.json()).error, /demasiadas solicitudes/);
});

test("HTTP and opaque authentication redirects produce session errors without following them", async () => {
  const opaque = new Response(null);
  Object.defineProperty(opaque, "type", { value: "opaqueredirect" });
  for (const original of [new Response(html, { status: 302, headers: { Location: "/login" } }), opaque, Response.error()]) {
    const response = await normalizeAPIResponse(original);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, SESSION_ERROR);
  }
});

test("expired sessions are normalized even when a JSON body or followed sign-in page is present", async () => {
  const followed = new Response(html);
  Object.defineProperties(followed, { redirected: { value: true }, url: { value: "https://margen.test/signin-with-chatgpt?next=%2Fapi%2Fnotes" } });
  for (const original of [Response.json({ error: "Expired" }, { status: 401 }), followed]) {
    const response = await normalizeAPIResponse(original);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, SESSION_ERROR);
  }
});

test("DELETE's empty 204 response is a legitimate success, not a JSON parse error", async () => {
  const response = new Response(null, { status: 204 });
  assert.equal(await normalizeAPIResponse(response), response);
  assert.equal(response.bodyUsed, false);
});

test("API options request JSON without changing the body, method, signal or caller headers", () => {
  const controller = new AbortController();
  const body = JSON.stringify({ back: "Mi nota sin guardar" });
  const init = { method: "POST", body, signal: controller.signal, headers: { "Content-Type": "application/json", "X-Test": "keep" } };
  const options = jsonAPIOptions(init);
  assert.equal(options.headers.get("Accept"), "application/json");
  assert.equal(options.headers.get("Content-Type"), "application/json");
  assert.equal(options.headers.get("X-Test"), "keep");
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.redirect, "manual");
  assert.equal(options.method, "POST");
  assert.equal(options.body, body);
  assert.equal(options.signal, controller.signal);
  assert.equal(init.headers.Accept, undefined);
  const defaults = jsonAPIOptions();
  assert.equal(defaults.headers.get("Accept"), "application/json");
  assert.equal(defaults.redirect, "manual");
});

async function loadVaultStore() {
  const source = (await readFile(new URL("../app/vault-store.ts", import.meta.url), "utf8"))
    .replace('from "./vault-core"', `from "${new URL("../app/vault-core.ts", import.meta.url).href}"`)
    .replace('from "./api-response"', `from "${new URL("../app/api-response.ts", import.meta.url).href}"`);
  const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}#api-errors`);
}

test("actual vaultFetch normalizes a failed save once, without retrying a non-idempotent POST", async () => {
  const { vaultFetch } = await loadVaultStore();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return new Response(html, { status: 503 }); };
  const body = JSON.stringify({ bookKey: "test-only-book", kind: "comment", front: "Nota", back: "No perder este texto" });
  try {
    const response = await vaultFetch("/api/notes", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /tu texto sigue abierto/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.body, body);
    assert.equal(calls[0].init.headers.get("Accept"), "application/json");
    assert.equal(calls[0].init.redirect, "manual");
    assert.equal(calls[0].init.credentials, "same-origin");
  } finally { globalThis.fetch = originalFetch; }
});

test("actual vaultFetch reports network failure without retry and preserves explicit cancellation", async () => {
  const { vaultFetch } = await loadVaultStore();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new TypeError("Failed to fetch"); };
  try {
    await assert.rejects(vaultFetch("/api/notes", { method: "POST", body: "{}" }), { message: CONNECTION_ERROR });
    assert.equal(calls, 1);
    const abort = new DOMException("User cancelled", "AbortError");
    globalThis.fetch = async () => { calls++; throw abort; };
    await assert.rejects(vaultFetch("/api/assistant", { method: "POST", body: "{}" }), (error) => error === abort);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = originalFetch; }
});
