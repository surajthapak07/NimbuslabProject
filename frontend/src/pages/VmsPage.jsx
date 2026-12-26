import { useState } from 'react';
import { Play, Square, ArrowRightLeft, Trash2, Plus, Search } from 'lucide-react';

export default function VmsPage({
  vms,
  isAdmin,
  onOpenCreate,
  onVmAction,
  onOpenMigrate,
  busyVmId,
}) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const filtered = vms.filter((vm) => {
    if (statusFilter !== 'all' && vm.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        vm.name.toLowerCase().includes(q) ||
        vm.osImage.toLowerCase().includes(q) ||
        vm.hostName.toLowerCase().includes(q) ||
        (vm.tenantName || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="stack-md">
      <div className="card">
        <div className="card-header">
          <div className="filter-bar">
            <div style={{ position: 'relative' }}>
              <Search
                size={14}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                type="text"
                className="form-input"
                style={{ paddingLeft: 30, width: 230, fontSize: 13 }}
                placeholder="Search name, host, image…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className="policy-switch">
              {['all', 'running', 'stopped', 'terminated'].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={statusFilter === st ? 'active' : ''}
                  onClick={() => setStatusFilter(st)}
                  style={{ textTransform: 'capitalize' }}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreate}>
            <Plus size={14} />
            <span>Create VM</span>
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">No virtual machines match this filter.</div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>VM Name</th>
                  {isAdmin && <th>Tenant</th>}
                  <th>Host</th>
                  <th>Size</th>
                  <th>OS Image</th>
                  <th>Status</th>
                  <th>CPU Load</th>
                  <th style={{ textAlign: 'right' }}>Lifecycle Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((vm) => {
                  const busy = busyVmId === vm.id;
                  return (
                    <tr key={vm.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{vm.name}</div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {vm.id}
                          {vm.autoscaleGroupName ? ` · ASG: ${vm.autoscaleGroupName}` : ''}
                        </div>
                      </td>
                      {isAdmin && <td>{vm.tenantName || vm.tenantId}</td>}
                      <td className="mono" style={{ fontSize: 12.5 }}>{vm.hostName}</td>
                      <td className="mono" style={{ fontSize: 12.5 }}>
                        {vm.vcpu} vCPU / {vm.ramGb} GB
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>{vm.osImage}</td>
                      <td>
                        <span className={`badge badge-${vm.status}`} style={{ textTransform: 'capitalize' }}>
                          {vm.status}
                        </span>
                      </td>
                      <td>
                        {vm.status === 'running' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <input
                              type="range"
                              min={5}
                              max={100}
                              step={5}
                              value={vm.cpuLoadPct}
                              disabled={busy}
                              onChange={(e) =>
                                onVmAction(vm.id, { action: 'load', cpuLoadPct: Number(e.target.value) })
                              }
                              style={{ width: 68 }}
                              title="Simulate VM CPU load percentage (drives auto-scaling)"
                            />
                            <span className="mono" style={{ fontSize: 12, minWidth: 34 }}>
                              {vm.cpuLoadPct}%
                            </span>
                          </div>
                        ) : (
                          <span className="mono" style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {vm.status === 'stopped' && (
                            <button
                              type="button"
                              className="btn btn-success btn-sm"
                              disabled={busy}
                              onClick={() => onVmAction(vm.id, { action: 'start' })}
                            >
                              <Play size={12} /> Start
                            </button>
                          )}
                          {vm.status === 'running' && (
                            <button
                              type="button"
                              className="btn btn-warning btn-sm"
                              disabled={busy}
                              onClick={() => onVmAction(vm.id, { action: 'stop' })}
                            >
                              <Square size={12} /> Stop
                            </button>
                          )}
                          {isAdmin && vm.status === 'running' && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => onOpenMigrate(vm)}
                            >
                              <ArrowRightLeft size={12} /> Migrate
                            </button>
                          )}
                          {vm.status !== 'terminated' && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={busy}
                              onClick={() => {
                                if (window.confirm(`Permanently terminate "${vm.name}"? This closes billing and cannot be undone.`)) {
                                  onVmAction(vm.id, { action: 'terminate' });
                                }
                              }}
                            >
                              <Trash2 size={12} /> Terminate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="alert alert-info">
        <span>
          <strong>Tip:</strong> Stopping a VM immediately releases its vCPU and RAM for other VMs while keeping it pinned to its host.
          If another VM fills that host and you click <strong>Start</strong>, NimbusLab automatically migrates it to another host with room (or rejects the restart with an exact reason).
        </span>
      </div>
    </div>
  );
}
