import { Fragment, useEffect, useState } from 'react';
import { ReceiptIndianRupee, Download, ChevronDown, ChevronRight, RefreshCw } from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function BillingPage({ tenants }) {
  const { user, isAdmin } = useAuth();
  const [selectedTenantId, setSelectedTenantId] = useState(
    user?.tenantId || tenants[0]?.id || 'tenant-cse'
  );
  const [bill, setBill] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [expandedVm, setExpandedVm] = useState(null);

  useEffect(() => {
    if (!isAdmin && user?.tenantId) {
      setSelectedTenantId(user.tenantId);
    } else if (isAdmin && !selectedTenantId && tenants[0]?.id) {
      setSelectedTenantId(tenants[0].id);
    }
  }, [isAdmin, user, tenants, selectedTenantId]);

  const loadBill = async (tid) => {
    if (!tid) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch(`/api/tenants/${tid}/bill`);
      setBill(data);
    } catch (err) {
      setError(err.message);
      setBill(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBill(selectedTenantId);
  }, [selectedTenantId]);

  const exportCsv = () => {
    if (!bill) return;
    const header = ['VM ID', 'VM Name', 'Status', 'vCPU', 'RAM (GB)', 'Running Periods', 'Running Hours', 'vCPU Cost (INR)', 'RAM Cost (INR)', 'Total Cost (INR)'];
    const rows = bill.lineItems.map((i) => [
      i.vmId,
      i.vmName,
      i.status,
      i.vcpu,
      i.ramGb,
      i.periodCount,
      i.runningHours.toFixed(4),
      i.vcpuCost.toFixed(2),
      i.ramCost.toFixed(2),
      i.totalCost.toFixed(2),
    ]);
    const csv = [header, ...rows].map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nimbuslab-bill-${bill.tenantId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="stack-md">
      <div className="card">
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <h3 className="card-title">
              <ReceiptIndianRupee size={16} color="#2563eb" />
              Tenant Invoice (Event-Log Metered)
            </h3>
            {isAdmin && (
              <select
                className="form-select"
                style={{ width: 220, padding: '6px 10px', fontSize: 13 }}
                value={selectedTenantId}
                onChange={(e) => setSelectedTenantId(e.target.value)}
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => loadBill(selectedTenantId)}
              disabled={loading}
            >
              <RefreshCw size={13} /> Recalculate
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={exportCsv}
              disabled={!bill}
            >
              <Download size={13} /> Export CSV
            </button>
          </div>
        </div>

        <div className="card-body">
          {error && <div className="alert alert-error">{error}</div>}
          {loading && !bill && <div className="empty-state">Computing bill from event log…</div>}

          {bill && (
            <>
              <div className="kpi-grid" style={{ marginBottom: 18 }}>
                <div className="kpi-card">
                  <div className="kpi-label">Total Bill (INR)</div>
                  <div className="kpi-value mono" style={{ color: '#2563eb' }}>
                    ₹{bill.totals.totalCost.toFixed(2)}
                  </div>
                  <div className="kpi-hint">Tenant: {bill.tenantName}</div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">vCPU Charge</div>
                  <div className="kpi-value mono">₹{bill.totals.vcpuCost.toFixed(2)}</div>
                  <div className="kpi-hint mono">
                    {bill.totals.vcpuHours.toFixed(2)} vCPU-hr × ₹{bill.rates.perVcpuHour}/hr
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">RAM Charge</div>
                  <div className="kpi-value mono">₹{bill.totals.ramCost.toFixed(2)}</div>
                  <div className="kpi-hint mono">
                    {bill.totals.ramGbHours.toFixed(2)} GB-hr × ₹{bill.rates.perRamGbHour}/hr
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-label">Billed Running Time</div>
                  <div className="kpi-value mono">{bill.totals.runningHours.toFixed(2)} hr</div>
                  <div className="kpi-hint">Excludes Stopped &amp; Terminated time</div>
                </div>
              </div>

              <div className="table-wrap" style={{ border: '1px solid var(--border)', borderRadius: 10 }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }} />
                      <th>VM</th>
                      <th>Status</th>
                      <th>Size</th>
                      <th>Running Periods</th>
                      <th>Billed Hours</th>
                      <th>vCPU ₹</th>
                      <th>RAM ₹</th>
                      <th>Total ₹</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bill.lineItems.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="empty-state">No VMs recorded for this tenant yet.</td>
                      </tr>
                    ) : (
                      bill.lineItems.map((item) => {
                        const open = expandedVm === item.vmId;
                        return (
                          <Fragment key={item.vmId}>
                            <tr
                              onClick={() => setExpandedVm(open ? null : item.vmId)}
                              style={{ cursor: 'pointer' }}
                            >
                              <td>
                                {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                              </td>
                              <td>
                                <div style={{ fontWeight: 600 }}>{item.vmName}</div>
                                <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                                  {item.vmId}
                                </div>
                              </td>
                              <td>
                                <span className={`badge badge-${item.status}`} style={{ textTransform: 'capitalize' }}>
                                  {item.status}
                                </span>
                              </td>
                              <td className="mono" style={{ fontSize: 12.5 }}>
                                {item.vcpu} vCPU / {item.ramGb} GB
                              </td>
                              <td className="mono">{item.periodCount} interval(s)</td>
                              <td className="mono">{item.runningHours.toFixed(3)} hr</td>
                              <td className="mono">₹{item.vcpuCost.toFixed(2)}</td>
                              <td className="mono">₹{item.ramCost.toFixed(2)}</td>
                              <td className="mono"><strong>₹{item.totalCost.toFixed(2)}</strong></td>
                            </tr>
                            {open && (
                              <tr key={`${item.vmId}-details`} style={{ background: '#f8fafc' }}>
                                <td colSpan={9} style={{ padding: '12px 24px' }}>
                                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                                    Event-log Running Intervals (click row to collapse)
                                  </div>
                                  {item.runningPeriods.map((p, idx) => (
                                    <div
                                      key={idx}
                                      className="mono"
                                      style={{
                                        fontSize: 12,
                                        color: 'var(--text-secondary)',
                                        display: 'flex',
                                        gap: 16,
                                        flexWrap: 'wrap',
                                        padding: '4px 0',
                                      }}
                                    >
                                      <span>#{idx + 1}</span>
                                      <span>Start: {new Date(p.startedAt).toLocaleString()}</span>
                                      <span>
                                        Stop: {p.ongoing ? 'Currently Running (as of now)' : new Date(p.stoppedAt).toLocaleString()}
                                      </span>
                                      <span>Duration: {p.durationHours.toFixed(4)} hr</span>
                                      <span style={{ color: 'var(--primary)', fontWeight: 600 }}>
                                        ₹{p.cost.toFixed(2)}
                                      </span>
                                    </div>
                                  ))}
                                </td>
                              </tr>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="form-hint" style={{ marginTop: 12 }}>
                Method: <span className="mono">{bill.billingMethod}</span> · As of{' '}
                {new Date(bill.asOf).toLocaleString()} · Click any VM row to inspect exact start/stop periods.
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
