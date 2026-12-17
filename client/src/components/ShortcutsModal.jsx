import { X } from "lucide-react";

const SHORTCUTS = [
  { keys: ["Ctrl", "K"], desc: "Open command palette" },
  { keys: ["/"], desc: "Focus service search" },
  { keys: ["N"], desc: "Add new monitor" },
  { keys: ["R"], desc: "Refresh dashboard data" },
  { keys: ["1–5"], desc: "Switch workspace views" },
  { keys: ["T"], desc: "Toggle dark / light theme" },
  { keys: ["?"], desc: "Show keyboard shortcuts" },
  { keys: ["Esc"], desc: "Close open drawer or dialog" }
];

export default function ShortcutsModal({ onClose }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className="modal sm" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
        <div className="modal-head">
          <div>
            <span className="eyebrow">Productivity</span>
            <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div style={{ marginTop: 14 }}>
          {SHORTCUTS.map((item) => (
            <div key={item.desc} className="shortcut-row">
              <span>{item.desc}</span>
              <span style={{ display: "inline-flex", gap: 4 }}>
                {item.keys.map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

