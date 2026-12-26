import { Cpu, MemoryStick, Server, MonitorSmartphone, SlidersHorizontal } from 'lucide-react';
import HostCard from '../components/HostCard.jsx';
import ConsolidationCard from '../components/ConsolidationCard.jsx';
import HeatmapChart from '../components/HeatmapChart.jsx';

export default function OverviewPage({
  hosts,
  totals,
  vms,
  policy,
  heatmap,
  isAdmin,
  onChangePolicy,
  onTogglePower,
  onConsolidate,
  onCaptureSnapshot,
  lastConsolidation,
  busyAction,
  busyHostId,
  onNavigate,
}) {
  const runningVms = vms.filter((v) => v.status === 'running').length;
  const stoppedVms = vms.filter((v) => v.status === 'stopped').length;

  return (
    <div className="stack-md">
      {/* KPI Row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Physical Hosts</span>
            <Server size={16} color="#2563eb" />
          </div>
          <div className="kpi-value mono">
            {totals?.onlineHosts ?? 0} / {totals?.totalHosts ?? 4}
          </div>
          <div className="kpi-hint">
            {totals?.poweredOffHosts > 0
              ? `${totals.poweredOffHosts} powered off (energy saved)`
              : 'All hosts online'}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Virtual CPU Pool (1.5x)</span>
            <Cpu size={16} color="#4f46e5" />
          </div>
          <div className="kpi-value mono">
            {totals?.usedVcpu ?? 0} / {totals?.virtualVcpu ?? 96}
          </div>
          <div className="kpi-hint mono">
            {totals?.physicalCores ?? 64} physical cores · {totals?.freeVcpu ?? 0} free vCPU
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>RAM Pool (Strict)</span>
            <MemoryStick size={16} color="#059669" />
          </div>
          <div className="kpi-value mono">
            {totals?.usedRamGb ?? 0} / {totals?.ramGb ?? 128} GB
          </div>
          <div className="kpi-hint mono">
            No overcommit · {totals?.freeRamGb ?? 0} GB free online
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>{isAdmin ? 'Cluster VMs' : 'Your Tenant VMs'}</span>
            <MonitorSmartphone size={16} color="#d97706" />
          </div>
          <div className="kpi-value mono">{runningVms}</div>
          <div className="kpi-hint">
            running · {stoppedVms} stopped ·{' '}
            <button
              type="button"
              onClick={() => onNavigate('vms')}
              style={{
                border: 'none',
                background: 'none',
                color: 'var(--primary)',
                fontWeight: 600,
                padding: 0,
                cursor: 'pointer',
              }}
            >
              manage →
            </button>
          </div>
        </div>
      </div>

      {/* Placement Policy + Consolidation Row */}
      <div className="two-col-grid">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <SlidersHorizontal size={16} color="#2563eb" />
              VM Placement Policy
            </h3>
            <div className="policy-switch" role="group" aria-label="Placement policy">
              <button
                type="button"
                className={policy === 'best-fit' ? 'active' : ''}
                disabled={!isAdmin || busyAction === 'policy'}
                onClick={() => onChangePolicy('best-fit')}
              >
                Best-Fit
              </button>
              <button
                type="button"
                className={policy === 'first-fit' ? 'active' : ''}
                disabled={!isAdmin || busyAction === 'policy'}
                onClick={() => onChangePolicy('first-fit')}
              >
                First-Fit
              </button>
            </div>
          </div>
          <div className="card-body">
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <strong>Best-Fit</strong> (default) places each new VM on the online host leaving the
              smallest free gap, keeping larger contiguous blocks available.{' '}
              <strong>First-Fit</strong> chooses the lowest-indexed online host that fits immediately.
              {!isAdmin && ' (Only administrators can switch the cluster policy.)'}
            </p>
          </div>
        </div>

        <ConsolidationCard
          isAdmin={isAdmin}
          onConsolidate={onConsolidate}
          busy={busyAction === 'consolidate'}
          lastResult={lastConsolidation}
        />
      </div>

      {/* 4 Physical Hosts Grid */}
      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
            Physical Host Pool ({hosts.length} servers)
          </h2>
          <span className="form-hint">
            Stopped VMs release CPU &amp; RAM but stay pinned to their host
          </span>
        </div>
        <div className="hosts-grid">
          {hosts.map((host) => (
            <HostCard
              key={host.id}
              host={host}
              isAdmin={isAdmin}
              onTogglePower={onTogglePower}
              busyHostId={busyHostId}
            />
          ))}
        </div>
      </section>

      {/* Heatmap */}
      <HeatmapChart
        heatmap={heatmap}
        isAdmin={isAdmin}
        onCaptureSnapshot={onCaptureSnapshot}
        capturing={busyAction === 'snapshot'}
      />
    </div>
  );
}
