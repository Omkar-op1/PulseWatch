import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";

const ICON_MAP = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info
};

export default function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="toast-stack" aria-live="polite" aria-relevant="additions">
      {toasts.map((toast) => {
        const Icon = ICON_MAP[toast.tone] || Info;
        return (
          <div key={toast.id} className={`toast ${toast.tone || "info"}`} role="status">
            <div className="toast-icon">
              <Icon size={16} />
            </div>
            <div className="toast-body">
              <strong>{toast.title}</strong>
              {toast.message && <p>{toast.message}</p>}
            </div>
            <button
              className="icon-btn"
              style={{ width: 26, height: 26 }}
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
            >
              <X size={14} />
            </button>
            <span className="toast-progress" />
          </div>
        );
      })}
    </div>
  );
}

