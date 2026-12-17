import { useEffect, useState } from "react";
import {
  Activity,
  Download,
  Gauge,
  Lock,
  RefreshCw,
  Timer,
  TrendingUp
} from "lucide-react";
import { api, getErrorMessage } from "../api.js";
import { downloadJson, formatDuration, formatLatency, getStatusMeta } from "../utils/format.js";
import { FleetTimelineChart, PercentileBars, StatusCodeDonut } from "./Charts.jsx";

export default function AnalyticsView({ refreshSignal, onSelectServiceById }) {
  const [range, setRange] = useState("24h");
  const [chartMode, setChartMode] = useState("latency");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const { data: result } = await api.get(`/analytics?range=${range}`);
      setData(result);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [range, refreshSignal]);

  const global = data?.global || {};
  const sortedServices = [...(data?.services || [])].sort(
    (a, b) => (a.uptimePercent ?? 999) - (b.uptimePercent ?? 999)
  );

  return (
    <div className="content-wrap">
      <section className="page-header">
        <div>
          <span className="eyebrow">Telemetry Insights</span>
          <h1>Analytics</h1>
          <p>Fleet-wide uptime trends, latency percentile distributions, and HTTP status breakdown.</p>
        </div>
        <div className="page-header-actions">
          <div className="segmented" role="tablist" aria-label="Analytics range">
            {["24h", "7d", "30d"].map((r) => (
              <button key={r} role="tab" aria-selected={range === r} className={range === r ? "active" : ""} onClick={() => setRange(r)}>
                {r}
              </button>
            ))}
          </div>
          <button
            className="btn secondary sm"
            disabled={!data}
            onClick={() => downloadJson(data, `pulsewatch-analytics-${range}.json`)}
          >
            <Download size={14} /> Export JSON
          </button>
          <button className="btn secondary sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
          </button>
        </div>
      </section>

      {error && (
        <div className="alert-box" style={{ marginBottom: 18 }}>
          {error}
        </div>
      )}

      <section className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Fleet uptime ({range})</span>
            <div className="kpi-icon green"><TrendingUp size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">
              {global.uptimePercent ?? "—"}
              <small>{global.uptimePercent != null ? "%" : ""}</small>
            </div>
            <span className="kpi-meta">{global.samples ?? 0} checks</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Average latency</span>
            <div className="kpi-icon blue"><Gauge size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{formatLatency(global.avgLatency)}</div>
            <span className="kpi-meta mono">p95 {formatLatency(global.p95)}</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">MTTR ({range})</span>
            <div className="kpi-icon violet"><Timer size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{formatDuration(global.mttrSeconds)}</div>
            <span className="kpi-meta">{global.incidentsInRange ?? 0} incidents</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">TLS expiring ≤30d</span>
            <div className={`kpi-icon ${global.sslExpiringSoon ? "red" : "green"}`}><Lock size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{global.sslExpiringSoon ?? 0}</div>
            <span className="kpi-meta">{global.activeServices ?? 0} active monitors</span>
          </div>
        </article>
      </section>

      <div className="analytics-grid">
        <section className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>{chartMode === "latency" ? "Average response latency" : "Check volume & status outcomes"}</h3>
              <p>Time-bucketed across all monitored services ({range} window)</p>
            </div>
            <div className="segmented">
              <button className={chartMode === "latency" ? "active" : ""} onClick={() => setChartMode("latency")}>
                Latency
              </button>
              <button className={chartMode === "volume" ? "active" : ""} onClick={() => setChartMode("volume")}>
                Volume
              </button>
            </div>
          </div>
          {loading && !data ? (
            <div className="skeleton" style={{ height: 240 }} />
          ) : (
            <FleetTimelineChart timeline={data?.timeline || []} range={range} mode={chartMode} height={240} />
          )}
          <div className="legend-row">
            {chartMode === "volume" ? (
              <>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--healthy)" }} /> Up</span>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--warning)" }} /> Degraded</span>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--offline)" }} /> Down</span>
              </>
            ) : (
              <>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--info)" }} /> Healthy bucket</span>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--warning)" }} /> Contains degraded</span>
                <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--offline)" }} /> Contains outage</span>
              </>
            )}
          </div>
        </section>

        <section className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>HTTP status distribution</h3>
              <p>Breakdown of returned codes and errors</p>
            </div>
          </div>
          {loading && !data ? (
            <div className="skeleton" style={{ height: 210 }} />
          ) : (
            <StatusCodeDonut codes={data?.statusCodes || {}} />
          )}
        </section>
      </div>

      <div className="analytics-grid-2">
        <section className="chart-card">
          <div className="chart-card-head">
            <div>
              <h3>Latency percentiles (p50 vs p95)</h3>
              <p>Slowest endpoints ranked by tail latency</p>
            </div>
            <div className="legend-row">
              <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--accent)" }} /> p50</span>
              <span className="legend-item"><span className="legend-swatch" style={{ background: "var(--violet)" }} /> p95</span>
            </div>
          </div>
          {loading && !data ? (
            <div className="skeleton" style={{ height: 200 }} />
          ) : (
            <PercentileBars services={data?.services || []} />
          )}
        </section>

        <section className="chart-card" style={{ padding: 0, overflow: "hidden" }}>
          <div className="panel-head">
            <div>
              <h3>Reliability scorecard</h3>
              <p>SLA attainment & incident counts per monitor</p>
            </div>
            <Activity size={17} style={{ color: "var(--text-faint)" }} />
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Status</th>
                  <th>Uptime</th>
                  <th>p95</th>
                  <th>Incidents</th>
                </tr>
              </thead>
              <tbody>
                {!sortedServices.length && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                      No services recorded yet.
                    </td>
                  </tr>
                )}
                {sortedServices.map((svc) => {
                  const meta = getStatusMeta(svc.lastStatus);
                  const slaTone = svc.uptimePercent == null ? "" : svc.uptimePercent >= 99 ? "" : svc.uptimePercent >= 95 ? "warning" : "offline";
                  return (
                    <tr
                      key={svc._id}
                      style={{ cursor: "pointer" }}
                      onClick={() => onSelectServiceById(svc._id)}
                    >
                      <td>
                        <strong style={{ color: "var(--text)" }}>{svc.name}</strong>
                        <div style={{ fontSize: 11, color: "var(--text-faint)" }}>{svc.group}</div>
                      </td>
                      <td>
                        <span className={`status-pill ${meta.tone}`}>
                          <span className="dot" />
                          {meta.short}
                        </span>
                      </td>
                      <td className="mono">
                        {svc.uptimePercent == null ? "—" : `${svc.uptimePercent}%`}
                        {svc.uptimePercent != null && (
                          <span className="sla-bar">
                            <i className={slaTone} style={{ width: `${Math.min(100, svc.uptimePercent)}%` }} />
                          </span>
                        )}
                      </td>
                      <td className="mono">{formatLatency(svc.p95)}</td>
                      <td className="mono">{svc.incidents}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}

