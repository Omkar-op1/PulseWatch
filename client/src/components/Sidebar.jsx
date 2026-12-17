import {
  Activity,
  AlertTriangle,
  BarChart3,
  Globe,
  Keyboard,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  X
} from "lucide-react";

const NAV_ITEMS = [
  { id: "services", label: "Services", icon: Activity },
  { id: "incidents", label: "Incidents", icon: AlertTriangle },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "status", label: "Status Page", icon: Globe },
  { id: "settings", label: "Settings", icon: Settings }
];

export default function Sidebar({
  activeView,
  onNavigate,
  serviceCount,
  openIncidentsCount,
  socketConnected,
  dbConnected,
  theme,
  onToggleTheme,
  onOpenShortcuts,
  mobileOpen,
  onCloseMobile
}) {
  function handleNav(id) {
    onNavigate(id);
    onCloseMobile();
  }

  return (
    <>
      <div className={`sidebar-overlay ${mobileOpen ? "open" : ""}`} onClick={onCloseMobile} />
      <aside className={`sidebar ${mobileOpen ? "open" : ""}`} aria-label="Main navigation">
        <div className="brand-row">
          <button className="brand" onClick={() => handleNav("services")} aria-label="Pulsewatch home">
            <span className="brand-mark">
              <Activity size={19} strokeWidth={2.4} />
            </span>
            <span>
              pulse<span className="brand-accent">watch</span>
              <span className="brand-sub">Observability</span>
            </span>
          </button>
          <button className="icon-btn mobile-close-btn" onClick={onCloseMobile} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-section-label">Workspace</div>
        <nav className="main-nav">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeView === id;
            const showServiceBadge = id === "services";
            const showIncidentBadge = id === "incidents" && openIncidentsCount > 0;
            return (
              <button
                key={id}
                className={`nav-item ${isActive ? "active" : ""}`}
                onClick={() => handleNav(id)}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon size={17} />
                <span>{label}</span>
                {showServiceBadge && <span className="nav-badge">{serviceCount}</span>}
                {showIncidentBadge && <span className="nav-badge danger">{openIncidentsCount}</span>}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="system-card">
            <div className="system-card-head">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <span className={`pulse-dot ${socketConnected ? "healthy animate" : "offline"}`} />
                {socketConnected ? "Realtime Engine" : "Reconnecting"}
              </span>
              <ShieldCheck size={15} style={{ color: "var(--accent-strong)" }} />
            </div>
            <div className="system-card-meta">
              <span>Database</span>
              <span className="mono" style={{ color: dbConnected === false ? "var(--offline-text)" : "var(--healthy-text)" }}>
                {dbConnected === false ? "offline" : "connected"}
              </span>
            </div>
            <div className="system-card-meta">
              <span>Safety Guard</span>
              <span className="mono">SSRF pinned</span>
            </div>
          </div>

          <div className="sidebar-footer-actions">
            <button
              className="sidebar-util-btn"
              onClick={onToggleTheme}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
              <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
            </button>
            <button
              className="sidebar-util-btn icon-only"
              onClick={onOpenShortcuts}
              title="Keyboard shortcuts (?)"
              aria-label="Keyboard shortcuts"
            >
              <Keyboard size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}

