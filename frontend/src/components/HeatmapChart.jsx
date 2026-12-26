import { useState } from 'react';
import { Activity, Camera } from 'lucide-react';

function utilColor(pct, powerState) {
  if (powerState === 'powered_off') return '#e2e8f0';
  if (pct <= 0) return '#f1f5f9';
  if (pct < 25) return '#dbeafe';
  if (pct < 50) return '#93c5fd';
  if (pct < 75) return '#3b82f6';
  if (pct < 90) return '#f59e0b';
  return '#dc2626';
}

export default function HeatmapChart({ heatmap, isAdmin, onCaptureSnapshot, capturing }) {
  const [metric, setMetric] = useState('cpu'); // 'cpu' | 'ram'

  const hosts = heatmap?.hosts || [];

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <Activity size={16} color="#2563eb" />
          Host Utilisation Heatmap Over Time (Bonus)
        </h3>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="policy-switch" role="group" aria-label="Heatmap metric">
            <button
              type="button"
              className={metric === 'cpu' ? 'active' : ''}
              onClick={() => setMetric('cpu')}
            >
              CPU %
            </button>
            <button
              type="button"
              className={metric === 'ram' ? 'active' : ''}
              onClick={() => setMetric('ram')}
            >
              RAM %
            </button>
          </div>
          {isAdmin && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onCaptureSnapshot}
              disabled={capturing}
            >
              <Camera size={14} />
              <span>{capturing ? 'Capturing…' : 'Snapshot'}</span>
            </button>
          )}
        </div>
      </div>

      <div className="card-body">
        {hosts.length === 0 ? (
          <div className="empty-state">No utilisation snapshots recorded yet.</div>
        ) : (
          <>
            <div className="heatmap-grid">
              {hosts.map((host) => (
                <div className="heatmap-row" key={host.hostId}>
                  <div className="heatmap-host-label">{host.hostName}</div>
                  <div className="heatmap-cells">
                    {host.points.map((pt, idx) => {
                      const val = metric === 'cpu' ? pt.cpuUtilPct : pt.ramUtilPct;
                      const timeStr = new Date(pt.recordedAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      const title =
                        pt.powerState === 'powered_off'
                          ? `${host.hostName} @ ${timeStr}: Powered Off`
                          : `${host.hostName} @ ${timeStr}: ${metric.toUpperCase()} ${val}% (${pt.usedVcpu}/${pt.totalVcpu} vCPU, ${pt.usedRamGb}/${pt.totalRamGb} GB RAM)`;
                      return (
                        <div
                          key={`${host.hostId}-${idx}`}
                          className="heatmap-cell"
                          style={{ background: utilColor(val, pt.powerState) }}
                          title={title}
                        />
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="heatmap-legend">
              <span>Low</span>
              <span className="legend-swatch" style={{ background: '#e2e8f0' }} title="Powered off" />
              <span className="legend-swatch" style={{ background: '#dbeafe' }} title="1–24%" />
              <span className="legend-swatch" style={{ background: '#93c5fd' }} title="25–49%" />
              <span className="legend-swatch" style={{ background: '#3b82f6' }} title="50–74%" />
              <span className="legend-swatch" style={{ background: '#f59e0b' }} title="75–89%" />
              <span className="legend-swatch" style={{ background: '#dc2626' }} title="90–100%" />
              <span>High · Hover cells for exact snapshot values</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
