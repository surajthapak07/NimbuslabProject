import { useState } from 'react';
import { BookOpen, HeartPulse, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api/client.js';

const ENDPOINTS = [
  ['GET', '/health', 'Public', 'Returns { roll_no, problem: 1, commit } for deployment verification'],
  ['POST', '/api/auth/login', 'Public', 'Authenticates admin or tenant user and issues JWT'],
  ['POST', '/api/auth/register', 'Public', 'Self-service tenant signup (on-demand onboarding)'],
  ['GET', '/api/hosts', 'Auth', 'Returns physical, overcommitted virtual, used & free capacity for all 4 hosts'],
  ['POST', '/api/hosts/consolidate', 'Admin', 'FFD bin-packing consolidation, powers off empty hosts & energy saved'],
  ['GET', '/api/hosts/heatmap', 'Auth', 'Returns persistent host utilisation time-series snapshots'],
  ['PATCH', '/api/hosts/:id/power', 'Admin', 'Power on/off an empty physical host'],
  ['GET', '/api/vms', 'Auth', 'Lists VMs (tenant sees only own; admin sees all)'],
  ['POST', '/api/vms', 'Auth', 'Creates VM placed by active policy; rejects with exact reason if full'],
  ['PATCH', '/api/vms/:id', 'Auth', 'Lifecycle actions: start, stop, terminate, migrate (admin), load'],
  ['GET', '/api/tenants/:id/bill', 'Auth', 'Computes INR bill strictly from Running periods in event log'],
  ['GET / PATCH', '/api/policy', 'Auth / Admin', 'View or switch active placement policy (best-fit <-> first-fit)'],
  ['GET / POST', '/api/autoscale-groups', 'Auth', 'Manage auto-scaling groups and templates'],
  ['POST', '/api/autoscale-groups/:id/simulate-load', 'Auth', 'Simulate CPU load spike and evaluate elasticity rules'],
  ['GET', '/api/events', 'Auth', 'Immutable audit log of lifecycle, migrations, rejections & scaling'],
  ['POST', '/api/ai/recommend-vm', 'Auth', 'Plain-English workload -> recommended VM size & OS image'],
];

export default function ArchitecturePage({ config }) {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const data = await apiFetch('/health');
      setHealth(data);
    } catch (err) {
      setHealth({ error: err.message });
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="stack-md">
      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <BookOpen size={16} color="#2563eb" />
              Single Config File Parameters
            </h3>
            <span className="badge badge-blue mono">{config?.configFile || 'backend/src/config/systemParams.js'}</span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <tbody>
                <tr>
                  <td>Physical hosts</td>
                  <td className="mono"><strong>{config?.cluster?.physicalHosts ?? 4}</strong></td>
                </tr>
                <tr>
                  <td>Per-host physical capacity</td>
                  <td className="mono">
                    <strong>{config?.cluster?.physicalCoresPerHost ?? 16} cores / {config?.cluster?.ramGbPerHost ?? 32} GB RAM</strong>
                  </td>
                </tr>
                <tr>
                  <td>CPU overcommit ratio</td>
                  <td className="mono">
                    <strong>{config?.cluster?.cpuOvercommitRatio ?? 1.5}x → {config?.cluster?.vcpuPerHost ?? 24} vCPU/host</strong>
                  </td>
                </tr>
                <tr>
                  <td>RAM overcommit</td>
                  <td className="mono"><strong>1.0x (never overcommitted)</strong></td>
                </tr>
                <tr>
                  <td>Default placement policy</td>
                  <td className="mono"><strong>{config?.placement?.defaultPolicy ?? 'best-fit'}</strong></td>
                </tr>
                <tr>
                  <td>Billing rates</td>
                  <td className="mono">
                    <strong>₹{config?.billing?.ratePerVcpuHour ?? 3}/vCPU-hr · ₹{config?.billing?.ratePerRamGbHour ?? 0.5}/GB-hr RAM</strong>
                  </td>
                </tr>
                <tr>
                  <td>OS image catalogue</td>
                  <td className="mono"><strong>{config?.osImages?.length ?? 5} Linux images</strong></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <HeartPulse size={16} color="#059669" />
              Live /health Check
            </h3>
            <button type="button" className="btn btn-success btn-sm" onClick={checkHealth} disabled={checking}>
              {checking ? 'Pinging…' : 'Test GET /health'}
            </button>
          </div>
          <div className="card-body">
            <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)' }}>
              Evaluators ping <code className="mono">GET /health</code> to verify your live deployment matches your repository commit and roll number.
            </p>
            {health ? (
              <pre
                className="mono"
                style={{
                  background: '#0f172a',
                  color: '#86efac',
                  padding: 14,
                  borderRadius: 10,
                  fontSize: 12.5,
                  overflowX: 'auto',
                  margin: 0,
                }}
              >
                {JSON.stringify(health, null, 2)}
              </pre>
            ) : (
              <div className="alert alert-info">
                <CheckCircle2 size={16} />
                <span>Click &ldquo;Test GET /health&rdquo; to inspect the live backend response JSON.</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">REST API Endpoints</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Method</th>
                <th>Path</th>
                <th>Access</th>
                <th>Purpose</th>
              </tr>
            </thead>
            <tbody>
              {ENDPOINTS.map(([method, path, access, desc]) => (
                <tr key={`${method}-${path}`}>
                  <td><span className="badge badge-blue mono">{method}</span></td>
                  <td className="mono" style={{ fontSize: 12.5 }}><strong>{path}</strong></td>
                  <td><span className="badge badge-neutral">{access}</span></td>
                  <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
