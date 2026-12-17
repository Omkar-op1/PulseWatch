import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { io } from "socket.io-client";
import { api, getErrorMessage, socketUrl } from "./api.js";
import AnalyticsView from "./components/AnalyticsView.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import ConfirmDialog from "./components/ConfirmDialog.jsx";
import DetailDrawer from "./components/DetailDrawer.jsx";
import IncidentsView from "./components/IncidentsView.jsx";
import MonitorModal from "./components/MonitorModal.jsx";
import ServicesView from "./components/ServicesView.jsx";
import SettingsView from "./components/SettingsView.jsx";
import ShortcutsModal from "./components/ShortcutsModal.jsx";
import Sidebar from "./components/Sidebar.jsx";
import StatusPageView from "./components/StatusPageView.jsx";
import ToastStack from "./components/ToastStack.jsx";
import Topbar from "./components/Topbar.jsx";
import { playStatusChime, showDesktopNotification } from "./utils/sound.js";

const VIEW_ORDER = ["services", "incidents", "analytics", "status", "settings"];

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const initialStandalone = useMemo(() => {
    try {
      return new URLSearchParams(window.location.search).get("view") === "status";
    } catch {
      return false;
    }
  }, []);

  const [standaloneStatus, setStandaloneStatus] = useState(initialStandalone);
  const [activeView, setActiveView] = useState("services");
  const [theme, setTheme] = useState(() => readStorage("pw_theme", "dark"));
  const [viewMode, setViewMode] = useState(() => readStorage("pw_view_mode", "table"));
  const [prefs, setPrefs] = useState(() => readStorage("pw_prefs", { soundAlerts: true, desktopAlerts: false }));

  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [lastUpdated, setLastUpdated] = useState(new Date());
  const [socketConnected, setSocketConnected] = useState(false);
  const [dbConnected, setDbConnected] = useState(true);
  const [openIncidentsCount, setOpenIncidentsCount] = useState(0);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const [checkingMap, setCheckingMap] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [modalState, setModalState] = useState({ open: false, editing: null });
  const [submitting, setSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [toasts, setToasts] = useState([]);
  const [alerts, setAlerts] = useState([]);

  const searchInputRef = useRef(null);
  const toastTimersRef = useRef(new Map());
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;

  // Apply theme to document root
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#080b0f" : "#f4f6f9");
    try {
      window.localStorage.setItem("pw_theme", JSON.stringify(theme));
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem("pw_view_mode", JSON.stringify(viewMode));
    } catch {
      // Ignore storage errors
    }
  }, [viewMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem("pw_prefs", JSON.stringify(prefs));
    } catch {
      // Ignore storage errors
    }
  }, [prefs]);

  const dismissToast = useCallback((id) => {
    const timer = toastTimersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [{ id, tone: "info", ...toast }, ...prev].slice(0, 4));
    const timer = window.setTimeout(() => dismissToast(id), 5600);
    toastTimersRef.current.set(id, timer);
  }, [dismissToast]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }, []);

  const refresh = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const [servicesRes, healthRes] = await Promise.all([
        api.get("/services"),
        api.get("/health/details").catch(() => null)
      ]);
      const data = servicesRes.data;
      setServices(data);
      const localOpenCount = data.filter((s) => Boolean(s.openIncident)).length;
      if (healthRes?.data) {
        setDbConnected(healthRes.data.database === "connected");
        setOpenIncidentsCount(healthRes.data.counts?.openIncidents ?? localOpenCount);
      } else {
        setOpenIncidentsCount(localOpenCount);
      }
      setLoadError("");
      setLastUpdated(new Date());
      setRefreshSignal((n) => n + 1);
    } catch (error) {
      if (!silent) setLoadError(getErrorMessage(error));
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Socket.IO realtime subscription
  useEffect(() => {
    const socket = io(socketUrl, {
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
      timeout: 6000
    });

    socket.on("connect", () => setSocketConnected(true));
    socket.on("disconnect", () => setSocketConnected(false));

    socket.on("check:completed", (check) => {
      setServices((current) => {
        const next = current.map((service) =>
          service._id === check.serviceId
            ? {
                ...service,
                lastStatus: check.status,
                lastStatusCode: check.statusCode,
                lastLatencyMs: check.latencyMs,
                lastError: check.error,
                consecutiveFailures: check.consecutiveFailures ?? service.consecutiveFailures,
                tlsDaysRemaining: check.tlsDaysRemaining !== undefined ? check.tlsDaysRemaining : service.tlsDaysRemaining,
                tlsIssuer: check.tlsIssuer !== undefined ? check.tlsIssuer : service.tlsIssuer,
                lastCheckedAt: check.checkedAt,
                stats: check.stats || service.stats,
                openIncident: check.openIncident !== undefined ? check.openIncident : service.openIncident,
                recentChecks: [
                  {
                    _id: check._id || `live-${Date.now()}`,
                    status: check.status,
                    statusCode: check.statusCode,
                    latencyMs: check.latencyMs,
                    error: check.error,
                    source: check.source,
                    checkedAt: check.checkedAt
                  },
                  ...(service.recentChecks || [])
                ].slice(0, 30)
              }
            : service
        );
        setOpenIncidentsCount(next.filter((s) => Boolean(s.openIncident)).length);
        return next;
      });
      setLastUpdated(new Date());
      setRefreshSignal((n) => n + 1);
    });

    socket.on("service:status-changed", (change) => {
      const tone = change.status === "up" ? "success" : change.status === "degraded" ? "warning" : "error";
      const label = change.status === "up" ? "recovered" : change.status === "degraded" ? "is degraded" : "went offline";
      const title = `${change.serviceName} ${label}`;
      const message = change.error || `Changed from ${change.previousStatus} to ${change.status}.`;

      notify({ tone, title, message });
      setAlerts((prev) => [
        {
          id: `${Date.now()}-${change.serviceId}`,
          serviceId: change.serviceId,
          status: change.status,
          title,
          message,
          timestamp: change.checkedAt || new Date().toISOString()
        },
        ...prev
      ].slice(0, 20));

      if (prefsRef.current.soundAlerts) playStatusChime(change.status);
      if (prefsRef.current.desktopAlerts) showDesktopNotification(`Pulsewatch: ${title}`, message);
    });

    socket.on("incident:opened", () => setRefreshSignal((n) => n + 1));
    socket.on("incident:resolved", () => setRefreshSignal((n) => n + 1));
    socket.on("incident:updated", () => setRefreshSignal((n) => n + 1));
    socket.on("service:created", () => refresh({ silent: true }));
    socket.on("services:updated", () => refresh({ silent: true }));

    return () => socket.disconnect();
  }, [notify, refresh]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    if (standaloneStatus) return;

    function handleKeyDown(event) {
      const target = event.target;
      const inEditable =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }

      if (event.key === "Escape") {
        if (confirmState) setConfirmState(null);
        else if (commandOpen) setCommandOpen(false);
        else if (shortcutsOpen) setShortcutsOpen(false);
        else if (modalState.open) setModalState({ open: false, editing: null });
        else if (selectedId) setSelectedId(null);
        else if (mobileMenuOpen) setMobileMenuOpen(false);
        return;
      }

      if (inEditable || event.metaKey || event.ctrlKey || event.altKey) return;
      if (commandOpen || modalState.open || confirmState) return;

      const key = event.key.toLowerCase();
      if (key === "/") {
        event.preventDefault();
        setActiveView("services");
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (key === "n") {
        event.preventDefault();
        setModalState({ open: true, editing: null });
      } else if (key === "r") {
        event.preventDefault();
        refresh();
        notify({ tone: "info", title: "Dashboard refreshed" });
      } else if (key === "t") {
        event.preventDefault();
        toggleTheme();
      } else if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
      } else if (["1", "2", "3", "4", "5"].includes(key)) {
        event.preventDefault();
        setActiveView(VIEW_ORDER[Number(key) - 1]);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [standaloneStatus, confirmState, commandOpen, shortcutsOpen, modalState.open, selectedId, mobileMenuOpen, refresh, notify, toggleTheme]);

  const selectedService = useMemo(
    () => (selectedId ? services.find((s) => s._id === selectedId) || null : null),
    [selectedId, services]
  );

  async function saveMonitor(payload, editId) {
    setSubmitting(true);
    try {
      if (editId) {
        await api.patch(`/services/${editId}`, payload);
        notify({ tone: "success", title: "Monitor updated", message: payload.name });
      } else {
        const { data } = await api.post("/services", payload);
        notify({ tone: "success", title: "Monitor added", message: `${data.name} is ready for checks.` });
      }
      await refresh({ silent: true });
    } finally {
      setSubmitting(false);
    }
  }

  async function runCheck(service) {
    setCheckingMap((prev) => ({ ...prev, [service._id]: true }));
    try {
      const { data } = await api.post(`/services/${service._id}/check`);
      const tone = data.status === "up" ? "success" : data.status === "degraded" ? "warning" : "error";
      notify({
        tone,
        title: `${service.name}: ${data.status.toUpperCase()}`,
        message: `${data.statusCode ? `HTTP ${data.statusCode} · ` : ""}${data.latencyMs} ms${data.error ? ` — ${data.error}` : ""}`
      });
    } catch (error) {
      notify({ tone: "warning", title: "Check skipped", message: getErrorMessage(error) });
    } finally {
      setCheckingMap((prev) => ({ ...prev, [service._id]: false }));
    }
  }

  function runCheckById(id) {
    const svc = services.find((s) => s._id === id);
    if (svc) runCheck(svc);
  }

  async function toggleService(service) {
    try {
      await api.patch(`/services/${service._id}`, { active: !service.active });
      notify({
        tone: "info",
        title: service.active ? "Monitor paused" : "Monitor resumed",
        message: service.name
      });
      await refresh({ silent: true });
    } catch (error) {
      notify({ tone: "error", title: "Update failed", message: getErrorMessage(error) });
    }
  }

  async function toggleStar(service) {
    try {
      await api.patch(`/services/${service._id}`, { starred: !service.starred });
      await refresh({ silent: true });
    } catch (error) {
      notify({ tone: "error", title: "Could not update pin", message: getErrorMessage(error) });
    }
  }

  function requestDelete(service) {
    setConfirmState({
      title: `Remove "${service.name}"?`,
      message: "This will permanently delete the monitor along with all recorded check history and incidents.",
      confirmLabel: "Remove monitor",
      danger: true,
      action: async () => {
        await api.delete(`/services/${service._id}`);
        if (selectedId === service._id) setSelectedId(null);
        await refresh({ silent: true });
        notify({ tone: "info", title: "Monitor removed", message: service.name });
      }
    });
  }

  async function handleBulkAction(action, ids) {
    if (action === "delete") {
      setConfirmState({
        title: `Delete ${ids.length} monitor${ids.length === 1 ? "" : "s"}?`,
        message: "Selected monitors, their check history, and associated incidents will be permanently removed.",
        confirmLabel: `Delete ${ids.length}`,
        danger: true,
        action: async () => {
          await api.post("/services/bulk", { action: "delete", ids });
          if (selectedId && ids.includes(selectedId)) setSelectedId(null);
          await refresh({ silent: true });
          notify({ tone: "info", title: `Deleted ${ids.length} monitor${ids.length === 1 ? "" : "s"}` });
        }
      });
      return;
    }

    try {
      const { data } = await api.post("/services/bulk", { action, ids });
      if (action === "check") {
        notify({
          tone: "success",
          title: "Batch check complete",
          message: `Checked ${data.checked} monitor${data.checked === 1 ? "" : "s"}${data.skipped ? ` (${data.skipped} skipped on cooldown)` : ""}.`
        });
      } else {
        notify({
          tone: "info",
          title: action === "pause" ? "Monitors paused" : "Monitors resumed",
          message: `Updated ${data.updated} monitor${data.updated === 1 ? "" : "s"}.`
        });
      }
      await refresh({ silent: true });
    } catch (error) {
      notify({ tone: "error", title: "Bulk action failed", message: getErrorMessage(error) });
    }
  }

  async function executeConfirm() {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (error) {
      notify({ tone: "error", title: "Action failed", message: getErrorMessage(error) });
    } finally {
      setConfirmBusy(false);
    }
  }

  function exitStandalone() {
    setStandaloneStatus(false);
    setActiveView("services");
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("view");
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore history error
    }
  }

  if (standaloneStatus) {
    return (
      <>
        <StatusPageView
          standalone
          refreshSignal={refreshSignal}
          onExitStandalone={exitStandalone}
          notify={notify}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar
        activeView={activeView}
        onNavigate={setActiveView}
        serviceCount={services.length}
        openIncidentsCount={openIncidentsCount}
        socketConnected={socketConnected}
        dbConnected={dbConnected}
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <main className="main-content">
        <Topbar
          activeView={activeView}
          socketConnected={socketConnected}
          onOpenMobile={() => setMobileMenuOpen(true)}
          onOpenCommand={() => setCommandOpen(true)}
          onOpenAdd={() => setModalState({ open: true, editing: null })}
          alerts={alerts}
          onClearAlerts={() => setAlerts([])}
          onSelectServiceById={(id) => {
            setActiveView("services");
            setSelectedId(id);
          }}
          onNavigateIncidents={() => setActiveView("incidents")}
        />

        {activeView === "services" && (
          <ServicesView
            services={services}
            loading={loading}
            loadError={loadError}
            lastUpdated={lastUpdated}
            checkingMap={checkingMap}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            searchInputRef={searchInputRef}
            onRefresh={() => refresh()}
            onOpenAdd={() => setModalState({ open: true, editing: null })}
            onSelect={(service) => setSelectedId(service._id)}
            onCheck={runCheck}
            onToggle={toggleService}
            onStar={toggleStar}
            onEdit={(service) => setModalState({ open: true, editing: service })}
            onDelete={requestDelete}
            onBulkAction={handleBulkAction}
            onOpenStatusPage={() => setActiveView("status")}
          />
        )}

        {activeView === "incidents" && (
          <IncidentsView
            refreshSignal={refreshSignal}
            onCheckServiceById={runCheckById}
            notify={notify}
          />
        )}

        {activeView === "analytics" && (
          <AnalyticsView
            refreshSignal={refreshSignal}
            onSelectServiceById={(id) => {
              setActiveView("services");
              setSelectedId(id);
            }}
          />
        )}

        {activeView === "status" && (
          <StatusPageView refreshSignal={refreshSignal} notify={notify} />
        )}

        {activeView === "settings" && (
          <SettingsView
            services={services}
            theme={theme}
            onSetTheme={setTheme}
            viewMode={viewMode}
            onChangeViewMode={setViewMode}
            prefs={prefs}
            onUpdatePrefs={(patch) => setPrefs((prev) => ({ ...prev, ...patch }))}
            notify={notify}
          />
        )}

        <footer className="page-footer">
          <span>
            <strong style={{ color: "var(--text-secondary)" }}>Pulsewatch</strong> · Real-time service observability
          </span>
          <span>Authorized public HTTP(S) endpoints only · DNS pinned · Press ? for shortcuts</span>
        </footer>
      </main>

      {modalState.open && (
        <MonitorModal
          initial={modalState.editing}
          submitting={submitting}
          onClose={() => setModalState({ open: false, editing: null })}
          onSave={saveMonitor}
        />
      )}

      {selectedService && (
        <DetailDrawer
          service={selectedService}
          busyCheck={Boolean(checkingMap[selectedService._id])}
          onClose={() => setSelectedId(null)}
          onCheck={runCheck}
          onToggle={toggleService}
          onStar={toggleStar}
          onEdit={(service) => setModalState({ open: true, editing: service })}
          onDelete={requestDelete}
        />
      )}

      {commandOpen && (
        <CommandPalette
          services={services}
          theme={theme}
          onClose={() => setCommandOpen(false)}
          onNavigate={setActiveView}
          onSelectService={(service) => {
            setActiveView("services");
            setSelectedId(service._id);
          }}
          onOpenAdd={() => setModalState({ open: true, editing: null })}
          onRefresh={() => refresh()}
          onToggleTheme={toggleTheme}
        />
      )}

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {confirmState && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          busy={confirmBusy}
          onConfirm={executeConfirm}
          onCancel={() => setConfirmState(null)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
