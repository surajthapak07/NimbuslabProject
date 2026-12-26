import { useState } from 'react';
import { Cloud, ArrowRight, AlertCircle, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [tenantName, setTenantName] = useState('');
  const [department, setDepartment] = useState('CSE');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({ email, password, fullName, tenantName, department });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const quickFill = (demoEmail, demoPass) => {
    setMode('login');
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="login-page">
      <section className="login-hero">
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 42 }}>
            <div className="brand-mark" style={{ width: 42, height: 42 }}>
              <Cloud size={22} />
            </div>
            <div>
              <div style={{ fontWeight: 700, fontSize: 19, letterSpacing: '-0.02em' }}>NimbusLab</div>
              <div style={{ fontSize: 12, color: '#93c5fd' }}>ABES Computer Centre · Mini IaaS</div>
            </div>
          </div>

          <h1>Virtualization, pooling &amp; metered billing in one console.</h1>
          <p>
            Provision lab VMs across a simulated 4-host hypervisor cluster with CPU overcommit,
            Best-Fit / First-Fit placement, live migration, tenant isolation, and exact event-log billing.
          </p>

          <div className="hero-specs">
            <div className="hero-spec-item">
              <div className="hero-spec-val">4 Hosts</div>
              <div className="hero-spec-lbl">16 cores · 32 GB RAM each</div>
            </div>
            <div className="hero-spec-item">
              <div className="hero-spec-val">1.5x CPU</div>
              <div className="hero-spec-lbl">24 vCPU/host · RAM strict</div>
            </div>
            <div className="hero-spec-item">
              <div className="hero-spec-val">Best-Fit</div>
              <div className="hero-spec-lbl">Switchable to First-Fit</div>
            </div>
            <div className="hero-spec-item">
              <div className="hero-spec-val">₹3 / ₹0.50</div>
              <div className="hero-spec-lbl">per vCPU-hr &amp; GB-hr RAM</div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: 12, color: '#94a3b8' }}>
          Cloud Hackathon 2026 · Fundamental Cloud Computing (25VA302) · Problem 1
        </div>
      </section>

      <section className="login-form-side">
        <div className="login-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 21, fontWeight: 700, letterSpacing: '-0.02em' }}>
                {mode === 'login' ? 'Sign in to NimbusLab' : 'Create Tenant Account'}
              </h2>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                {mode === 'login'
                  ? 'Access your isolated VMs or admin cluster console'
                  : 'On-demand self-service onboarding for a new lab group'}
              </div>
            </div>
          </div>

          <div className="policy-switch" style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', marginBottom: 18 }}>
            <button
              type="button"
              className={mode === 'login' ? 'active' : ''}
              onClick={() => {
                setMode('login');
                setError('');
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'active' : ''}
              onClick={() => {
                setMode('register');
                setError('');
              }}
            >
              New Tenant
            </button>
          </div>

          {error && (
            <div className="alert alert-error" style={{ marginBottom: 14 }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack-md" style={{ gap: 12 }}>
            {mode === 'register' && (
              <>
                <div className="form-field">
                  <label className="form-label" htmlFor="full-name">Full Name</label>
                  <input
                    id="full-name"
                    className="form-input"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rohan Sharma"
                    required
                  />
                </div>
                <div className="form-grid" style={{ gap: 10 }}>
                  <div className="form-field">
                    <label className="form-label" htmlFor="tenant-name">Tenant / Team Name</label>
                    <input
                      id="tenant-name"
                      className="form-input"
                      value={tenantName}
                      onChange={(e) => setTenantName(e.target.value)}
                      placeholder="e.g. Cloud-Lab-C"
                      required
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="dept">Department</label>
                    <select
                      id="dept"
                      className="form-select"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    >
                      <option value="CSE">CSE</option>
                      <option value="CSE AIML">CSE AIML</option>
                      <option value="CSE DS">CSE DS</option>
                      <option value="IT">IT</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            <div className="form-field">
              <label className="form-label" htmlFor="email">Email Address</label>
              <input
                id="email"
                type="email"
                className="form-input"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@nimbuslab.abes.ac.in"
                required
                autoComplete="email"
              />
            </div>

            <div className="form-field">
              <label className="form-label" htmlFor="password">Password</label>
              <input
                id="password"
                type="password"
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                required
                minLength={6}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '10px 14px', marginTop: 4 }} disabled={busy}>
              <span>{busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Tenant & Launch'}</span>
              <ArrowRight size={15} />
            </button>
          </form>

          <div className="demo-creds-box">
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>
              Quick-fill evaluator accounts
            </div>
            <button
              type="button"
              className="demo-cred-chip"
              onClick={() => quickFill('admin@nimbuslab.abes.ac.in', 'Admin@1234')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <ShieldCheck size={14} color="#2563eb" /> Admin (all hosts &amp; tenants)
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                admin@nimbuslab.abes.ac.in
              </span>
            </button>
            <button
              type="button"
              className="demo-cred-chip"
              onClick={() => quickFill('cse@nimbuslab.abes.ac.in', 'Tenant@1234')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <Users size={14} color="#059669" /> Tenant: CSE-2nd-Year-Lab
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                cse@nimbuslab.abes.ac.in
              </span>
            </button>
            <button
              type="button"
              className="demo-cred-chip"
              onClick={() => quickFill('aiml@nimbuslab.abes.ac.in', 'Tenant@1234')}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <Users size={14} color="#4f46e5" /> Tenant: AIML-Project-Hub
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                aiml@nimbuslab.abes.ac.in
              </span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
