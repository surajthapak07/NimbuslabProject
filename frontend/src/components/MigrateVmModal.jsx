import { useState } from 'react';
import { X, ArrowRightLeft, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api/client.js';

export default function MigrateVmModal({ vm, hosts, onClose, onMigrated }) {
  const candidates = hosts.filter((h) => h.id !== vm?.hostId);
  const firstEligible = candidates.find(
    (h) => h.powerState === 'online' && h.freeVcpu >= vm?.vcpu && h.freeRamGb >= vm?.ramGb
  );
  const [targetHostId, setTargetHostId] = useState(firstEligible?.id || candidates[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!vm) return null;

  const handleMigrate = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch(`/api/vms/${vm.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'migrate', targetHostId }),
      });
      onMigrated(res);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel" style={{ maxWidth: 480 }}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Live Migrate VM</h2>
            <div className="form-hint mono">
              {vm.name} ({vm.vcpu} vCPU / {vm.ramGb} GB RAM) · currently on {vm.hostName}
            </div>
          </div>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleMigrate}>
          <div className="modal-body">
            {error && (
              <div className="alert alert-error" style={{ marginBottom: 14 }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="target-host">Select target physical host</label>
              <select
                id="target-host"
                className="form-select mono"
                value={targetHostId}
                onChange={(e) => setTargetHostId(e.target.value)}
              >
                {candidates.map((h) => {
                  const fits = h.powerState === 'online' && h.freeVcpu >= vm.vcpu && h.freeRamGb >= vm.ramGb;
                  return (
                    <option key={h.id} value={h.id}>
                      {h.name} — {h.powerState === 'powered_off' ? 'POWERED OFF' : `${h.freeVcpu} vCPU / ${h.freeRamGb} GB free`} {fits ? '✓' : '✗'}
                    </option>
                  );
                })}
              </select>
              <div className="form-hint">
                Selecting an ineligible host will be rejected server-side with an exact reason. Every successful migration is recorded in the event log.
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting || !targetHostId}>
              <ArrowRightLeft size={14} />
              <span>{submitting ? 'Migrating…' : 'Migrate Now'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
