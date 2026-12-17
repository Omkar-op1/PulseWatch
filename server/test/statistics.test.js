import test from "node:test";
import assert from "node:assert/strict";
import { percentile, summarizeChecks, summarizeChecksDetailed } from "../src/monitoring/statistics.js";
import { isPublicAddress, validateTargetUrl } from "../src/monitoring/safeUrl.js";

test("percentile uses nearest-rank values and handles empty samples", () => {
  assert.equal(percentile([20, 5, 10, 40], 50), 10);
  assert.equal(percentile([], 95), null);
});

test("check summary reports sampled uptime and latency percentiles", () => {
  assert.deepEqual(
    summarizeChecks([
      { status: "up", latencyMs: 15 },
      { status: "down", latencyMs: 35 },
      { status: "up", latencyMs: 20 }
    ]),
    { uptimePercent: 66.7, p50: 20, p95: 35, samples: 3 }
  );
  assert.deepEqual(summarizeChecks([]), { uptimePercent: null, p50: null, p95: null, samples: 0 });
});

test("detailed check summary treats degraded as operational and computes tail metrics", () => {
  const result = summarizeChecksDetailed([
    { status: "up", latencyMs: 100 },
    { status: "degraded", latencyMs: 1800 },
    { status: "down", latencyMs: 5000 },
    { status: "up", latencyMs: 200 }
  ]);
  assert.equal(result.uptimePercent, 75);
  assert.equal(result.upCount, 2);
  assert.equal(result.degradedCount, 1);
  assert.equal(result.downCount, 1);
  assert.equal(result.minLatency, 100);
  assert.equal(result.maxLatency, 5000);
  assert.equal(result.p99, 5000);
  assert.equal(result.avgLatency, 1775);
  assert.equal(result.samples, 4);
});

test("public address guard rejects common private and reserved ranges", () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "172.20.1.2", "192.168.1.2", "169.254.1.1", "::1", "fc00::1"]) {
    assert.equal(isPublicAddress(address), false, `${address} should not be public`);
  }
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.equal(isPublicAddress("2606:4700:4700::1111"), true);
  assert.equal(isPublicAddress("2001:db8::1"), false);
  assert.equal(isPublicAddress("2002:7f00:1::1"), false);
});

test("target validation rejects local, credentialed, and non-HTTP destinations", async () => {
  await assert.rejects(validateTargetUrl("http://127.0.0.1/health"), /public IP/);
  await assert.rejects(validateTargetUrl("http://localhost/health"), /Local and private/);
  await assert.rejects(validateTargetUrl("ftp://example.com/health"), /Only HTTP and HTTPS/);
  await assert.rejects(validateTargetUrl("https://user:pass@example.com/health"), /embedded credentials/);
});
