import { useState } from 'react';
import { ScrollText } from 'lucide-react';

const EVENT_BADGE = {
  VM_CREATED: 'badge-running',
  VM_STARTED: 'badge-running',
  VM_STOPPED: 'badge-stopped',
  VM_TERMINATED: 'badge-terminated',
  VM_MIGRATED: 'badge-indigo',
  VM_CREATE_REJECTED: 'badge-rejected',
  VM_START_REJECTED: 'badge-rejected',
  AUTOSCALE_OUT: 'badge-blue',
  AUTOSCALE_IN: 'badge-stopped',
  AUTOSCALE_REJECTED: 'badge-rejected',
  CONSOLIDATION_RUN: 'badge-online',
  HOST_POWER_OFF: 'badge-powered_off',
  HOST_POWER_ON: 'badge-online',
  POLICY_CHANGED: 'badge-blue',
};

export default function EventsPage({ events, isAdmin }) {
  const [filterType, setFilterType] = useState('ALL');

  const types = ['ALL', ...Array.from(new Set(events.map((e) => e.eventType)))];
  const filtered = filterType === 'ALL' ? events : events.filter((e) => e.eventType === filterType);

  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <ScrollText size={16} color="#2563eb" />
          Immutable Event Log ({filtered.length})
        </h3>
        <select
          className="form-select mono"
          style={{ width: 220, padding: '6px 10px', fontSize: 12 }}
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
        >
          {types.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">No events recorded yet.</div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Event</th>
                <th>VM</th>
                {isAdmin && <th>Tenant</th>}
                <th>Host Transition</th>
                <th>Reason / Details</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((ev) => (
                <tr key={ev.id}>
                  <td className="mono" style={{ fontSize: 11.5, whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                    {new Date(ev.createdAt).toLocaleString()}
                  </td>
                  <td>
                    <span className={`badge mono ${EVENT_BADGE[ev.eventType] || 'badge-neutral'}`} style={{ fontSize: 10.5 }}>
                      {ev.eventType}
                    </span>
                  </td>
                  <td className="mono" style={{ fontSize: 12 }}>
                    {ev.vmName || ev.vmId || '—'}
                  </td>
                  {isAdmin && <td style={{ fontSize: 12.5 }}>{ev.tenantName || 'Cluster'}</td>}
                  <td className="mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                    {ev.fromHostName && ev.toHostName && ev.fromHostName !== ev.toHostName
                      ? `${ev.fromHostName} → ${ev.toHostName}`
                      : ev.toHostName || ev.fromHostName || '—'}
                  </td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{ev.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
