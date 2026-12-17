import { useEffect, useRef, useState } from "react";
import { Bell, ChevronRight, Menu, Plus, Search } from "lucide-react";
import { formatRelativeTime } from "../utils/format.js";

const VIEW_LABELS = {
  services: "Services",
  incidents: "Incidents",
  analytics: "Analytics",
  status: "Status Page",
  settings: "Settings"
};

export default function Topbar({
  activeView,
  socketConnected,
  onOpenMobile,
  onOpenCommand,
  onOpenAdd,
  alerts = [],
  onClearAlerts,
  onSelectServiceById,
  onNavigateIncidents
}) {
  const [bellOpen, setBellOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    function handleOutside(event) {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    }
    if (bellOpen) document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [bellOpen]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button className="icon-btn mobile-menu-btn bordered" onClick={onOpenMobile} aria-label="Open menu">
          <Menu size={18} />
        </button>
        <div className="breadcrumbs">
          <span>Pulsewatch</span>
          <ChevronRight size={14} style={{ color: "var(--text-faint)" }} />
          <strong>{VIEW_LABELS[activeView] || "Services"}</strong>
        </div>
      </div>

      <div className="topbar-right">
        <button className="cmd-trigger" onClick={onOpenCommand} aria-label="Open command palette">
          <Search size={14} />
          <span>Jump or search...</span>
          <kbd>Ctrl K</kbd>
        </button>

        <div className={`live-pill ${socketConnected ? "connected" : ""}`} title={socketConnected ? "Live Socket.IO stream connected" : "Connecting to live stream"}>
          <span className={`pulse-dot ${socketConnected ? "healthy animate" : "warning"}`} />
          <span className="live-label">{socketConnected ? "Live stream" : "Connecting"}</span>
        </div>

        <div className="notif-wrap" ref={wrapRef}>
          <button
            className="icon-btn bordered"
            onClick={() => setBellOpen((open) => !open)}
            aria-label="Recent status alerts"
            title="Recent alerts"
          >
            <Bell size={16} />
            {alerts.length > 0 && <span className="notif-dot" />}
          </button>

          {bellOpen && (
            <div className="popover-menu" role="menu">
              <div className="popover-head">
                <span>Recent events ({alerts.length})</span>
                {alerts.length > 0 && (
                  <button className="btn ghost sm" onClick={onClearAlerts}>Clear</button>
                )}
              </div>
              <div className="popover-list">
                {alerts.length === 0 ? (
                  <div className="popover-empty">
                    No status transitions yet this session. Live changes will appear here immediately.
                  </div>
                ) : (
                  alerts.map((alert) => (
                    <button
                      key={alert.id}
                      className="popover-item"
                      onClick={() => {
                        setBellOpen(false);
                        if (alert.serviceId) onSelectServiceById(alert.serviceId);
                        else onNavigateIncidents();
                      }}
                    >
                      <span className={`pulse-dot ${alert.status || "healthy"}`} style={{ marginTop: 5 }} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <strong>{alert.title}</strong>
                        <p>{alert.message}</p>
                        <p className="mono" style={{ fontSize: 10.5, marginTop: 3, color: "var(--text-faint)" }}>
                          {formatRelativeTime(alert.timestamp)}
                        </p>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <button className="btn primary" onClick={onOpenAdd}>
          <Plus size={16} />
          <span>Add monitor</span>
        </button>
      </div>
    </header>
  );
}

