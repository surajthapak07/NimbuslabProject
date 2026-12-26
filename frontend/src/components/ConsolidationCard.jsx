import { Leaf, Zap } from 'lucide-react';

export default function ConsolidationCard({ isAdmin, onConsolidate, busy, lastResult }) {
  const saved = lastResult?.summary?.energySaved;

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <Leaf size={16} color="#059669" />
          Power Consolidation (Bonus)
        </h3>
        {isAdmin && (
          <button
            type="button"
            className="btn btn-success btn-sm"
            onClick={onConsolidate}
            disabled={busy}
          >
            <Zap size={14} />
            <span>{busy ? 'Consolidating…' : 'Consolidate VMs'}</span>
          </button>
        )}
      </div>

      <div className="card-body">
        <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
          Packs running VMs onto the fewest physical hosts using First-Fit Decreasing bin-packing,
          logs every migration, powers off idle hosts, and calculates campus energy savings.
        </p>

        {lastResult ? (
          <div className="alert alert-success" style={{ display: 'block' }}>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>
              Consolidated: {lastResult.summary.migrationsCount} migration(s) ·{' '}
              {lastResult.summary.nowOnline}/{lastResult.summary.totalHosts} host(s) online ·{' '}
              {lastResult.summary.poweredOffCount} powered off
            </div>
            <div className="mono" style={{ fontSize: 12.5, display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <span>⚡ {saved.wattsSaved} W saved</span>
              <span>📊 {saved.kwhSavedPerMonth} kWh/mo</span>
              <span>₹{saved.costSavedInrPerMonth}/mo saved</span>
              <span>🌱 {saved.co2SavedKgPerMonth} kg CO₂/mo</span>
            </div>
          </div>
        ) : (
          <div className="form-hint">
            {isAdmin
              ? 'Click "Consolidate VMs" to bin-pack workloads and power down empty hosts.'
              : 'Admin-only action: sign in as admin to run cluster-wide consolidation.'}
          </div>
        )}
      </div>
    </div>
  );
}
