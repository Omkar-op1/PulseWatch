import { useEffect, useState } from "react";
import {
  Bell,
  CheckCircle2,
  Database,
  Download,
  Palette,
  RefreshCw,
  ShieldCheck,
  Volume2
} from "lucide-react";
import { api } from "../api.js";
import { downloadJson, formatDuration } from "../utils/format.js";
import { playStatusChime, requestDesktopNotificationPermission } from "../utils/sound.js";

export default function SettingsView({
  services,
  theme,
  onSetTheme,
  viewMode,
  onChangeViewMode,
  prefs,
  onUpdatePrefs,
  notify
}) {
  const [diag, setDiag] = useState(null);
  const [loading, setLoading] = useState(false);

  async function loadHealth() {
    setLoading(true);
    try {
      const { data } = await api.get("/health/details");
      setDiag(data);
    } catch {
      setDiag({ status: "unreachable", database: "disconnected" });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadHealth();
  }, []);

  async function handleDesktopToggle() {
    if (!prefs.desktopAlerts) {
      const permission = await requestDesktopNotificationPermission();
      if (permission === "granted") {
        onUpdatePrefs({ desktopAlerts: true });
        notify({ tone: "success", title: "Desktop alerts enabled" });
      } else if (permission === "unsupported") {
        notify({ tone: "warning", title: "Unsupported browser", message: "Desktop notifications are unavailable here." });
      } else {
        notify({ tone: "warning", title: "Permission blocked", message: "Allow notifications in your browser settings." });
      }
    } else {
      onUpdatePrefs({ desktopAlerts: false });
    }
  }

  return (
    <div className="content-wrap">
      <section className="page-header">
        <div>
          <span className="eyebrow">Preferences & Diagnostics</span>
          <h1>Settings & safety</h1>
          <p>Configure alerts, appearance, workspace defaults, and inspect backend health.</p>
        </div>
        <div className="page-header-actions">
          <button
            className="btn secondary sm"
            onClick={() => {
              downloadJson(
                { exportedAt: new Date().toISOString(), services },
                `pulsewatch-monitors-${new Date().toISOString().slice(0, 10)}.json`
              );
              notify({ tone: "success", title: "Monitors exported", message: `${services.length} configurations downloaded.` });
            }}
          >
            <Download size={14} /> Export monitors JSON
          </button>
        </div>
      </section>

      <div className="settings-grid">
        <section className="settings-card">
          <div className="settings-card-head">
            <div className="kpi-icon"><Bell size={18} /></div>
            <div>
              <h3>Alert preferences</h3>
              <p>Saved locally in your browser for instant status-change feedback.</p>
            </div>
          </div>

          <div>
            <div className="setting-row">
              <div>
                <strong>Sound chime on status change</strong>
                <span>Play a subtle Web Audio chime when a service goes down, degraded, or recovers.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.soundAlerts}
                className={`switch ${prefs.soundAlerts ? "on" : ""}`}
                onClick={() => onUpdatePrefs({ soundAlerts: !prefs.soundAlerts })}
              />
            </div>

            <div className="setting-row">
              <div>
                <strong>Browser desktop notifications</strong>
                <span>Surface OS-level alerts when this dashboard is running in the background.</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.desktopAlerts}
                className={`switch ${prefs.desktopAlerts ? "on" : ""}`}
                onClick={handleDesktopToggle}
              />
            </div>

            <div className="setting-row" style={{ paddingBottom: 0 }}>
              <div>
                <strong>Test alert chime</strong>
                <span>Preview the audio notification tones without modifying any monitor.</span>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn secondary sm" onClick={() => playStatusChime("up")}>
                  <Volume2 size={13} /> Up
                </button>
                <button className="btn secondary sm" onClick={() => playStatusChime("down")}>
                  <Volume2 size={13} /> Down
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="kpi-icon violet"><Palette size={18} /></div>
            <div>
              <h3>Appearance & layout</h3>
              <p>Switch seamlessly between Obsidian Dark and Daylight Crisp themes.</p>
            </div>
          </div>

          <div>
            <div className="setting-row">
              <div>
                <strong>Color theme</strong>
                <span>Choose your preferred visual contrast mode.</span>
              </div>
              <div className="segmented">
                <button className={theme === "dark" ? "active" : ""} onClick={() => onSetTheme("dark")}>Dark</button>
                <button className={theme === "light" ? "active" : ""} onClick={() => onSetTheme("light")}>Light</button>
              </div>
            </div>

            <div className="setting-row" style={{ paddingBottom: 0 }}>
              <div>
                <strong>Default monitors layout</strong>
                <span>Toggle between compact table rows or visual card grid.</span>
              </div>
              <div className="segmented">
                <button className={viewMode === "table" ? "active" : ""} onClick={() => onChangeViewMode("table")}>Table</button>
                <button className={viewMode === "grid" ? "active" : ""} onClick={() => onChangeViewMode("grid")}>Grid</button>
              </div>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head" style={{ justifyContent: "space-between", width: "100%" }}>
            <div style={{ display: "flex", gap: 12 }}>
              <div className="kpi-icon blue"><Database size={18} /></div>
              <div>
                <h3>System diagnostics</h3>
                <p>Live status from MongoDB and the Express monitor worker.</p>
              </div>
            </div>
            <button className="icon-btn bordered" onClick={loadHealth} disabled={loading} title="Refresh diagnostics">
              <RefreshCw size={15} className={loading ? "spin" : ""} />
            </button>
          </div>

          <div className="diag-grid">
            <div className="diag-cell">
              <span>Database status</span>
              <strong style={{ color: diag?.database === "connected" ? "var(--healthy-text)" : "var(--offline-text)" }}>
                {diag?.database || "checking..."}
              </strong>
            </div>
            <div className="diag-cell">
              <span>API uptime</span>
              <strong>{diag?.uptimeSeconds != null ? formatDuration(diag.uptimeSeconds) : "—"}</strong>
            </div>
            <div className="diag-cell">
              <span>Stored checks</span>
              <strong>{diag?.counts?.checks ?? "—"}</strong>
            </div>
            <div className="diag-cell">
              <span>Open incidents</span>
              <strong>{diag?.counts?.openIncidents ?? "—"}</strong>
            </div>
            <div className="diag-cell">
              <span>Data retention</span>
              <strong>{diag?.retentionDays ?? 90} days TTL</strong>
            </div>
            <div className="diag-cell">
              <span>Node runtime</span>
              <strong>{diag?.nodeVersion || "—"}</strong>
            </div>
          </div>
        </section>

        <section className="settings-card">
          <div className="settings-card-head">
            <div className="kpi-icon green"><ShieldCheck size={18} /></div>
            <div>
              <h3>Monitoring safety policy</h3>
              <p>Active SSRF and request-bounding safeguards enforced server-side.</p>
            </div>
          </div>

          <ul className="guard-list">
            <li><CheckCircle2 size={15} /> Only public IPv4 & IPv6 targets are permitted; RFC 1918, loopback, link-local, and reserved ranges are rejected.</li>
            <li><CheckCircle2 size={15} /> DNS is resolved prior to each check and pinned directly on the socket to mitigate DNS rebinding attacks.</li>
            <li><CheckCircle2 size={15} /> Strictly HTTP/HTTPS on standard ports (80/443); URLs with embedded credentials are blocked.</li>
            <li><CheckCircle2 size={15} /> Redirects are never followed automatically; timeouts are capped at 5 seconds; manual checks enforce a 30s cooldown.</li>
            <li><CheckCircle2 size={15} /> Adding a monitor requires explicit authorization confirmation. Worker polls up to 5 endpoints per 15s cycle.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}

