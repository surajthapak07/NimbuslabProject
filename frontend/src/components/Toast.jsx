import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts.length) return null;

  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.type === 'success' && <CheckCircle2 size={16} color="#34d399" style={{ flexShrink: 0, marginTop: 1 }} />}
          {t.type === 'error' && <AlertCircle size={16} color="#f87171" style={{ flexShrink: 0, marginTop: 1 }} />}
          {t.type === 'info' && <Info size={16} color="#60a5fa" style={{ flexShrink: 0, marginTop: 1 }} />}
          <span style={{ flex: 1, lineHeight: 1.4 }}>{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
            aria-label="Dismiss"
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
