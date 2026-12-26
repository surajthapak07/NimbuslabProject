import { useState } from 'react';
import { X, Sparkles, AlertCircle, Cpu } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function CreateVmModal({ open, onClose, images, tenants, hosts, config, policy, onCreated }) {
  const { user, isAdmin } = useAuth();

  const [name, setName] = useState('');
  const [tenantId, setTenantId] = useState(user?.tenantId || tenants[0]?.id || 'tenant-cse');
  const [vcpu, setVcpu] = useState(2);
  const [ramGb, setRamGb] = useState(4);
  const [osImage, setOsImage] = useState(images[0]?.id || 'ubuntu-24.04-lts');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Optional AI Bonus state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState(null);

  if (!open) return null;

  const rateVcpu = config?.billing?.ratePerVcpuHour ?? 3;
  const rateRam = config?.billing?.ratePerRamGbHour ?? 0.5;
  const hourlyEst = vcpu * rateVcpu + ramGb * rateRam;
  const monthlyEst = hourlyEst * 730;

  const onlineFittingHosts = hosts.filter(
    (h) => h.powerState === 'online' && h.freeVcpu >= Number(vcpu) && h.freeRamGb >= Number(ramGb)
  );
  const offFittingHosts = hosts.filter(
    (h) => h.powerState === 'powered_off' && h.freeVcpu >= Number(vcpu) && h.freeRamGb >= Number(ramGb)
  );

  const handleAiSuggest = async () => {
    if (!aiPrompt.trim()) return;
    setAiLoading(true);
    setError('');
    try {
      const rec = await apiFetch('/api/ai/recommend-vm', {
        method: 'POST',
        body: JSON.stringify({ prompt: aiPrompt }),
      });
      setVcpu(rec.vcpu);
      setRamGb(rec.ramGb);
      setOsImage(rec.osImage);
      if (!name.trim()) setName(rec.suggestedName);
      setAiResult(rec);
    } catch (err) {
      setError(err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch('/api/vms', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          tenantId: isAdmin ? tenantId : user?.tenantId,
          vcpu: Number(vcpu),
          ramGb: Number(ramGb),
          osImage,
        }),
      });
      setName('');
      setAiResult(null);
      setAiPrompt('');
      onCreated(res);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="create-vm-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 className="modal-title" id="create-vm-title">Provision Virtual Machine</h2>
            <div className="form-hint">
              Active placement policy: <strong>{policy === 'first-fit' ? 'First-Fit' : 'Best-Fit'}</strong>
            </div>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close modal">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {/* Optional AI Bonus Sizer */}
            <div className="ai-box">
              <div className="ai-box-header">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={14} /> AI VM Sizer (Bonus)
                </span>
                <span style={{ fontSize: 11, fontWeight: 500, color: '#4f46e5' }}>
                  Plain English → spec
                </span>
              </div>
              <div className="ai-input-row">
                <input
                  type="text"
                  className="form-input"
                  placeholder='e.g. "a Linux machine for a Python lab of 40 students"'
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-indigo btn-sm"
                  onClick={handleAiSuggest}
                  disabled={aiLoading || !aiPrompt.trim()}
                >
                  {aiLoading ? 'Sizing…' : 'Suggest'}
                </button>
              </div>
              {aiResult && (
                <div style={{ marginTop: 8, fontSize: 12, color: '#312e81', lineHeight: 1.45 }}>
                  <strong>Suggested:</strong> {aiResult.vcpu} vCPU, {aiResult.ramGb} GB RAM,{' '}
                  <span className="mono">{aiResult.osImage}</span> — {aiResult.reasoning}{' '}
                  <span className="badge badge-indigo" style={{ marginLeft: 4, fontSize: 10 }}>
                    {aiResult.provider}
                  </span>
                </div>
              )}
            </div>

            {error && (
              <div className="alert alert-error" style={{ marginBottom: 14 }}>
                <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Placement Rejected:</strong> {error}
                </div>
              </div>
            )}

            <div className="form-grid">
              <div className="form-field">
                <label className="form-label" htmlFor="vm-name">VM Name</label>
                <input
                  id="vm-name"
                  className="form-input"
                  placeholder="e.g. python-lab-batch-a"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={60}
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="vm-tenant">Tenant</label>
                {isAdmin ? (
                  <select
                    id="vm-tenant"
                    className="form-select"
                    value={tenantId}
                    onChange={(e) => setTenantId(e.target.value)}
                  >
                    {tenants.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="vm-tenant"
                    className="form-input"
                    value={user?.tenantName || user?.tenantId || ''}
                    disabled
                  />
                )}
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="vm-vcpu">vCPU (max 24/host w/ 1.5x overcommit)</label>
                <input
                  id="vm-vcpu"
                  type="number"
                  min={1}
                  max={64}
                  className="form-input mono"
                  value={vcpu}
                  onChange={(e) => setVcpu(Number(e.target.value))}
                  required
                />
              </div>

              <div className="form-field">
                <label className="form-label" htmlFor="vm-ram">RAM in GB (never overcommitted, max 32/host)</label>
                <input
                  id="vm-ram"
                  type="number"
                  min={1}
                  max={128}
                  className="form-input mono"
                  value={ramGb}
                  onChange={(e) => setRamGb(Number(e.target.value))}
                  required
                />
              </div>

              <div className="form-field full">
                <label className="form-label" htmlFor="vm-image">OS Image Catalogue ({images.length} images)</label>
                <select
                  id="vm-image"
                  className="form-select"
                  value={osImage}
                  onChange={(e) => setOsImage(e.target.value)}
                >
                  {images.map((img) => (
                    <option key={img.id} value={img.id}>
                      {img.name} — {img.defaultUseCase}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className={`alert ${
                onlineFittingHosts.length > 0
                  ? 'alert-info'
                  : offFittingHosts.length > 0
                  ? 'alert-warning'
                  : 'alert-error'
              }`}
              style={{ marginTop: 14 }}
            >
              <Cpu size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <div>
                  <strong>Fit preview:</strong>{' '}
                  {onlineFittingHosts.length > 0
                    ? `${onlineFittingHosts.length} online host(s) can fit (${onlineFittingHosts.map((h) => h.name).join(', ')})`
                    : offFittingHosts.length > 0
                    ? `Online hosts full — ${offFittingHosts[0].name} will auto-wake to fit this VM`
                    : 'No host currently fits this request — submit to test exact rejection reason'}
                </div>
                <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>
                  Estimated rate: ₹{hourlyEst.toFixed(2)}/hr (~₹{monthlyEst.toFixed(0)}/mo running)
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Placing VM…' : 'Create & Launch VM'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
