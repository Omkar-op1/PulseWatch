import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { createApp } from "../src/app.js";

async function withServer(t, fn) {
  const server = createServer(createApp());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  }));
  const address = server.address();
  await fn(`http://127.0.0.1:${address.port}`);
}

test("health endpoint returns an API liveness response", async (t) => {
  await withServer(t, async (base) => {
    const response = await fetch(`${base}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });

    const corsResponse = await fetch(`${base}/api/health`, {
      headers: { origin: "http://localhost:5173" }
    });
    assert.equal(corsResponse.headers.get("access-control-allow-origin"), "http://localhost:5173");
  });
});

test("health details reports runtime metadata even without database connection", async (t) => {
  await withServer(t, async (base) => {
    const response = await fetch(`${base}/api/health/details`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.retentionDays, 90);
    assert.equal(body.maxTimeoutMs, 5000);
    assert.equal(typeof body.uptimeSeconds, "number");
  });
});

test("service creation requires an explicit authorization confirmation", async (t) => {
  await withServer(t, async (base) => {
    const response = await fetch(`${base}/api/services`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Example API", url: "https://example.com/health", intervalMinutes: 5 })
    });
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /authorized to monitor/);
  });
});

test("validate-url endpoint blocks private and non-HTTP targets", async (t) => {
  await withServer(t, async (base) => {
    const localRes = await fetch(`${base}/api/validate-url`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "http://127.0.0.1/secret" })
    });
    assert.equal(localRes.status, 400);
    assert.equal((await localRes.json()).valid, false);

    const ftpRes = await fetch(`${base}/api/validate-url`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: "ftp://example.com/file" })
    });
    assert.equal(ftpRes.status, 400);
  });
});

test("bulk, update, export, and incident endpoints validate inputs strictly", async (t) => {
  await withServer(t, async (base) => {
    const badBulkAction = await fetch(`${base}/api/services/bulk`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "explode", ids: ["507f1f77bcf86cd799439011"] })
    });
    assert.equal(badBulkAction.status, 400);

    const emptyBulkIds = await fetch(`${base}/api/services/bulk`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "pause", ids: [] })
    });
    assert.equal(emptyBulkIds.status, 400);

    const badPatch = await fetch(`${base}/api/services/not-an-id`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ active: false })
    });
    assert.equal(badPatch.status, 400);

    const badExport = await fetch(`${base}/api/services/not-an-id/export?format=csv`);
    assert.equal(badExport.status, 400);

    const badIncident = await fetch(`${base}/api/incidents/not-an-id`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ acknowledged: true })
    });
    assert.equal(badIncident.status, 400);
  });
});
