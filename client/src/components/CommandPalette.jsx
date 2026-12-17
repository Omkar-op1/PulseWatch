import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Globe,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun
} from "lucide-react";
import { cleanUrlLabel, formatLatency } from "../utils/format.js";

export default function CommandPalette({
  services,
  theme,
  onClose,
  onNavigate,
  onSelectService,
  onOpenAdd,
  onRefresh,
  onToggleTheme
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const actions = [
      { id: "act-add", group: "Actions", label: "Add new monitor", icon: Plus, run: () => onOpenAdd() },
      { id: "act-refresh", group: "Actions", label: "Refresh all data", icon: RefreshCw, run: () => onRefresh() },
      {
        id: "act-theme",
        group: "Actions",
        label: `Switch to ${theme === "dark" ? "light" : "dark"} theme`,
        icon: theme === "dark" ? Sun : Moon,
        run: () => onToggleTheme()
      },
      { id: "nav-services", group: "Views", label: "Go to Services", icon: Activity, run: () => onNavigate("services") },
      { id: "nav-incidents", group: "Views", label: "Go to Incidents", icon: AlertTriangle, run: () => onNavigate("incidents") },
      { id: "nav-analytics", group: "Views", label: "Go to Analytics", icon: BarChart3, run: () => onNavigate("analytics") },
      { id: "nav-status", group: "Views", label: "Open Status Page preview", icon: Globe, run: () => onNavigate("status") },
      { id: "nav-settings", group: "Views", label: "Open Settings & Safety", icon: Settings, run: () => onNavigate("settings") }
    ];

    const serviceItems = services.map((service) => ({
      id: `svc-${service._id}`,
      group: "Monitors",
      label: service.name,
      sub: `${cleanUrlLabel(service.url)} · ${formatLatency(service.lastLatencyMs)}`,
      status: service.lastStatus,
      icon: Activity,
      run: () => onSelectService(service)
    }));

    return [...serviceItems, ...actions].filter((item) => {
      if (!q) return true;
      return `${item.label} ${item.sub || ""} ${item.group}`.toLowerCase().includes(q);
    });
  }, [query, services, theme, onNavigate, onOpenAdd, onRefresh, onSelectService, onToggleTheme]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  function handleKeyDown(event) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((idx) => (items.length ? (idx + 1) % items.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((idx) => (items.length ? (idx - 1 + items.length) % items.length : 0));
    } else if (event.key === "Enter" && items[selectedIndex]) {
      event.preventDefault();
      items[selectedIndex].run();
      onClose();
    } else if (event.key === "Escape") {
      onClose();
    }
  }

  const grouped = useMemo(() => {
    const map = new Map();
    items.forEach((item, flatIdx) => {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push({ ...item, flatIdx });
    });
    return [...map.entries()];
  }, [items]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cmd-modal" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={handleKeyDown}>
        <div className="cmd-input-wrap">
          <Search size={18} />
          <input
            ref={inputRef}
            placeholder="Search monitors, switch views, or run actions..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="cmd-results">
          {!grouped.length && (
            <div className="popover-empty">No commands or monitors match “{query}”.</div>
          )}
          {grouped.map(([groupName, groupItems]) => (
            <div key={groupName}>
              <div className="cmd-group-label">{groupName}</div>
              {groupItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    className={`cmd-item ${item.flatIdx === selectedIndex ? "selected" : ""}`}
                    onMouseEnter={() => setSelectedIndex(item.flatIdx)}
                    onClick={() => {
                      item.run();
                      onClose();
                    }}
                  >
                    {item.status ? (
                      <span className={`pulse-dot ${item.status}`} />
                    ) : (
                      <Icon size={15} />
                    )}
                    <span>{item.label}</span>
                    {item.sub && <span className="cmd-item-sub">{item.sub}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="cmd-foot">
          <span>Use ↑↓ to navigate · Enter to run</span>
          <span>{items.length} results</span>
        </div>
      </div>
    </div>
  );
}

