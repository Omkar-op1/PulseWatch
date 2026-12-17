import { useId, useMemo, useState } from "react";
import { formatBucketLabel, formatDateTime, formatLatency } from "../utils/format.js";

/**
 * Compact sparkline with subtle gradient fill for table rows & cards.
 */
export function Sparkline({ checks = [], tone = "healthy", width = 108, height = 28, fluid = false }) {
  const gradId = useId();
  const points = useMemo(() => {
    const ordered = [...checks].reverse();
    if (ordered.length < 2) return null;
    const values = ordered.map((c) => c.latencyMs ?? 0);
    const max = Math.max(...values, 10);
    const min = Math.min(...values, 0);
    const span = Math.max(max - min, 1);
    const padY = 4;
    const coords = values.map((v, i) => ({
      x: (i / (values.length - 1)) * width,
      y: height - padY - ((v - min) / span) * (height - padY * 2)
    }));
    const line = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const area = `${line} L${width},${height} L0,${height} Z`;
    const last = coords[coords.length - 1];
    return { line, area, last };
  }, [checks, width, height]);

  const stroke =
    tone === "offline"
      ? "var(--offline)"
      : tone === "warning"
        ? "var(--warning)"
        : tone === "pending"
          ? "var(--pending)"
          : "var(--accent-strong)";

  if (!points) {
    return (
      <svg
        className="sparkline-svg"
        width={fluid ? "100%" : width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio={fluid ? "none" : undefined}
        aria-hidden="true"
      >
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="var(--border-strong)" strokeDasharray="3 3" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </svg>
    );
  }

  return (
    <svg
      className="sparkline-svg"
      width={fluid ? "100%" : width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : undefined}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={points.area} fill={`url(#${gradId})`} />
      <path d={points.line} fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {!fluid && <circle cx={points.last.x} cy={points.last.y} r="2.6" fill={stroke} />}
    </svg>
  );
}

function formatAxisMs(value) {
  if (value >= 1000) return `${(value / 1000).toFixed(value % 1000 === 0 ? 0 : 1)}s`;
  return `${Math.round(value)}`;
}

/**
 * Interactive latency area chart with optional threshold line & hover tooltip.
 */
export function LatencyAreaChart({ checks = [], thresholdMs = null, height = 210 }) {
  const gradId = useId();
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 640;
  const pad = { top: 18, right: 16, bottom: 26, left: 52 };
  const plotW = w - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const series = useMemo(() => [...checks].reverse(), [checks]);

  const chart = useMemo(() => {
    if (!series.length) return null;
    const rawMax = Math.max(...series.map((c) => c.latencyMs ?? 0), thresholdMs ? Math.min(thresholdMs * 1.15, 5000) : 0, 50);
    const maxVal = Math.ceil(rawMax / 50) * 50;

    const coords = series.map((item, idx) => {
      const x = series.length === 1 ? pad.left + plotW / 2 : pad.left + (idx / (series.length - 1)) * plotW;
      const y = pad.top + plotH - ((item.latencyMs ?? 0) / maxVal) * plotH;
      return { x, y, item };
    });

    const linePath = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
    const areaPath =
      coords.length > 1
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${pad.top + plotH} L${coords[0].x.toFixed(1)},${pad.top + plotH} Z`
        : "";
    const thresholdY = thresholdMs && thresholdMs <= maxVal
      ? pad.top + plotH - (thresholdMs / maxVal) * plotH
      : null;

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      value: Math.round(maxVal * t),
      y: pad.top + plotH - t * plotH
    }));

    return { coords, linePath, areaPath, thresholdY, yTicks, maxVal };
  }, [series, thresholdMs, plotW, plotH, pad.left, pad.top]);

  if (!chart) {
    return (
      <div className="empty-state compact" style={{ border: "1px dashed var(--border)", borderRadius: 12 }}>
        <p style={{ margin: 0 }}>Not enough check samples yet to render latency history.</p>
      </div>
    );
  }

  const hovered = hoverIdx != null ? chart.coords[hoverIdx] : null;
  const firstTime = formatDateTime(series[0].checkedAt);
  const lastTime = formatDateTime(series[series.length - 1].checkedAt);

  return (
    <div
      className="chart-wrap"
      onMouseLeave={() => setHoverIdx(null)}
    >
      <svg viewBox={`0 0 ${w} ${height}`} width="100%" style={{ display: "block", maxHeight: height }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {chart.yTicks.map((tick) => (
          <g key={tick.value}>
            <line
              x1={pad.left}
              x2={w - pad.right}
              y1={tick.y}
              y2={tick.y}
              stroke="var(--chart-grid)"
              strokeWidth="1"
            />
            <text
              x={pad.left - 8}
              y={tick.y + 4}
              textAnchor="end"
              fill="var(--text-faint)"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
            >
              {formatAxisMs(tick.value)}
            </text>
          </g>
        ))}

        {chart.thresholdY != null && (
          <g>
            <line
              x1={pad.left}
              x2={w - pad.right}
              y1={chart.thresholdY}
              y2={chart.thresholdY}
              stroke="var(--warning)"
              strokeDasharray="5 4"
              strokeWidth="1.2"
              opacity="0.78"
            />
            <text
              x={w - pad.right}
              y={chart.thresholdY - 5}
              textAnchor="end"
              fill="var(--warning-text)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {thresholdMs}ms threshold
            </text>
          </g>
        )}

        {chart.areaPath && <path d={chart.areaPath} fill={`url(#${gradId})`} />}
        {chart.coords.length > 1 && (
          <path d={chart.linePath} fill="none" stroke="var(--accent-strong)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
        )}

        {chart.coords.map((pt, idx) => {
          const isBad = pt.item.status === "down" || pt.item.status === "degraded";
          const isHovered = idx === hoverIdx;
          if (!isBad && !isHovered && chart.coords.length > 36) return null;
          const fill =
            pt.item.status === "down"
              ? "var(--offline)"
              : pt.item.status === "degraded"
                ? "var(--warning)"
                : "var(--accent-strong)";
          return (
            <circle
              key={`${pt.item._id || idx}`}
              cx={pt.x}
              cy={pt.y}
              r={isHovered ? 5 : isBad ? 3.8 : 2.6}
              fill={fill}
              stroke="var(--surface)"
              strokeWidth="1.5"
            />
          );
        })}

        {hovered && (
          <line
            x1={hovered.x}
            x2={hovered.x}
            y1={pad.top}
            y2={pad.top + plotH}
            stroke="var(--border-strong)"
            strokeDasharray="3 3"
          />
        )}

        {/* X labels */}
        <text x={pad.left} y={height - 6} fill="var(--text-faint)" fontSize="10" fontFamily="var(--font-mono)">
          {firstTime}
        </text>
        <text x={w - pad.right} y={height - 6} textAnchor="end" fill="var(--text-faint)" fontSize="10" fontFamily="var(--font-mono)">
          {lastTime}
        </text>

        {/* Hit targets */}
        {chart.coords.map((pt, idx) => {
          const bandW = Math.max(8, plotW / Math.max(chart.coords.length, 1));
          return (
            <rect
              key={`hit-${idx}`}
              x={pt.x - bandW / 2}
              y={pad.top}
              width={bandW}
              height={plotH}
              fill="transparent"
              style={{ cursor: "crosshair" }}
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>

      {hovered && (
        <div
          className="chart-tooltip"
          style={{
            left: `${Math.min(86, Math.max(14, (hovered.x / w) * 100))}%`,
            top: `${Math.max(14, (hovered.y / height) * 100)}%`
          }}
        >
          <strong>{formatLatency(hovered.item.latencyMs)} · {hovered.item.status.toUpperCase()}</strong>
          <span>{hovered.item.statusCode ? `HTTP ${hovered.item.statusCode}` : (hovered.item.error || "Check failed")}</span>
          <span>{formatDateTime(hovered.item.checkedAt)}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Multi-bucket Analytics timeline (stacked check bars + average latency line).
 */
export function FleetTimelineChart({ timeline = [], range = "24h", mode = "latency", height = 240 }) {
  const gradId = useId();
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 720;
  const pad = { top: 20, right: 16, bottom: 28, left: 52 };
  const plotW = w - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (!timeline.length) {
    return (
      <div className="empty-state compact" style={{ border: "1px dashed var(--border)", borderRadius: 12 }}>
        <p style={{ margin: 0 }}>No telemetry buckets recorded for this period yet.</p>
      </div>
    );
  }

  const slotW = plotW / timeline.length;
  const barW = Math.max(4, Math.min(20, slotW * 0.62));

  if (mode === "volume") {
    const maxTotal = Math.max(...timeline.map((b) => b.total || 0), 4);
    const yTicks = [0, 0.5, 1].map((t) => ({ value: Math.round(maxTotal * t), y: pad.top + plotH - t * plotH }));
    const hovered = hoverIdx != null ? timeline[hoverIdx] : null;
    const hoveredX = hoverIdx != null ? pad.left + (hoverIdx + 0.5) * slotW : 0;

    return (
      <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
        <svg viewBox={`0 0 ${w} ${height}`} width="100%" style={{ display: "block", maxHeight: height }}>
          {yTicks.map((t) => (
            <g key={t.value}>
              <line x1={pad.left} x2={w - pad.right} y1={t.y} y2={t.y} stroke="var(--chart-grid)" />
              <text x={pad.left - 8} y={t.y + 4} textAnchor="end" fill="var(--text-faint)" fontSize="10.5" fontFamily="var(--font-mono)">
                {t.value}
              </text>
            </g>
          ))}
          {timeline.map((bucket, idx) => {
            const cx = pad.left + (idx + 0.5) * slotW;
            const x = cx - barW / 2;
            const upH = (bucket.up / maxTotal) * plotH;
            const degH = (bucket.degraded / maxTotal) * plotH;
            const downH = (bucket.down / maxTotal) * plotH;
            const base = pad.top + plotH;
            return (
              <g key={bucket.timestamp} onMouseEnter={() => setHoverIdx(idx)} style={{ cursor: "pointer" }}>
                <rect x={pad.left + idx * slotW} y={pad.top} width={slotW} height={plotH} fill={hoverIdx === idx ? "var(--surface-hover)" : "transparent"} />
                {upH > 0 && <rect x={x} y={base - upH} width={barW} height={upH} rx="2" fill="var(--healthy)" opacity="0.9" />}
                {degH > 0 && <rect x={x} y={base - upH - degH} width={barW} height={degH} rx="2" fill="var(--warning)" opacity="0.95" />}
                {downH > 0 && <rect x={x} y={base - upH - degH - downH} width={barW} height={downH} rx="2" fill="var(--offline)" opacity="0.95" />}
              </g>
            );
          })}
          {[0, Math.floor(timeline.length / 2), timeline.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((idx) => (
            <text
              key={`lbl-${idx}`}
              x={pad.left + (idx + 0.5) * slotW}
              y={height - 7}
              textAnchor={idx === 0 ? "start" : idx === timeline.length - 1 ? "end" : "middle"}
              fill="var(--text-faint)"
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {formatBucketLabel(timeline[idx].timestamp, range)}
            </text>
          ))}
        </svg>
        {hovered && (
          <div className="chart-tooltip" style={{ left: `${Math.min(86, Math.max(14, (hoveredX / w) * 100))}%`, top: "24%" }}>
            <strong>{formatBucketLabel(hovered.timestamp, range)}</strong>
            <span>Up: {hovered.up} · Degraded: {hovered.degraded} · Down: {hovered.down}</span>
            <span>Uptime: {hovered.uptimePercent == null ? "—" : `${hovered.uptimePercent}%`}</span>
          </div>
        )}
      </div>
    );
  }

  // Latency line mode
  const validPoints = timeline
    .map((bucket, idx) => ({ bucket, idx }))
    .filter(({ bucket }) => bucket.avgLatency != null);

  if (!validPoints.length) {
    return (
      <div className="empty-state compact" style={{ border: "1px dashed var(--border)", borderRadius: 12 }}>
        <p style={{ margin: 0 }}>Run a check on a monitor to populate response-time telemetry.</p>
      </div>
    );
  }

  const maxLat = Math.max(Math.ceil(Math.max(...validPoints.map((p) => p.bucket.avgLatency), 60) / 50) * 50, 50);
  const coords = validPoints.map(({ bucket, idx }) => ({
    x: pad.left + (idx + 0.5) * slotW,
    y: pad.top + plotH - (bucket.avgLatency / maxLat) * plotH,
    bucket,
    idx
  }));
  const line = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const area = coords.length > 1
    ? `${line} L${coords[coords.length - 1].x.toFixed(1)},${pad.top + plotH} L${coords[0].x.toFixed(1)},${pad.top + plotH} Z`
    : "";
  const hovered = hoverIdx != null ? coords.find((c) => c.idx === hoverIdx) : null;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ value: Math.round(maxLat * t), y: pad.top + plotH - t * plotH }));

  return (
    <div className="chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg viewBox={`0 0 ${w} ${height}`} width="100%" style={{ display: "block", maxHeight: height }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--info)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--info)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {yTicks.map((t) => (
          <g key={t.value}>
            <line x1={pad.left} x2={w - pad.right} y1={t.y} y2={t.y} stroke="var(--chart-grid)" />
            <text x={pad.left - 8} y={t.y + 4} textAnchor="end" fill="var(--text-faint)" fontSize="10.5" fontFamily="var(--font-mono)">
              {formatAxisMs(t.value)}
            </text>
          </g>
        ))}
        {area && <path d={area} fill={`url(#${gradId})`} />}
        {coords.length > 1 && (
          <path d={line} fill="none" stroke="var(--info)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        )}
        {coords.map((pt) => (
          <circle
            key={pt.bucket.timestamp}
            cx={pt.x}
            cy={pt.y}
            r={hoverIdx === pt.idx ? 5 : 3.2}
            fill={pt.bucket.down > 0 ? "var(--offline)" : pt.bucket.degraded > 0 ? "var(--warning)" : "var(--info)"}
            stroke="var(--surface)"
            strokeWidth="1.6"
            style={{ cursor: "crosshair" }}
            onMouseEnter={() => setHoverIdx(pt.idx)}
          />
        ))}
        {[0, Math.floor(timeline.length / 2), timeline.length - 1].filter((v, i, a) => a.indexOf(v) === i).map((idx) => (
          <text
            key={`lbl-${idx}`}
            x={pad.left + (idx + 0.5) * slotW}
            y={height - 7}
            textAnchor={idx === 0 ? "start" : idx === timeline.length - 1 ? "end" : "middle"}
            fill="var(--text-faint)"
            fontSize="10"
            fontFamily="var(--font-mono)"
          >
            {formatBucketLabel(timeline[idx].timestamp, range)}
          </text>
        ))}
      </svg>
      {hovered && (
        <div
          className="chart-tooltip"
          style={{
            left: `${Math.min(86, Math.max(14, (hovered.x / w) * 100))}%`,
            top: `${Math.max(14, (hovered.y / height) * 100)}%`
          }}
        >
          <strong>Avg {formatLatency(hovered.bucket.avgLatency)}</strong>
          <span>{formatBucketLabel(hovered.bucket.timestamp, range)}</span>
          <span>{hovered.bucket.total} checks · {hovered.bucket.uptimePercent ?? "—"}% up</span>
        </div>
      )}
    </div>
  );
}

/**
 * Donut chart for HTTP status code distribution.
 */
export function StatusCodeDonut({ codes = {} }) {
  const entries = [
    { key: "2xx", label: "2xx Success", value: codes["2xx"] || 0, color: "var(--healthy)" },
    { key: "3xx", label: "3xx Redirect", value: codes["3xx"] || 0, color: "var(--info)" },
    { key: "4xx", label: "4xx Client Err", value: codes["4xx"] || 0, color: "var(--warning)" },
    { key: "5xx", label: "5xx Server Err", value: codes["5xx"] || 0, color: "var(--offline)" },
    { key: "error", label: "Network / Timeout", value: codes.error || 0, color: "var(--violet)" }
  ];

  const total = entries.reduce((sum, item) => sum + item.value, 0);
  const size = 148;
  const stroke = 18;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;

  return (
    <div className="donut-layout">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "0 0 auto" }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="var(--surface-sunken)" strokeWidth={stroke} />
        {total > 0 &&
          entries.filter((e) => e.value > 0).map((entry) => {
            const length = (entry.value / total) * circumference;
            const seg = (
              <circle
                key={entry.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={entry.color}
                strokeWidth={stroke}
                strokeDasharray={`${Math.max(length - 2, 1)} ${circumference}`}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            offset += length;
            return seg;
          })}
        <text x="50%" y="48%" textAnchor="middle" fill="var(--text)" fontSize="22" fontWeight="800" fontFamily="var(--font-mono)">
          {total}
        </text>
        <text x="50%" y="63%" textAnchor="middle" fill="var(--text-faint)" fontSize="10.5">
          total checks
        </text>
      </svg>

      <div className="donut-list">
        {entries.map((entry) => (
          <div key={entry.key} className="donut-list-row">
            <span className="legend-item">
              <span className="legend-swatch" style={{ background: entry.color }} />
              {entry.label}
            </span>
            <strong>{entry.value}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Horizontal comparison bar chart for service p50 vs p95 latency.
 */
export function PercentileBars({ services = [] }) {
  const withData = services
    .filter((s) => s.p50 != null || s.p95 != null)
    .sort((a, b) => (b.p95 || 0) - (a.p95 || 0))
    .slice(0, 8);

  if (!withData.length) {
    return (
      <div className="empty-state compact" style={{ border: "1px dashed var(--border)", borderRadius: 12 }}>
        <p style={{ margin: 0 }}>Latency percentiles will appear once checks complete.</p>
      </div>
    );
  }

  const maxVal = Math.max(...withData.map((s) => s.p95 || s.p50 || 0), 50);

  return (
    <div style={{ display: "grid", gap: 13 }}>
      {withData.map((svc) => (
        <div key={svc._id} style={{ display: "grid", gap: 5 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
            <strong style={{ color: "var(--text)", fontWeight: 600 }}>{svc.name}</strong>
            <span className="mono" style={{ color: "var(--text-muted)", fontSize: 11.5 }}>
              p50 {formatLatency(svc.p50)} · p95 {formatLatency(svc.p95)}
            </span>
          </div>
          <div style={{ position: "relative", height: 10, borderRadius: 999, background: "var(--surface-sunken)", overflow: "hidden" }}>
            <div
              title={`p95: ${formatLatency(svc.p95)}`}
              style={{
                position: "absolute",
                inset: "0 auto 0 0",
                width: `${Math.min(100, ((svc.p95 || 0) / maxVal) * 100)}%`,
                background: "var(--violet)",
                opacity: 0.55,
                borderRadius: 999
              }}
            />
            <div
              title={`p50: ${formatLatency(svc.p50)}`}
              style={{
                position: "absolute",
                inset: "0 auto 0 0",
                width: `${Math.min(100, ((svc.p50 || 0) / maxVal) * 100)}%`,
                background: "var(--accent)",
                borderRadius: 999
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

