export function percentile(values, percentileValue) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.max(0, Math.ceil((percentileValue / 100) * sorted.length) - 1);
  return sorted[index];
}

export function isOperationalStatus(status) {
  return status === "up" || status === "degraded";
}

export function summarizeChecks(checks) {
  const latencies = checks.map((check) => check.latencyMs);
  const upCount = checks.filter((check) => isOperationalStatus(check.status)).length;

  return {
    uptimePercent: checks.length ? Math.round((upCount / checks.length) * 1000) / 10 : null,
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    samples: checks.length
  };
}

export function summarizeChecksDetailed(checks) {
  const base = summarizeChecks(checks);
  const latencies = checks.map((check) => check.latencyMs);
  let upCount = 0;
  let degradedCount = 0;
  let downCount = 0;

  for (const check of checks) {
    if (check.status === "up") upCount += 1;
    else if (check.status === "degraded") degradedCount += 1;
    else downCount += 1;
  }

  const avgLatency = latencies.length
    ? Math.round(latencies.reduce((sum, value) => sum + value, 0) / latencies.length)
    : null;

  return {
    ...base,
    p99: percentile(latencies, 99),
    avgLatency,
    minLatency: latencies.length ? Math.min(...latencies) : null,
    maxLatency: latencies.length ? Math.max(...latencies) : null,
    upCount,
    degradedCount,
    downCount
  };
}
