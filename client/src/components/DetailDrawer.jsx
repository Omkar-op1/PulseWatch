import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Clock,
  Download,
  ExternalLink,
  LoaderCircle,
  Lock,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Star,
  Trash2,
  X
} from "lucide-react";
import { api, getErrorMessage, getExportUrl } from "../api.js";
import {
  formatDateTime,
  formatDuration,
  formatLatency,
  formatRelativeTime,
  formatTimeSeconds,
  getStatusMeta
} from "../utils/format.js";
import { LatencyAreaChart } from "./Charts.jsx";

function httpCodeClass(code) {
  if (code == null) return "err";
  if (code >= 200 && code < 300) return "s2xx";
  if (code >= 300 && code < 400) return "s3xx";
  if (code >= 400 && code < 500) return "s4xx";
  return "s5xx";
}

export default function DetailDrawer({
  service,
  busyCheck,
  onClose,
  onCheck,
  onToggle,
  onStar,
  onEdit,
  onDelete
}) {
  const [range, setRange] = useState("24h");
  const [historyFilter, setHistoryFilter] = useState("all");
  const [history, setHistory] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api
      .get(`/services/${service._id}/history?range=${range}&limit=120`)
      .then(({ data }) => {
        if (active) setHistory(data);
      })
      .catch((requestError) => {
        if (active) setError(getErrorMessage(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [service._id, range, service.lastCheckedAt]);

  const meta = getStatusMeta(service.lastStatus);
  const stats = history?.detailedStats || service.stats || {};
  const checks = history?.checks || service.recentChecks || [];
  const filteredChecks = useMemo(
    () => (historyFilter === "all" ? checks : checks.filter((c) => c.status === historyFilter)),
    [checks, historyFilter]
  );

  return (
    <div className="drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={`${service.name} details`}>
        <div className="drawer-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="mini-badge group">{service.group || "General"}</span>
              <span className="mini-badge mono">{service.method || "GET"}</span>
              <span className={`status-pill ${meta.tone}`}>
                <span className="dot" />
                {meta.label}
              </span>
              {!service.active && <span className="mini-badge paused">Paused</span>}
            </div>
            <h2 style={{ marginTop: 9 }}>{service.name}</h2>
            <a className="drawer-url" href={service.url} target="_blank" rel="noreferrer">
              {service.url}
              <ExternalLink size={12} />
            </a>
            {service.description && (
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6 }}>{service.description}</p>
            )}
          </div>
          <button className="icon-btn bordered" onClick={onClose} aria-label="Close details">
            <X size={17} />
          </button>
        </div>

        <div className="drawer-actions">
          <button className="btn primary sm" disabled={busyCheck} onClick={() => onCheck(service)}>
            {busyCheck ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
            Check now
          </button>
          <button className="btn secondary sm" onClick={() => onToggle(service)}>
            {service.active ? <Pause size={14} /> : <Play size={14} />}
            {service.active ? "Pause" : "Resume"}
          </button>
          <button className="btn secondary sm" onClick={() => onEdit(service)}>
            <Pencil size={14} />
            Edit
          </button>
          <button
            className={`icon-btn bordered ${service.starred ? "active-star" : ""}`}
            style={{ width: 31, height: 31 }}
            onClick={() => onStar(service)}
            title={service.starred ? "Unpin monitor" : "Pin monitor to top"}
            aria-label={service.starred ? "Unpin monitor" : "Pin monitor"}
          >
            <Star size={14} fill={service.starred ? "currentColor" : "none"} />
          </button>
          <a
            className="btn secondary sm"
            href={getExportUrl(service._id, "csv", range === "90d" ? "90d" : range)}
            download
          >
            <Download size={14} />
            CSV
          </a>
          <button
            className="btn danger-outline sm"
            style={{ marginLeft: "auto" }}
            onClick={() => onDelete(service)}
          >
            <Trash2 size={14} />
          </button>
        </div>

        {service.openIncident && (
          <div className={`alert-box ${service.openIncident.type === "degraded" ? "warning" : ""}`}>
            <AlertTriangle size={16} style={{ flex: "0 0 auto" }} />
            <div>
              <strong>Active {service.openIncident.type} incident</strong>
              <span style={{ display: "block", fontSize: 12, opacity: 0.9 }}>
                {service.openIncident.reason || "Check failing"} · started {formatRelativeTime(service.openIncident.startedAt)}
              </span>
            </div>
          </div>
        )}

        <div className="drawer-status-strip">
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <Clock size={15} style={{ color: "var(--text-faint)" }} />
            <div style={{ fontSize: 12.5 }}>
              <strong>Every {service.intervalMinutes} min</strong>
              <span style={{ color: "var(--text-muted)" }}> · last checked {formatRelativeTime(service.lastCheckedAt)}</span>
            </div>
          </div>
          {service.tlsDaysRemaining != null && (
            <span className={`mini-badge ${service.tlsDaysRemaining <= 21 ? "ssl-warn" : "ssl-ok"}`}>
              <Lock size={11} />
              TLS {service.tlsDaysRemaining}d left
            </span>
          )}
        </div>

        {service.tags?.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {service.tags.map((tag) => (
              <span key={tag} className="mini-badge mono">#{tag}</span>
            ))}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <h3 style={{ fontSize: 14, fontWeight: 700 }}>Performance window</h3>
          <div className="segmented">
            {["24h", "7d", "30d", "90d"].map((r) => (
              <button key={r} className={range === r ? "active" : ""} onClick={() => setRange(r)}>
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="drawer-metrics-grid">
          <div className="mini-stat">
            <span>Uptime ({range})</span>
            <strong style={{ color: stats.uptimePercent >= 99 ? "var(--healthy-text)" : stats.uptimePercent >= 95 ? "var(--warning-text)" : stats.uptimePercent != null ? "var(--offline-text)" : "var(--text)" }}>
              {stats.uptimePercent == null ? "—" : `${stats.uptimePercent}%`}
            </strong>
          </div>
          <div className="mini-stat">
            <span>p50 Latency</span>
            <strong>{formatLatency(stats.p50)}</strong>
          </div>
          <div className="mini-stat">
            <span>p95 Latency</span>
            <strong>{formatLatency(stats.p95)}</strong>
          </div>
          <div className="mini-stat">
            <span>p99 Latency</span>
            <strong>{formatLatency(stats.p99)}</strong>
          </div>
          <div className="mini-stat">
            <span>Avg Latency</span>
            <strong>{formatLatency(stats.avgLatency)}</strong>
          </div>
          <div className="mini-stat">
            <span>Samples</span>
            <strong>{stats.samples ?? 0}</strong>
          </div>
        </div>

        <div style={{ padding: "14px 12px 10px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--surface-sunken)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, padding: "0 4px" }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>Response time trend (ms)</span>
            <span className="mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>
              min {formatLatency(stats.minLatency)} · max {formatLatency(stats.maxLatency)}
            </span>
          </div>
          <LatencyAreaChart checks={checks} thresholdMs={service.latencyThresholdMs} height={190} />
        </div>

        {history?.incidents?.length > 0 && (
          <div style={{ display: "grid", gap: 8 }}>
            <h3 style={{ fontSize: 14, fontWeight: 700 }}>Recent incidents ({history.incidents.length})</h3>
            <div style={{ display: "grid", gap: 6 }}>
              {history.incidents.slice(0, 4).map((inc) => (
                <div
                  key={inc._id}
                  style={{
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    background: "var(--surface-sunken)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    fontSize: 12
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span className={`status-pill ${inc.status === "open" ? "offline" : "healthy"}`} style={{ marginRight: 8 }}>
                      {inc.status === "open" ? "Open" : "Resolved"}
                    </span>
                    <span style={{ color: "var(--text-secondary)" }}>{inc.reason || inc.type}</span>
                  </div>
                  <span className="mono" style={{ color: "var(--text-faint)", whiteSpace: "nowrap" }}>
                    {inc.durationSeconds != null ? formatDuration(inc.durationSeconds) : formatRelativeTime(inc.startedAt)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <h3 style={{ fontSize: 14, fontWeight: 700 }}>Check history</h3>
            <div className="segmented">
              {[["all", "All"], ["up", "Up"], ["degraded", "Slow"], ["down", "Down"]].map(([val, label]) => (
                <button key={val} className={historyFilter === val ? "active" : ""} onClick={() => setHistoryFilter(val)}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          {error && <div className="alert-box">{error}</div>}
          {loading && !history ? (
            <div style={{ display: "grid", gap: 8 }}>
              {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 38 }} />)}
            </div>
          ) : !filteredChecks.length ? (
            <div className="empty-state compact" style={{ border: "1px dashed var(--border)", borderRadius: 12 }}>
              <p style={{ margin: 0 }}>No checks match this filter yet.</p>
            </div>
          ) : (
            <div className="history-list">
              {filteredChecks.slice(0, 60).map((check) => (
                <div className="history-row" key={check._id} title={formatDateTime(check.checkedAt)}>
                  <span className={`pulse-dot ${check.status}`} />
                  <span className={`http-code ${httpCodeClass(check.statusCode)}`}>
                    {check.statusCode ?? "ERR"}
                  </span>
                  <span className="history-msg">
                    {check.status === "up"
                      ? `Endpoint responded${check.source === "manual" ? " (manual)" : ""}`
                      : check.error || "Check failed"}
                  </span>
                  <span className="history-latency">{formatLatency(check.latencyMs)}</span>
                  <span className="history-time">{formatTimeSeconds(check.checkedAt)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

