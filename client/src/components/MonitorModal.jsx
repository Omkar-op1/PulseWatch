import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronUp, LoaderCircle, Plus, Save, ShieldCheck, X, XCircle } from "lucide-react";
import { api, getErrorMessage } from "../api.js";
import { GROUP_SUGGESTIONS } from "../utils/format.js";

const INTERVAL_PRESETS = [
  { value: 1, label: "1m" },
  { value: 5, label: "5m" },
  { value: 15, label: "15m" },
  { value: 30, label: "30m" },
  { value: 60, label: "1h" }
];

export default function MonitorModal({ initial = null, onClose, onSave, submitting }) {
  const isEdit = Boolean(initial?._id);
  const [form, setForm] = useState({
    name: initial?.name || "",
    url: initial?.url || "",
    description: initial?.description || "",
    group: initial?.group || "General",
    tags: Array.isArray(initial?.tags) ? initial.tags : [],
    intervalMinutes: initial?.intervalMinutes ?? 5,
    method: initial?.method || "GET",
    expectedStatus: initial?.expectedStatus ?? "",
    latencyThresholdMs: initial?.latencyThresholdMs ?? 1500,
    timeoutMs: initial?.timeoutMs ?? 5000,
    authorized: isEdit
  });
  const [tagDraft, setTagDraft] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(
    Boolean(isEdit && (initial?.expectedStatus || initial?.method === "HEAD" || initial?.description || (initial?.latencyThresholdMs && initial.latencyThresholdMs !== 1500)))
  );
  const [error, setError] = useState("");
  const [urlCheck, setUrlCheck] = useState({ state: "idle", msg: "" });

  function addTag(raw) {
    const cleaned = raw.trim().toLowerCase().replace(/[^a-z0-9-_ ]/g, "").replace(/\s+/g, "-").slice(0, 24);
    if (!cleaned || form.tags.includes(cleaned) || form.tags.length >= 5) {
      setTagDraft("");
      return;
    }
    setForm((prev) => ({ ...prev, tags: [...prev.tags, cleaned] }));
    setTagDraft("");
  }

  function removeTag(tag) {
    setForm((prev) => ({ ...prev, tags: prev.tags.filter((item) => item !== tag) }));
  }

  async function validateUrlNow() {
    if (!form.url.trim()) return;
    setUrlCheck({ state: "checking", msg: "Validating DNS & safety policy..." });
    try {
      const { data } = await api.post("/validate-url", { url: form.url.trim() });
      setUrlCheck({
        state: "ok",
        msg: `Valid ${data.protocol} endpoint · resolves to ${data.addressCount} public IP${data.addressCount === 1 ? "" : "s"}`
      });
    } catch (requestError) {
      setUrlCheck({ state: "err", msg: getErrorMessage(requestError) });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const payload = {
      name: form.name.trim(),
      url: form.url.trim(),
      description: form.description.trim(),
      group: form.group.trim() || "General",
      tags: form.tags,
      intervalMinutes: Number(form.intervalMinutes),
      method: form.method,
      expectedStatus: form.expectedStatus === "" ? null : Number(form.expectedStatus),
      latencyThresholdMs: Number(form.latencyThresholdMs),
      timeoutMs: Number(form.timeoutMs)
    };
    if (!isEdit) payload.authorized = form.authorized;

    try {
      await onSave(payload, initial?._id || null);
      onClose();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="monitor-modal-title">
        <div className="modal-head">
          <div>
            <span className="eyebrow">{isEdit ? "Configure Monitor" : "New Monitor"}</span>
            <h2 id="monitor-modal-title">{isEdit ? `Edit ${initial.name}` : "Add a service monitor"}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>
        <p className="modal-desc">
          {isEdit
            ? "Update check cadence, grouping, HTTP method, or degraded latency thresholds."
            : "Pulsewatch sends lightweight, SSRF-protected checks to endpoints you own or are authorized to monitor."}
        </p>

        <form className="form-grid" onSubmit={handleSubmit}>
          <div className="form-row-2">
            <div className="field">
              <label htmlFor="svc-name">Service name</label>
              <input
                id="svc-name"
                type="text"
                autoFocus
                required
                minLength={2}
                maxLength={60}
                placeholder="e.g. Public API"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>

            <div className="field">
              <label htmlFor="svc-group">Group</label>
              <input
                id="svc-group"
                type="text"
                list="group-suggestions"
                maxLength={40}
                placeholder="API, Frontend..."
                value={form.group}
                onChange={(e) => setForm({ ...form, group: e.target.value })}
              />
              <datalist id="group-suggestions">
                {GROUP_SUGGESTIONS.map((g) => <option key={g} value={g} />)}
              </datalist>
            </div>
          </div>

          <div className="field">
            <label htmlFor="svc-url">Endpoint URL</label>
            <div className="url-input-row">
              <input
                id="svc-url"
                type="url"
                required
                maxLength={2048}
                placeholder="https://api.example.com/health"
                value={form.url}
                onChange={(e) => {
                  setForm({ ...form, url: e.target.value });
                  if (urlCheck.state !== "idle") setUrlCheck({ state: "idle", msg: "" });
                }}
              />
              <button
                type="button"
                className="btn secondary"
                style={{ height: 40 }}
                disabled={!form.url.trim() || urlCheck.state === "checking"}
                onClick={validateUrlNow}
              >
                {urlCheck.state === "checking" ? <LoaderCircle size={14} className="spin" /> : <ShieldCheck size={14} />}
                Test URL
              </button>
            </div>
            {urlCheck.state === "ok" && (
              <span className="url-check-msg ok"><CheckCircle2 size={13} />{urlCheck.msg}</span>
            )}
            {urlCheck.state === "err" && (
              <span className="url-check-msg err"><XCircle size={13} />{urlCheck.msg}</span>
            )}
          </div>

          <div className="field">
            <span className="field-label">
              <span>Check interval</span>
              <span className="mono" style={{ color: "var(--text-faint)", fontWeight: 500 }}>
                Every {form.intervalMinutes} min
              </span>
            </span>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <div className="pill-group">
                {INTERVAL_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={`pill-option ${Number(form.intervalMinutes) === preset.value ? "active" : ""}`}
                    onClick={() => setForm({ ...form, intervalMinutes: preset.value })}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={1}
                max={1440}
                style={{ width: 84, height: 32 }}
                value={form.intervalMinutes}
                onChange={(e) => setForm({ ...form, intervalMinutes: e.target.value })}
                aria-label="Custom interval in minutes"
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="svc-tags">
              <span>Tags</span>
              <span style={{ fontSize: 11, color: "var(--text-faint)", fontWeight: 500 }}>{form.tags.length}/5 · Press Enter</span>
            </label>
            <div className="tag-input-box">
              {form.tags.map((tag) => (
                <span key={tag} className="tag-chip">
                  #{tag}
                  <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove ${tag}`}>
                    <X size={11} />
                  </button>
                </span>
              ))}
              <input
                id="svc-tags"
                type="text"
                disabled={form.tags.length >= 5}
                placeholder={form.tags.length >= 5 ? "Max tags reached" : "prod, core, us-east"}
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === ",") {
                    e.preventDefault();
                    addTag(tagDraft);
                  }
                }}
                onBlur={() => tagDraft.trim() && addTag(tagDraft)}
              />
            </div>
          </div>

          <button type="button" className="advanced-toggle" onClick={() => setShowAdvanced((open) => !open)}>
            <span>Advanced check settings</span>
            {showAdvanced ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>

          {showAdvanced && (
            <div className="advanced-box">
              <div className="form-row-2">
                <div className="field">
                  <span className="field-label">HTTP method</span>
                  <div className="pill-group">
                    {["GET", "HEAD"].map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`pill-option mono ${form.method === m ? "active" : ""}`}
                        onClick={() => setForm({ ...form, method: m })}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="svc-expected">Expected status code</label>
                  <input
                    id="svc-expected"
                    type="number"
                    min={100}
                    max={599}
                    placeholder="Any 2xx–3xx"
                    value={form.expectedStatus}
                    onChange={(e) => setForm({ ...form, expectedStatus: e.target.value })}
                  />
                </div>
              </div>

              <div className="field">
                <span className="field-label">Degraded latency threshold</span>
                <div className="range-row">
                  <input
                    type="range"
                    min={100}
                    max={5000}
                    step={50}
                    value={form.latencyThresholdMs}
                    onChange={(e) => setForm({ ...form, latencyThresholdMs: Number(e.target.value) })}
                  />
                  <span>{form.latencyThresholdMs} ms</span>
                </div>
              </div>

              <div className="field">
                <span className="field-label">Request timeout (max 5s)</span>
                <div className="range-row">
                  <input
                    type="range"
                    min={1000}
                    max={5000}
                    step={250}
                    value={form.timeoutMs}
                    onChange={(e) => setForm({ ...form, timeoutMs: Number(e.target.value) })}
                  />
                  <span>{(form.timeoutMs / 1000).toFixed(2)} s</span>
                </div>
              </div>

              <div className="field">
                <label htmlFor="svc-desc">Description (shown on Status Page)</label>
                <textarea
                  id="svc-desc"
                  maxLength={200}
                  placeholder="Optional short description of what this endpoint serves..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
            </div>
          )}

          {!isEdit && (
            <label className="consent-box">
              <input
                type="checkbox"
                checked={form.authorized}
                onChange={(e) => setForm({ ...form, authorized: e.target.checked })}
              />
              <span>
                <strong style={{ color: "var(--text)" }}>Authorization confirmation:</strong> I own this endpoint or have explicit permission to send periodic health checks to it.
              </span>
            </label>
          )}

          {error && (
            <div className="alert-box" role="alert">
              <XCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <div className="modal-foot" style={{ marginTop: 4 }}>
            <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={submitting || (!isEdit && !form.authorized)}>
              {submitting ? <LoaderCircle size={15} className="spin" /> : isEdit ? <Save size={15} /> : <Plus size={15} />}
              {isEdit ? "Save changes" : "Add monitor"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

