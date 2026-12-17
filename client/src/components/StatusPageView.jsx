import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Gauge,
  RefreshCw
} from "lucide-react";
import { api, getErrorMessage } from "../api.js";
import {
  formatDateTime,
  formatDuration,
  formatLatency,
  formatRelativeTime,
  getStatusMeta
} from "../utils/format.js";

const OVERALL_COPY = {
  operational: {
    title: "All systems operational",
    subtitle: "Every active monitor is responding within expected parameters."
  },
  degraded: {
    title: "Degraded performance",
    subtitle: "One or more services are responding slower than their latency threshold."
  },
  partial_outage: {
    title: "Partial system outage",
    subtitle: "Some monitored services are currently unreachable."
  },
  major_outage: {
    title: "Major system outage",
    subtitle: "All active monitored services are currently down."
  },
  unknown: {
    title: "No active monitors yet",
    subtitle: "Add an endpoint monitor to populate your public status page."
  }
};

export default function StatusPageView({ refreshSignal, standalone = false, onExitStandalone, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { data: result } = await api.get("/status");
      setData(result);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshSignal]);

  function copyLink() {
    const shareUrl = `${window.location.origin}${window.location.pathname}?view=status`;
    navigator.clipboard?.writeText(shareUrl).then(() => {
      setCopied(true);
      notify?.({ tone: "success", title: "Status page link copied", message: shareUrl });
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  const overallKey = data?.overallStatus || "unknown";
  const hero = OVERALL_COPY[overallKey] || OVERALL_COPY.unknown;

  return (
    <div style={{ minHeight: standalone ? "100vh" : "auto", background: standalone ? "var(--bg)" : "transparent" }}>
      {standalone && (
        <header className="standalone-status-bar">
          <div className="brand">
            <span className="brand-mark"><Activity size={18} strokeWidth={2.4} /></span>
            <span>pulse<span className="brand-accent">watch</span> <span style={{ fontWeight: 500, color: "var(--text-muted)", fontSize: 14 }}>/ Status</span></span>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn secondary sm" onClick={load}>
              <RefreshCw size={14} className={loading ? "spin" : ""} /> Refresh
            </button>
            {onExitStandalone && (
              <button className="btn primary sm" onClick={onExitStandalone}>
                Open dashboard
              </button>
            )}
          </div>
        </header>
      )}

      <div className="content-wrap">
        {!standalone && (
          <section className="page-header">
            <div>
              <span className="eyebrow">Public Preview</span>
              <h1>Status page</h1>
              <p>A clean, shareable uptime overview of your active monitored services.</p>
            </div>
            <div className="page-header-actions">
              <button className="btn secondary sm" onClick={copyLink}>
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied!" : "Copy share link"}
              </button>
              <a
                className="btn secondary sm"
                href={`${window.location.pathname}?view=status`}
                target="_blank"
                rel="noreferrer"
              >
                Open standalone <ExternalLink size={13} />
              </a>
              <button className="btn secondary sm" onClick={load} disabled={loading}>
                <RefreshCw size={14} className={loading ? "spin" : ""} />
              </button>
            </div>
          </section>
        )}

        <div className="status-page-shell">
          {error && <div className="alert-box">{error}</div>}

          {loading && !data ? (
            <div style={{ display: "grid", gap: 16 }}>
              <div className="skeleton" style={{ height: 112 }} />
              <div className="skeleton" style={{ height: 220 }} />
            </div>
          ) : (
            <>
              <section className={`status-hero ${overallKey}`}>
                <div className="status-hero-left">
                  <div className="status-hero-icon">
                    {overallKey === "operational" ? (
                      <CheckCircle2 size={28} />
                    ) : overallKey === "degraded" ? (
                      <Gauge size={28} />
                    ) : overallKey === "unknown" ? (
                      <Activity size={28} />
                    ) : (
                      <AlertTriangle size={28} />
                    )}
                  </div>
                  <div>
                    <h2>{hero.title}</h2>
                    <p>{hero.subtitle}</p>
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div className="mono" style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>
                    {data?.totals?.operational ?? 0} / {data?.totals?.monitored ?? 0} operational
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 3 }}>
                    Updated {formatRelativeTime(data?.generatedAt)}
                  </div>
                </div>
              </section>

              {(data?.groups || []).map((group) => (
                <section key={group.name} className="status-group-card">
                  <div className="status-group-head">
                    <span>{group.name}</span>
                    <span className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {group.services.length} service{group.services.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {group.services.map((service) => {
                    const meta = getStatusMeta(service.lastStatus);
                    const bars = service.bars || [];
                    const padCount = Math.max(0, 30 - bars.length);
                    return (
                      <div key={service._id} className="status-service-item">
                        <div className="status-service-row">
                          <div>
                            <h3>{service.name}</h3>
                            {service.description && <p>{service.description}</p>}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                              {service.stats?.uptimePercent == null ? "—" : `${service.stats.uptimePercent}%`}
                            </span>
                            <span className={`status-pill ${meta.tone}`}>
                              <span className="dot" />
                              {meta.label}
                            </span>
                          </div>
                        </div>

                        <div className="status-bar-track" aria-label="Recent check timeline">
                          {Array.from({ length: padCount }).map((_, i) => (
                            <i key={`pad-${i}`} title="No data yet" />
                          ))}
                          {bars.map((bar, i) => (
                            <i
                              key={`${bar.checkedAt}-${i}`}
                              className={bar.status}
                              title={`${bar.status.toUpperCase()} · ${formatLatency(bar.latencyMs)} · ${formatDateTime(bar.checkedAt)}`}
                            />
                          ))}
                        </div>

                        <div className="status-bar-legend">
                          <span>Older samples</span>
                          <span>Avg {formatLatency(service.stats?.avgLatency)}</span>
                          <span>Latest ({formatRelativeTime(service.lastCheckedAt)})</span>
                        </div>
                      </div>
                    );
                  })}
                </section>
              ))}

              <section className="status-group-card">
                <div className="status-group-head">
                  <span>Recent incident history</span>
                  <span className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    Last {data?.incidents?.length ?? 0}
                  </span>
                </div>
                {!data?.incidents?.length ? (
                  <div className="empty-state compact">
                    <CheckCircle2 size={22} style={{ color: "var(--healthy-text)", marginBottom: 8 }} />
                    <p style={{ margin: 0 }}>No incidents have been reported recently.</p>
                  </div>
                ) : (
                  <div>
                    {data.incidents.map((inc) => (
                      <div key={inc._id} className="status-service-item">
                        <div className="status-service-row">
                          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
                            <h3>{inc.serviceName}</h3>
                            <span className={`status-pill ${inc.status === "open" ? (inc.type === "degraded" ? "warning" : "offline") : "healthy"}`}>
                              {inc.status === "open" ? "Investigating" : "Resolved"}
                            </span>
                          </div>
                          <span className="mono" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
                            {inc.durationSeconds != null ? `Duration ${formatDuration(inc.durationSeconds)}` : "Ongoing"}
                          </span>
                        </div>
                        {inc.reason && <p style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>{inc.reason}</p>}
                        {inc.note && <p style={{ fontSize: 12.5, color: "var(--text-muted)", fontStyle: "italic" }}>{inc.note}</p>}
                        <span className="mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>
                          Started {formatDateTime(inc.startedAt)}
                          {inc.resolvedAt ? ` · Resolved ${formatDateTime(inc.resolvedAt)}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

