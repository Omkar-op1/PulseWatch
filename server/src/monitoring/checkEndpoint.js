import http from "node:http";
import https from "node:https";
import { performance } from "node:perf_hooks";
import { createPinnedLookup } from "./pinnedLookup.js";
import { validateTargetUrl } from "./safeUrl.js";

const MAX_TIMEOUT_MS = 5000;
const MIN_TIMEOUT_MS = 1000;

function inspectCertificate(socket) {
  if (typeof socket?.getPeerCertificate !== "function") {
    return { tlsDaysRemaining: null, tlsIssuer: null };
  }
  try {
    const cert = socket.getPeerCertificate();
    let tlsDaysRemaining = null;
    if (cert?.valid_to) {
      const expiresAt = Date.parse(cert.valid_to);
      if (!Number.isNaN(expiresAt)) {
        tlsDaysRemaining = Math.max(0, Math.floor((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
      }
    }
    const rawIssuer = cert?.issuer?.O || cert?.issuer?.CN || null;
    const tlsIssuer = typeof rawIssuer === "string" ? rawIssuer.slice(0, 120) : null;
    return { tlsDaysRemaining, tlsIssuer };
  } catch {
    return { tlsDaysRemaining: null, tlsIssuer: null };
  }
}

export async function checkEndpoint(targetOrOptions) {
  const options = typeof targetOrOptions === "string" ? { url: targetOrOptions } : (targetOrOptions ?? {});
  const target = options.url;
  const method = options.method === "HEAD" ? "HEAD" : "GET";
  const expectedStatus = Number.isInteger(options.expectedStatus) ? options.expectedStatus : null;
  const latencyThresholdMs = Number.isFinite(options.latencyThresholdMs) && options.latencyThresholdMs >= 100
    ? options.latencyThresholdMs
    : 1500;
  const timeoutMs = Number.isFinite(options.timeoutMs)
    ? Math.min(MAX_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.round(options.timeoutMs)))
    : MAX_TIMEOUT_MS;

  const { url, addresses } = await validateTargetUrl(target);
  const selectedAddress = addresses[0];
  const client = url.protocol === "https:" ? https : http;
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const startedAt = performance.now();

  return new Promise((resolve) => {
    const request = client.request(
      {
        protocol: url.protocol,
        hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        headers: { "user-agent": "Pulsewatch/2.0 (+authorized endpoint monitor)", accept: "*/*" },
        agent: false,
        lookup: createPinnedLookup(selectedAddress.address)
      },
      (response) => {
        const statusCode = response.statusCode ?? null;
        const latencyMs = Math.round(performance.now() - startedAt);
        const tls = url.protocol === "https:" ? inspectCertificate(response.socket) : { tlsDaysRemaining: null, tlsIssuer: null };
        response.destroy();

        const isStatusOk = expectedStatus !== null
          ? statusCode === expectedStatus
          : statusCode !== null && statusCode >= 200 && statusCode < 400;

        let status = "up";
        let error = null;
        if (!isStatusOk) {
          status = "down";
          error = expectedStatus !== null
            ? `Expected HTTP ${expectedStatus}, got ${statusCode ?? "none"}`
            : `HTTP ${statusCode}`;
        } else if (latencyMs > latencyThresholdMs) {
          status = "degraded";
          error = `Slow response (${latencyMs} ms > ${latencyThresholdMs} ms threshold)`;
        }

        resolve({
          status,
          statusCode,
          latencyMs,
          error: error ? error.slice(0, 240) : null,
          ...tls
        });
      }
    );

    request.setTimeout(timeoutMs, () => request.destroy(new Error(`Request timed out after ${timeoutMs} ms`)));
    request.on("error", (error) =>
      resolve({
        status: "down",
        statusCode: null,
        latencyMs: Math.round(performance.now() - startedAt),
        error: error.message.slice(0, 240),
        tlsDaysRemaining: null,
        tlsIssuer: null
      })
    );
    request.end();
  });
}
