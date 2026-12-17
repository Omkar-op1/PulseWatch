import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  MessageSquare,
  RefreshCw,
  Timer,
  Trash2
} from "lucide-react";
import { api, getErrorMessage } from "../api.js";
import { formatDateTime, formatDuration, formatRelativeTime } from "../utils/format.js";

export default function IncidentsView({ onCheckServiceById, refreshSignal, notify }) {
  const [filter, setFilter] = useState("all");
  const [data, setData] = useState({ incidents: [], summary: { open: 0, resolved: 0, total: 0, mttrSeconds: null } });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [busyId, setBusyId] = useState(null);

  async function load() {
    setLoading(true);
    setError("");
    try {
      const qs = filter === "all" ? "" : `?status=${filter}`;
      const { data: result } = await api.get(`/incidents${qs}`);
      setData(result);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [filter, refreshSignal]);

  async function toggleAck(incident) {
    setBusyId(incident._id);
    try {
      const { data: updated } = await api.patch(`/incidents/${incident._id}`, {
        acknowledged: !incident.acknowledged
      });
      setData((prev) => ({
        ...prev,
        incidents: prev.incidents.map((item) => (item._id === updated._id ? updated : item))
      }));
      notify({
        tone: "success",
        title: updated.acknowledged ? "Incident acknowledged" : "Acknowledgement cleared",
        message: incident.serviceName
      });
    } catch (requestError) {
      notify({ tone: "error", title: "Update failed", message: getErrorMessage(requestError) });
    } finally {
      setBusyId(null);
    }
  }

  async function saveNote(incident) {
    setBusyId(incident._id);
    try {
      const { data: updated } = await api.patch(`/incidents/${incident._id}`, { note: noteDraft });
      setData((prev) => ({
        ...prev,
        incidents: prev.incidents.map((item) => (item._id === updated._id ? updated : item))
      }));
      setEditingId(null);
      notify({ tone: "success", title: "Note saved", message: incident.serviceName });
    } catch (requestError) {
      notify({ tone: "error", title: "Could not save note", message: getErrorMessage(requestError) });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteIncident(incident) {
    setBusyId(incident._id);
    try {
      await api.delete(`/incidents/${incident._id}`);
      await load();
      notify({ tone: "info", title: "Incident removed", message: incident.serviceName });
    } catch (requestError) {
      notify({ tone: "error", title: "Cannot delete", message: getErrorMessage(requestError) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="content-wrap">
      <section className="page-header">
        <div>
          <span className="eyebrow">Reliability Log</span>
          <h1>Incidents</h1>
          <p>Automatic outage and degradation events tracked across status transitions.</p>
        </div>
        <div className="page-header-actions">
          <button className="btn secondary sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            Refresh
          </button>
        </div>
      </section>

      <section className="kpi-grid">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active incidents</span>
            <div className={`kpi-icon ${data.summary.open ? "red" : "green"}`}><AlertTriangle size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value" style={{ color: data.summary.open ? "var(--offline-text)" : "var(--text)" }}>
              {data.summary.open}
            </div>
            <span className="kpi-meta">{data.summary.open ? "Ongoing" : "All clear"}</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Resolved</span>
            <div className="kpi-icon green"><CheckCircle2 size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{data.summary.resolved}</div>
            <span className="kpi-meta">Historical</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Mean time to recover</span>
            <div className="kpi-icon blue"><Timer size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{formatDuration(data.summary.mttrSeconds)}</div>
            <span className="kpi-meta">MTTR</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Total recorded</span>
            <div className="kpi-icon violet"><Clock size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{data.summary.total}</div>
            <span className="kpi-meta">All time</span>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="toolbar" style={{ borderTop: 0 }}>
          <div className="segmented" role="tablist">
            {[
              ["all", "All", data.summary.total],
              ["open", "Open", data.summary.open],
              ["resolved", "Resolved", data.summary.resolved]
            ].map(([val, label, count]) => (
              <button
                key={val}
                role="tab"
                aria-selected={filter === val}
                className={filter === val ? "active" : ""}
                onClick={() => setFilter(val)}
              >
                {label}
                <span className="seg-count">{count}</span>
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div style={{ padding: 20 }}>
            <div className="alert-box">{error}</div>
          </div>
        )}

        {!error && loading && !data.incidents.length && (
          <div style={{ padding: 20, display: "grid", gap: 10 }}>
            {[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 84 }} />)}
          </div>
        )}

        {!error && !loading && !data.incidents.length && (
          <div className="empty-state">
            <div className="empty-icon"><CheckCircle2 size={24} /></div>
            <h3>No {filter === "all" ? "" : `${filter} `}incidents recorded</h3>
            <p>Whenever a monitor transitions to degraded or offline, Pulsewatch opens an incident automatically and tracks time-to-recovery until it returns healthy.</p>
          </div>
        )}

        {!error && data.incidents.length > 0 && (
          <div className="incident-list">
            {data.incidents.map((incident) => {
              const isOpen = incident.status === "open";
              const isEditing = editingId === incident._id;
              return (
                <article key={incident._id} className="incident-item">
                  <div className="incident-top">
                    <div style={{ display: "grid", gap: 6 }}>
                      <div className="incident-title">
                        <span className={`pulse-dot ${isOpen ? (incident.type === "degraded" ? "warning animate" : "offline animate") : "healthy"}`} />
                        <h3>{incident.serviceName}</h3>
                        <span className={`status-pill ${isOpen ? (incident.type === "degraded" ? "warning" : "offline") : "healthy"}`}>
                          {isOpen ? (incident.type === "degraded" ? "Degraded" : "Outage") : "Resolved"}
                        </span>
                        {incident.acknowledged && (
                          <span className="mini-badge ssl-ok"><Check size={11} /> Acknowledged</span>
                        )}
                      </div>
                      <div className="incident-meta">
                        <span><Clock size={12} /> Started {formatDateTime(incident.startedAt)} ({formatRelativeTime(incident.startedAt)})</span>
                        {incident.resolvedAt && (
                          <span><CheckCircle2 size={12} /> Resolved {formatDateTime(incident.resolvedAt)}</span>
                        )}
                        <span className="mono">
                          Duration: {isOpen ? "ongoing" : formatDuration(incident.durationSeconds)}
                        </span>
                        {incident.statusCode != null && (
                          <span className="http-code s5xx">HTTP {incident.statusCode}</span>
                        )}
                      </div>
                    </div>

                    <div className="incident-actions">
                      <button
                        className="btn secondary sm"
                        disabled={busyId === incident._id}
                        onClick={() => toggleAck(incident)}
                      >
                        <Check size={13} />
                        {incident.acknowledged ? "Unacknowledge" : "Acknowledge"}
                      </button>
                      <button
                        className="btn secondary sm"
                        onClick={() => {
                          if (isEditing) {
                            setEditingId(null);
                          } else {
                            setEditingId(incident._id);
                            setNoteDraft(incident.note || "");
                          }
                        }}
                      >
                        <MessageSquare size={13} />
                        {incident.note ? "Edit note" : "Add note"}
                      </button>
                      {isOpen && incident.service && (
                        <button
                          className="btn primary sm"
                          onClick={() => onCheckServiceById(String(incident.service))}
                        >
                          <RefreshCw size={13} /> Re-check
                        </button>
                      )}
                      {!isOpen && (
                        <button
                          className="icon-btn bordered"
                          style={{ width: 31, height: 31, color: "var(--offline-text)" }}
                          title="Delete resolved incident"
                          disabled={busyId === incident._id}
                          onClick={() => deleteIncident(incident)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  {incident.reason && <div className="incident-reason">{incident.reason}</div>}

                  {incident.note && !isEditing && (
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)", padding: "8px 12px", borderLeft: "3px solid var(--accent)", background: "var(--accent-soft)", borderRadius: "0 8px 8px 0" }}>
                      {incident.note}
                    </div>
                  )}

                  {isEditing && (
                    <div className="note-editor">
                      <textarea
                        placeholder="Record root cause, mitigation steps, or ticket link..."
                        maxLength={500}
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                      />
                      <div style={{ display: "grid", gap: 6 }}>
                        <button className="btn primary sm" disabled={busyId === incident._id} onClick={() => saveNote(incident)}>
                          Save
                        </button>
                        <button className="btn ghost sm" onClick={() => setEditingId(null)}>Cancel</button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

