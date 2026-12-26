import { Menu, Plus, RefreshCw } from 'lucide-react';

const PAGE_TITLES = {
  overview: ['Cluster Overview', 'Resource pooling, hypervisor capacity & active placement'],
  hosts: ['Physical Hosts', 'Overcommit ratios, power state, consolidation & heatmap'],
  vms: ['Virtual Machines', 'Lifecycle management, live migration & CPU load simulation'],
  billing: ['Metering & Billing', 'Calculated strictly from Running intervals in the event log'],
  autoscale: ['Auto-Scaling Groups', 'Elasticity rules driven by average CPU utilisation'],
  events: ['Audit & Event Log', 'Immutable log of VM lifecycle, migrations & rejections'],
  architecture: ['System Params & API', 'Single config file transparency and REST endpoint reference'],
};

export default function TopBar({ activePage, policy, refreshing, onRefresh, onOpenCreateVm, onOpenMenu }) {
  const [title, subtitle] = PAGE_TITLES[activePage] || ['NimbusLab', 'Mini IaaS Console'];

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button type="button" className="mobile-menu-btn" onClick={onOpenMenu} aria-label="Open menu">
          <Menu size={18} />
        </button>
        <div>
          <h1 className="topbar-title">{title}</h1>
          <div className="topbar-sub">{subtitle}</div>
        </div>
      </div>

      <div className="topbar-right">
        <span className="badge badge-blue mono" title="Active VM placement policy">
          Policy: {policy === 'first-fit' ? 'First-Fit' : 'Best-Fit'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={onRefresh}
          disabled={refreshing}
          title="Refresh cluster state"
        >
          <RefreshCw size={14} className={refreshing ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCreateVm}>
          <Plus size={15} />
          <span>New VM</span>
        </button>
      </div>
    </header>
  );
}
