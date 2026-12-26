import {
  LayoutDashboard,
  Server,
  MonitorSmartphone,
  ReceiptIndianRupee,
  TrendingUp,
  ScrollText,
  BookOpen,
  LogOut,
  Cloud,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, group: 'Console' },
  { id: 'hosts', label: 'Physical Hosts', icon: Server, group: 'Console' },
  { id: 'vms', label: 'Virtual Machines', icon: MonitorSmartphone, group: 'Console' },
  { id: 'billing', label: 'Metering & Billing', icon: ReceiptIndianRupee, group: 'Operations' },
  { id: 'autoscale', label: 'Auto-Scaling', icon: TrendingUp, group: 'Operations' },
  { id: 'events', label: 'Event Log', icon: ScrollText, group: 'Operations' },
  { id: 'architecture', label: 'Params & API', icon: BookOpen, group: 'Reference' },
];

export default function Sidebar({ activePage, onNavigate, open, onClose }) {
  const { user, logout, isAdmin } = useAuth();

  const groups = ['Console', 'Operations', 'Reference'];

  return (
    <>
      <div className={`sidebar-overlay ${open ? 'open' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Primary Navigation">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <Cloud size={20} strokeWidth={2.2} />
          </div>
          <div>
            <div className="brand-title">NimbusLab</div>
            <div className="brand-sub">ABES Mini IaaS Console</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {groups.map((group) => (
            <div key={group}>
              <div className="nav-section-label">{group}</div>
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${active ? 'active' : ''}`}
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                  >
                    <Icon size={17} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-card">
            <div className="user-meta">
              <div className="user-name" title={user?.email}>
                {user?.fullName || user?.email}
              </div>
              <div className="user-role-line">
                <span className={`role-dot ${isAdmin ? 'admin' : ''}`} />
                <span>{isAdmin ? 'Admin (all tenants)' : user?.tenantName || 'Tenant'}</span>
              </div>
            </div>
            <button
              type="button"
              className="icon-btn-dark"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
