import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Gauge,
  LayoutGrid,
  List,
  LoaderCircle,
  Lock,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X
} from "lucide-react";
import {
  cleanUrlLabel,
  formatLatency,
  formatRelativeTime,
  formatTime,
  getStatusMeta
} from "../utils/format.js";
import { Sparkline } from "./Charts.jsx";

function ServiceRowMenu({ service, open, onToggleMenu, onCheck, onToggle, onEdit, onStar, onDelete }) {
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) onToggleMenu(null);
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open, onToggleMenu]);

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        className="icon-btn"
        aria-label={`More actions for ${service.name}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu(open ? null : service._id);
        }}
      >
        <MoreHorizontal size={17} />
      </button>
      {open && (
        <div className="action-menu" onClick={(e) => e.stopPropagation()}>
          <button onClick={() => { onToggleMenu(null); onCheck(service); }}>
            <RefreshCw size={14} /> Check now
          </button>
          <button onClick={() => { onToggleMenu(null); onEdit(service); }}>
            <Pencil size={14} /> Edit monitor
          </button>
          <button onClick={() => { onToggleMenu(null); onStar(service); }}>
            <Star size={14} /> {service.starred ? "Unpin from top" : "Pin to top"}
          </button>
          <button onClick={() => { onToggleMenu(null); onToggle(service); }}>
            {service.active ? <Pause size={14} /> : <Play size={14} />}
            {service.active ? "Pause checks" : "Resume checks"}
          </button>
          <div className="menu-divider" />
          <button className="danger-text" onClick={() => { onToggleMenu(null); onDelete(service); }}>
            <Trash2 size={14} /> Remove service
          </button>
        </div>
      )}
    </div>
  );
}

function UptimeBars({ checks = [] }) {
  const totalSlots = 20;
  const recent = [...checks].slice(0, totalSlots).reverse();
  const paddingCount = Math.max(0, totalSlots - recent.length);

  return (
    <div className="uptime-bars" aria-label="Recent check samples">
      {Array.from({ length: paddingCount }).map((_, idx) => (
        <i key={`empty-${idx}`} className="uptime-bar empty" title="No sample yet" />
      ))}
      {recent.map((check, idx) => (
        <i
          key={`${check._id || check.checkedAt}-${idx}`}
          className={`uptime-bar ${check.status}`}
          title={`${check.status.toUpperCase()} · ${formatLatency(check.latencyMs)}${check.statusCode ? ` · HTTP ${check.statusCode}` : ""}`}
        />
      ))}
    </div>
  );
}

export default function ServicesView({
  services,
  loading,
  loadError,
  lastUpdated,
  checkingMap,
  viewMode,
  onChangeViewMode,
  searchInputRef,
  onRefresh,
  onOpenAdd,
  onSelect,
  onCheck,
  onToggle,
  onStar,
  onEdit,
  onDelete,
  onBulkAction,
  onOpenStatusPage
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [sortBy, setSortBy] = useState("default");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [openMenuId, setOpenMenuId] = useState(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const groups = useMemo(() => {
    const set = new Set(services.map((s) => s.group || "General"));
    return ["all", ...[...set].sort()];
  }, [services]);

  const counts = useMemo(() => {
    let up = 0;
    let degraded = 0;
    let down = 0;
    let paused = 0;
    let uptimeSum = 0;
    let uptimeCount = 0;
    let latencySum = 0;
    let latencyCount = 0;

    for (const s of services) {
      if (!s.active) paused += 1;
      if (s.lastStatus === "up") up += 1;
      else if (s.lastStatus === "degraded") degraded += 1;
      else if (s.lastStatus === "down") down += 1;
      if (s.stats?.uptimePercent != null) {
        uptimeSum += s.stats.uptimePercent;
        uptimeCount += 1;
      }
      if (s.stats?.p50 != null) {
        latencySum += s.stats.p50;
        latencyCount += 1;
      }
    }

    return {
      total: services.length,
      up,
      degraded,
      down,
      paused,
      avgUptime: uptimeCount ? (uptimeSum / uptimeCount).toFixed(1) : null,
      avgP50: latencyCount ? Math.round(latencySum / latencyCount) : null
    };
  }, [services]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = services.filter((s) => {
      const matchGroup = groupFilter === "all" || (s.group || "General") === groupFilter;
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "up" && s.lastStatus === "up") ||
        (statusFilter === "degraded" && s.lastStatus === "degraded") ||
        (statusFilter === "down" && s.lastStatus === "down") ||
        (statusFilter === "paused" && !s.active);
      const haystack = `${s.name} ${s.url} ${s.group || ""} ${(s.tags || []).join(" ")}`.toLowerCase();
      return matchGroup && matchStatus && (!q || haystack.includes(q));
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "default") {
        if (Boolean(a.starred) !== Boolean(b.starred)) return a.starred ? -1 : 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
      }
      if (sortBy === "status") {
        const rank = { down: 0, degraded: 1, unknown: 2, up: 3 };
        return (rank[a.lastStatus] ?? 2) - (rank[b.lastStatus] ?? 2);
      }
      if (sortBy === "latency") return (b.stats?.p50 ?? -1) - (a.stats?.p50 ?? -1);
      if (sortBy === "uptime") return (a.stats?.uptimePercent ?? 999) - (b.stats?.uptimePercent ?? 999);
      return a.name.localeCompare(b.name);
    });
    return sorted;
  }, [services, groupFilter, statusFilter, query, sortBy]);

  // Clean up selected IDs when services change
  useEffect(() => {
    setSelectedIds((prev) => {
      const valid = new Set(services.map((s) => s._id));
      const next = new Set([...prev].filter((id) => valid.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [services]);

  const allVisibleSelected = filtered.length > 0 && filtered.every((s) => selectedIds.has(s._id));

  function toggleAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((s) => s._id)));
    }
  }

  function toggleOne(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk(action) {
    setBulkBusy(true);
    try {
      await onBulkAction(action, [...selectedIds]);
      if (action === "delete") setSelectedIds(new Set());
    } finally {
      setBulkBusy(false);
    }
  }

  const bannerState =
    counts.total === 0
      ? "idle"
      : counts.down > 0
        ? "offline"
        : counts.degraded > 0
          ? "warning"
          : "healthy";

  const bannerTitle =
    counts.total === 0
      ? "Ready to monitor your first endpoint"
      : counts.down > 0
        ? `${counts.down} service${counts.down === 1 ? "" : "s"} currently experiencing downtime`
        : counts.degraded > 0
          ? `${counts.degraded} service${counts.degraded === 1 ? "" : "s"} responding above latency threshold`
          : "All monitored systems are operational";

  const bannerSub =
    counts.total === 0
      ? "Add an authorized public HTTP(S) URL to start tracking uptime, latency percentiles, incidents, and SSL expiry."
      : `${counts.up} operational · ${counts.degraded} degraded · ${counts.down} down · ${counts.paused} paused`;

  return (
    <div className="content-wrap">
      <section className="page-header">
        <div>
          <span className="eyebrow">Live Overview</span>
          <h1>Service health</h1>
          <p>Real-time endpoint availability, response latency, incident lifecycle, and TLS expiry.</p>
        </div>
        <div className="page-header-actions">
          <div className="updated-chip">
            <span className="pulse-dot healthy" />
            <span>Synced {formatTime(lastUpdated)}</span>
          </div>
          <button className="btn secondary sm" onClick={onOpenStatusPage}>
            Status page
            <ArrowUpRight size={14} />
          </button>
          <button className="btn secondary sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
            Refresh
          </button>
        </div>
      </section>

      <section className={`health-banner ${bannerState}`}>
        <div className="health-banner-left">
          <div className="banner-icon">
            {bannerState === "offline" ? (
              <AlertTriangle size={20} />
            ) : bannerState === "warning" ? (
              <Gauge size={20} />
            ) : (
              <CheckCircle2 size={20} />
            )}
          </div>
          <div>
            <h3>{bannerTitle}</h3>
            <p>{bannerSub}</p>
          </div>
        </div>
        {counts.total === 0 ? (
          <button className="btn primary sm" onClick={onOpenAdd}>
            <Plus size={15} /> Add first monitor
          </button>
        ) : (
          <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
            15s poll cycle · 90d retention
          </span>
        )}
      </section>

      <section className="kpi-grid" aria-label="Key metrics">
        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Monitored services</span>
            <div className="kpi-icon"><Activity size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{counts.total}<small>endpoints</small></div>
            <span className="kpi-meta">{counts.total - counts.paused} active</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Operational</span>
            <div className="kpi-icon green"><CheckCircle2 size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">{counts.up}<small>/ {counts.total}</small></div>
            <span className="kpi-meta">{counts.degraded ? `${counts.degraded} degraded` : "All smooth"}</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Active incidents</span>
            <div className={`kpi-icon ${counts.down ? "red" : "green"}`}><AlertTriangle size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value" style={{ color: counts.down ? "var(--offline-text)" : "var(--text)" }}>
              {counts.down}<small>down</small>
            </div>
            <span className="kpi-meta">{counts.down ? "Action needed" : "Zero outages"}</span>
          </div>
        </article>

        <article className="kpi-card">
          <div className="kpi-top">
            <span className="kpi-label">Avg. 24h uptime</span>
            <div className="kpi-icon blue"><Gauge size={17} /></div>
          </div>
          <div className="kpi-bottom">
            <div className="kpi-value">
              {counts.avgUptime ?? "—"}
              <small>{counts.avgUptime != null ? "%" : ""}</small>
            </div>
            <span className="kpi-meta mono">{counts.avgP50 != null ? `${counts.avgP50}ms p50` : "No samples"}</span>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              Monitors
              <span className="count-chip">{filtered.length}</span>
            </h2>
            <p>Click any service to open its live inspector, latency chart, and check history.</p>
          </div>
          <div className="toolbar-right">
            <div className="select-wrap">
              <select
                className="select-compact"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort monitors"
              >
                <option value="default">Sort: Pinned & newest</option>
                <option value="status">Sort: Health severity</option>
                <option value="latency">Sort: Slowest p50</option>
                <option value="uptime">Sort: Lowest uptime</option>
                <option value="name">Sort: Name A–Z</option>
              </select>
              <ChevronDown size={14} />
            </div>

            <div className="view-toggle" role="group" aria-label="Layout view">
              <button
                className={viewMode === "table" ? "active" : ""}
                onClick={() => onChangeViewMode("table")}
                title="Table view"
                aria-label="Table view"
              >
                <List size={15} />
              </button>
              <button
                className={viewMode === "grid" ? "active" : ""}
                onClick={() => onChangeViewMode("grid")}
                title="Grid card view"
                aria-label="Grid card view"
              >
                <LayoutGrid size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className="toolbar">
          <div className="toolbar-left">
            <div className="segmented" role="tablist" aria-label="Filter by status">
              {[
                ["all", "All", counts.total],
                ["up", "Up", counts.up],
                ["degraded", "Degraded", counts.degraded],
                ["down", "Down", counts.down],
                ["paused", "Paused", counts.paused]
              ].map(([id, label, count]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={statusFilter === id}
                  className={statusFilter === id ? "active" : ""}
                  onClick={() => setStatusFilter(id)}
                >
                  {label}
                  <span className="seg-count">{count}</span>
                </button>
              ))}
            </div>
          </div>

          <label className="search-box">
            <Search size={15} />
            <input
              ref={searchInputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter name, URL, tag..."
              aria-label="Search monitors"
            />
            {query ? (
              <button className="search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={14} />
              </button>
            ) : (
              <kbd style={{ fontSize: 10 }}>/</kbd>
            )}
          </label>
        </div>

        {groups.length > 2 && (
          <div className="group-chips" aria-label="Filter by group">
            {groups.map((grp) => (
              <button
                key={grp}
                className={`chip ${groupFilter === grp ? "active" : ""}`}
                onClick={() => setGroupFilter(grp)}
              >
                {grp === "all" ? "All groups" : grp}
              </button>
            ))}
          </div>
        )}

        {selectedIds.size > 0 && (
          <div className="bulk-bar">
            <span>{selectedIds.size} selected</span>
            <div className="bulk-actions">
              <button className="btn secondary sm" disabled={bulkBusy} onClick={() => runBulk("check")}>
                <RefreshCw size={13} /> Check
              </button>
              <button className="btn secondary sm" disabled={bulkBusy} onClick={() => runBulk("pause")}>
                <Pause size={13} /> Pause
              </button>
              <button className="btn secondary sm" disabled={bulkBusy} onClick={() => runBulk("resume")}>
                <Play size={13} /> Resume
              </button>
              <button className="btn danger-outline sm" disabled={bulkBusy} onClick={() => runBulk("delete")}>
                <Trash2 size={13} /> Delete
              </button>
              <button className="btn ghost sm" onClick={() => setSelectedIds(new Set())}>Clear</button>
            </div>
          </div>
        )}

        {loadError && (
          <div style={{ padding: 20 }}>
            <div className="alert-box">
              <AlertTriangle size={16} />
              <div style={{ flex: 1 }}>
                <strong>Couldn&apos;t load monitors:</strong> {loadError}
              </div>
              <button className="btn secondary sm" onClick={onRefresh}>Retry</button>
            </div>
          </div>
        )}

        {!loadError && loading && services.length === 0 && (
          <div style={{ padding: 20, display: "grid", gap: 10 }}>
            {[1, 2, 3, 4].map((i) => <div key={i} className="skeleton" style={{ height: 64 }} />)}
          </div>
        )}

        {!loadError && !loading && filtered.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon"><Activity size={24} /></div>
            <h3>{services.length ? "No monitors match your filters" : "No monitors configured yet"}</h3>
            <p>
              {services.length
                ? "Try clearing your search term or switching status and group filters."
                : "Register your first public HTTP(S) endpoint to unlock live latency sparklines, uptime tracking, SSL alerts, and incident history."}
            </p>
            {services.length ? (
              <button
                className="btn secondary"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                  setGroupFilter("all");
                }}
              >
                Reset filters
              </button>
            ) : (
              <button className="btn primary" onClick={onOpenAdd}>
                <Plus size={16} /> Add your first monitor
              </button>
            )}
          </div>
        )}

        {!loadError && filtered.length > 0 && viewMode === "table" && (
          <>
            <div className="table-header">
              <div className="check-col">
                <input
                  type="checkbox"
                  className="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleAll}
                  aria-label="Select all monitors"
                />
              </div>
              <span>Service</span>
              <span>Response (p50)</span>
              <span>Uptime · 24h</span>
              <span>Last check</span>
              <span style={{ textAlign: "right" }}>Actions</span>
            </div>

            <div>
              {filtered.map((service) => {
                const meta = getStatusMeta(service.lastStatus);
                const isSelected = selectedIds.has(service._id);
                const busy = Boolean(checkingMap[service._id]);
                const sslWarn = service.tlsDaysRemaining != null && service.tlsDaysRemaining <= 21;

                return (
                  <article
                    key={service._id}
                    className={`service-row ${isSelected ? "selected" : ""} ${!service.active ? "paused" : ""}`}
                    onClick={() => onSelect(service)}
                  >
                    <div className="check-col" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="checkbox"
                        checked={isSelected}
                        onChange={() => toggleOne(service._id)}
                        aria-label={`Select ${service.name}`}
                      />
                    </div>

                    <div className="service-main">
                      <div className={`service-icon-box ${meta.tone}`}>
                        <Activity size={17} />
                      </div>
                      <div className="service-info">
                        <div className="service-title-line">
                          {service.starred && (
                            <Star size={13} fill="#fbbf24" style={{ color: "#fbbf24", flex: "0 0 auto" }} />
                          )}
                          <h3>{service.name}</h3>
                          <span className={`status-pill ${meta.tone}`}>
                            <span className="dot" />
                            {meta.label}
                          </span>
                          {!service.active && <span className="mini-badge paused">Paused</span>}
                        </div>
                        <div className="service-url-line">
                          <a
                            href={service.url}
                            target="_blank"
                            rel="noreferrer"
                            className="service-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {cleanUrlLabel(service.url)}
                            <ExternalLink size={11} style={{ flex: "0 0 auto" }} />
                          </a>
                          <span className="mini-badge group">{service.group || "General"}</span>
                          {service.tlsDaysRemaining != null && (
                            <span className={`mini-badge ${sslWarn ? "ssl-warn" : "ssl-ok"}`}>
                              <Lock size={10} />
                              {service.tlsDaysRemaining}d
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="trend-cell">
                      <Sparkline checks={service.recentChecks} tone={meta.tone} width={104} height={24} />
                      <div className="trend-cell-top">
                        <strong>{formatLatency(service.stats?.p50)}</strong>
                        <span>p95 {formatLatency(service.stats?.p95)}</span>
                      </div>
                    </div>

                    <div className="uptime-cell">
                      <div className="uptime-cell-top">
                        <strong>
                          {service.stats?.uptimePercent == null ? "—" : `${service.stats.uptimePercent}%`}
                        </strong>
                        <span>{service.stats?.samples || 0} samples</span>
                      </div>
                      <UptimeBars checks={service.recentChecks} />
                    </div>

                    <div className="last-check-cell">
                      <strong style={{ fontWeight: 600 }}>{formatRelativeTime(service.lastCheckedAt)}</strong>
                      <span>
                        <Clock size={11} />
                        {service.intervalMinutes}m · {service.lastStatusCode ?? "—"}
                      </span>
                    </div>

                    <div className="row-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        className={`icon-btn ${service.starred ? "active-star" : ""}`}
                        title={service.starred ? "Unpin" : "Pin monitor"}
                        onClick={() => onStar(service)}
                        aria-label={`Pin ${service.name}`}
                      >
                        <Star size={15} fill={service.starred ? "currentColor" : "none"} />
                      </button>
                      <button
                        className="icon-btn"
                        disabled={busy}
                        title="Check now"
                        onClick={() => onCheck(service)}
                        aria-label={`Check ${service.name} now`}
                      >
                        {busy ? <LoaderCircle size={15} className="spin" /> : <RefreshCw size={15} />}
                      </button>
                      <ServiceRowMenu
                        service={service}
                        open={openMenuId === service._id}
                        onToggleMenu={setOpenMenuId}
                        onCheck={onCheck}
                        onToggle={onToggle}
                        onEdit={onEdit}
                        onStar={onStar}
                        onDelete={onDelete}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {!loadError && filtered.length > 0 && viewMode === "grid" && (
          <div className="services-grid">
            {filtered.map((service) => {
              const meta = getStatusMeta(service.lastStatus);
              const busy = Boolean(checkingMap[service._id]);
              return (
                <article
                  key={service._id}
                  className={`service-card ${selectedIds.has(service._id) ? "selected" : ""}`}
                  onClick={() => onSelect(service)}
                >
                  <div className="service-card-head">
                    <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                      <div className={`service-icon-box ${meta.tone}`}>
                        <Activity size={17} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <h3 style={{ fontSize: 14.5, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {service.starred && <Star size={12} fill="#fbbf24" style={{ color: "#fbbf24", marginRight: 5 }} />}
                          {service.name}
                        </h3>
                        <span className="service-link" style={{ maxWidth: 190 }}>{cleanUrlLabel(service.url)}</span>
                      </div>
                    </div>
                    <span className={`status-pill ${meta.tone}`}>
                      <span className="dot" />
                      {meta.short}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="mini-badge group">{service.group || "General"}</span>
                    <span className="mini-badge mono">{service.method || "GET"} · {service.intervalMinutes}m</span>
                    {!service.active && <span className="mini-badge paused">Paused</span>}
                    {service.tlsDaysRemaining != null && (
                      <span className={`mini-badge ${service.tlsDaysRemaining <= 21 ? "ssl-warn" : "ssl-ok"}`}>
                        <Lock size={10} /> {service.tlsDaysRemaining}d
                      </span>
                    )}
                  </div>

                  <Sparkline checks={service.recentChecks} tone={meta.tone} width={280} height={34} fluid />

                  <div className="service-card-metrics">
                    <div>
                      <span>Uptime</span>
                      <strong>{service.stats?.uptimePercent == null ? "—" : `${service.stats.uptimePercent}%`}</strong>
                    </div>
                    <div>
                      <span>p50</span>
                      <strong>{formatLatency(service.stats?.p50)}</strong>
                    </div>
                    <div>
                      <span>p95</span>
                      <strong>{formatLatency(service.stats?.p95)}</strong>
                    </div>
                  </div>

                  <UptimeBars checks={service.recentChecks} />

                  <div className="service-card-foot" onClick={(e) => e.stopPropagation()}>
                    <span>{formatRelativeTime(service.lastCheckedAt)}</span>
                    <div style={{ display: "flex", gap: 2 }}>
                      <button className="icon-btn" style={{ width: 29, height: 29 }} disabled={busy} onClick={() => onCheck(service)} title="Check now">
                        {busy ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
                      </button>
                      <button className="icon-btn" style={{ width: 29, height: 29 }} onClick={() => onEdit(service)} title="Edit">
                        <Pencil size={14} />
                      </button>
                      <button className="icon-btn" style={{ width: 29, height: 29 }} onClick={() => onToggle(service)} title={service.active ? "Pause" : "Resume"}>
                        {service.active ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="panel-footer">
          <span>
            Showing <strong style={{ color: "var(--text)" }}>{filtered.length}</strong> of {services.length} monitors
          </span>
          <span>Sampled availability · public endpoints only · DNS pinned</span>
        </div>
      </section>
    </div>
  );
}

