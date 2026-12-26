import { useState } from 'react';
import { TrendingUp, Plus, Zap, Trash2, Activity } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function AutoscalePage({ groups, tenants, images, onRefresh, notify }) {
  const { user, isAdmin } = useAuth();
  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState(user?.tenantId || tenants[0]?.id || 'tenant-cse');
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(images[0]?.id || 'ubuntu-24.04-lts');
  const [minVms, setMinVms] = useState(1);
  const [maxVms, setMaxVms] = useState(4);
  const [threshold, setThreshold] = useState(75);
  const [simLoad, setSimLoad] = useState(85);
  const [busyId, setBusyId] = useState(null);
  const [creating, setCreating] = useState(false);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await apiFetch('/api/autoscale-groups', {
        method: 'POST',
        body: JSON.stringify({
          name,
          tenantId: isAdmin ? tenantId : user?.tenantId,
          templateVcpu: Number(vcpu),
          templateRamGb: Number(ramGb),
          templateOsImage: osImage,
          minVms: Number(minVms),
          maxVms: Number(maxVms),
          scaleOutCpuPct: Number(threshold),
        }),
      });
      setName('');
      notify('success', 'Auto-scaling group created.');
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setCreating(false);
    }
  };

  const handleSimulate = async (groupId) => {
    setBusyId(groupId);
    try {
      const res = await apiFetch(`/api/autoscale-groups/${groupId}/simulate-load`, {
        method: 'POST',
        body: JSON.stringify({ cpuLoadPct: Number(simLoad) }),
      });
      notify(res.action === 'scale_out_rejected' ? 'error' : 'success', res.message);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleEvaluate = async (groupId) => {
    setBusyId(groupId);
    try {
      const res = await apiFetch(`/api/autoscale-groups/${groupId}/evaluate`, {
        method: 'POST',
      });
      notify(res.action === 'scale_out_rejected' ? 'error' : 'info', res.message);
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (groupId) => {
    if (!window.confirm('Delete this auto-scaling group? Existing VMs remain running.')) return;
    setBusyId(groupId);
    try {
      await apiFetch(`/api/autoscale-groups/${groupId}`, { method: 'DELETE' });
      notify('info', 'Auto-scaling group deleted.');
      await onRefresh();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack-md">
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <TrendingUp size={16} color="#4f46e5" />
            Active Auto-Scaling Groups (Bonus)
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="form-hint">Simulated spike load:</span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={simLoad}
              onChange={(e) => setSimLoad(Number(e.target.value))}
              style={{ width: 90 }}
            />
            <span className="mono badge badge-indigo">{simLoad}% CPU</span>
          </div>
        </div>

        <div className="card-body">
          {groups.length === 0 ? (
            <div className="empty-state">No auto-scaling groups configured yet.</div>
          ) : (
            <div className="stack-md">
              {groups.map((g) => (
                <div
                  key={g.id}
                  style={{
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: 16,
                    background: 'var(--bg-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong className="mono">{g.name}</strong>
                        <span className="badge badge-blue">{g.tenantName}</span>
                        <span className={`badge ${g.avgCpuPct >= g.scaleOutCpuPct ? 'badge-rejected' : 'badge-running'}`}>
                          Avg CPU: {g.avgCpuPct}%
                        </span>
                      </div>
                      <div className="form-hint mono" style={{ marginTop: 6 }}>
                        Template: {g.templateVcpu} vCPU / {g.templateRamGb} GB RAM / {g.templateOsImage} ·
                        Scale-out ≥ {g.scaleOutCpuPct}% · Scale-in ≤ {g.scaleInCpuPct}% ·
                        Size: {g.runningVms} running (min {g.minVms}, max {g.maxVms})
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-indigo btn-sm"
                        disabled={busyId === g.id}
                        onClick={() => handleSimulate(g.id)}
                      >
                        <Zap size={13} /> Set {simLoad}% &amp; Evaluate
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busyId === g.id}
                        onClick={() => handleEvaluate(g.id)}
                      >
                        <Activity size={13} /> Evaluate
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId === g.id}
                        onClick={() => handleDelete(g.id)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Plus size={16} color="#2563eb" />
            Create Auto-Scaling Group
          </h3>
        </div>
        <form onSubmit={handleCreate} className="card-body">
          <div className="form-grid">
            <div className="form-field">
              <label className="form-label">Group Name</label>
              <input
                className="form-input"
                placeholder="e.g. aiml-worker-pool"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
            <div className="form-field">
              <label className="form-label">Tenant</label>
              {isAdmin ? (
                <select className="form-select" value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              ) : (
                <input className="form-input" value={user?.tenantName || ''} disabled />
              )}
            </div>
            <div className="form-field">
              <label className="form-label">Template vCPU</label>
              <input type="number" min={1} max={16} className="form-input mono" value={vcpu} onChange={(e) => setVcpu(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Template RAM (GB)</label>
              <input type="number" min={1} max={32} className="form-input mono" value={ramGb} onChange={(e) => setRamGb(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">OS Image</label>
              <select className="form-select" value={osImage} onChange={(e) => setOsImage(e.target.value)}>
                {images.map((img) => (
                  <option key={img.id} value={img.id}>{img.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Scale-Out Threshold (Avg CPU %)</label>
              <input type="number" min={20} max={100} className="form-input mono" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Min VMs</label>
              <input type="number" min={1} max={4} className="form-input mono" value={minVms} onChange={(e) => setMinVms(e.target.value)} />
            </div>
            <div className="form-field">
              <label className="form-label">Max VMs</label>
              <input type="number" min={1} max={8} className="form-input mono" value={maxVms} onChange={(e) => setMaxVms(e.target.value)} />
            </div>
          </div>

          <div style={{ marginTop: 16 }}>
            <button type="submit" className="btn btn-primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create Auto-Scaling Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
