import { AlertTriangle, LoaderCircle, X } from "lucide-react";

export default function ConfirmDialog({
  title,
  message,
  confirmLabel = "Confirm",
  danger = false,
  busy = false,
  onConfirm,
  onCancel
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <section className="modal sm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title">
        <div className="modal-head">
          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
            <div
              className="kpi-icon red"
              style={{
                background: danger ? "var(--offline-soft)" : "var(--warning-soft)",
                color: danger ? "var(--offline-text)" : "var(--warning-text)"
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <h2 id="confirm-title" style={{ marginTop: 0, fontSize: 17 }}>{title}</h2>
          </div>
          <button className="icon-btn" onClick={onCancel} disabled={busy} aria-label="Close">
            <X size={17} />
          </button>
        </div>
        <p className="modal-desc" style={{ marginBottom: 4, marginTop: 14 }}>{message}</p>
        <div className="modal-foot">
          <button className="btn secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button className={`btn ${danger ? "danger" : "primary"}`} onClick={onConfirm} disabled={busy}>
            {busy && <LoaderCircle size={15} className="spin" />}
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}

