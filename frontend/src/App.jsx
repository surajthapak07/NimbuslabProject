import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from './api/client.js';
import { useAuth } from './context/AuthContext.jsx';

import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import CreateVmModal from './components/CreateVmModal.jsx';
import MigrateVmModal from './components/MigrateVmModal.jsx';
import ToastContainer from './components/Toast.jsx';

import LoginPage from './pages/LoginPage.jsx';
import OverviewPage from './pages/OverviewPage.jsx';
import HostsPage from './pages/HostsPage.jsx';
import VmsPage from './pages/VmsPage.jsx';
import BillingPage from './pages/BillingPage.jsx';
import AutoscalePage from './pages/AutoscalePage.jsx';
import EventsPage from './pages/EventsPage.jsx';
import ArchitecturePage from './pages/ArchitecturePage.jsx';

export default function App() {
  const { user, loading: authLoading, isAdmin } = useAuth();

  const [activePage, setActivePage] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [config, setConfig] = useState(null);
  const [hosts, setHosts] = useState([]);
  const [totals, setTotals] = useState(null);
  const [policy, setPolicy] = useState('best-fit');
  const [vms, setVms] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [events, setEvents] = useState([]);
  const [heatmap, setHeatmap] = useState(null);
  const [asgGroups, setAsgGroups] = useState([]);

  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [busyHostId, setBusyHostId] = useState(null);
  const [busyVmId, setBusyVmId] = useState(null);
  const [lastConsolidation, setLastConsolidation] = useState(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [migrateVm, setMigrateVm] = useState(null);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((type, message) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = (id) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const fetchAll = useCallback(async () => {
    if (!user) return;
    setRefreshing(true);
    try {
      const [cfgRes, hostsRes, vmsRes, tenantsRes, eventsRes, heatRes, asgRes] = await Promise.all([
        apiFetch('/api/meta/config'),
        apiFetch('/api/hosts'),
        apiFetch('/api/vms'),
        apiFetch('/api/tenants'),
        apiFetch('/api/events?limit=100'),
        apiFetch('/api/hosts/heatmap?limit=16'),
        apiFetch('/api/autoscale-groups'),
      ]);
      setConfig(cfgRes);
      setHosts(hostsRes.hosts || []);
      setTotals(hostsRes.totals || null);
      setPolicy(hostsRes.policy || 'best-fit');
      setVms(vmsRes.vms || []);
      setTenants(tenantsRes.tenants || []);
      setEvents(eventsRes.events || []);
      setHeatmap(heatRes);
      setAsgGroups(asgRes.groups || []);
    } catch (err) {
      notify('error', err.message);
    } finally {
      setRefreshing(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (user) fetchAll();
  }, [user, fetchAll]);

  const handleChangePolicy = async (nextPolicy) => {
    if (nextPolicy === policy) return;
    setBusyAction('policy');
    try {
      const res = await apiFetch('/api/policy', {
        method: 'PATCH',
        body: JSON.stringify({ policy: nextPolicy }),
      });
      setPolicy(res.policy);
      notify('success', `Placement policy switched to ${res.policy === 'first-fit' ? 'First-Fit' : 'Best-Fit'}.`);
      await fetchAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleTogglePower = async (hostId, powerState) => {
    setBusyHostId(hostId);
    try {
      await apiFetch(`/api/hosts/${hostId}/power`, {
        method: 'PATCH',
        body: JSON.stringify({ powerState }),
      });
      notify('success', `Host set to ${powerState === 'online' ? 'Online' : 'Powered Off'}.`);
      await fetchAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyHostId(null);
    }
  };

  const handleConsolidate = async () => {
    setBusyAction('consolidate');
    try {
      const res = await apiFetch('/api/hosts/consolidate', { method: 'POST' });
      setLastConsolidation(res);
      notify(
        'success',
        `Consolidated ${res.summary.migrationsCount} VM(s); saved ${res.summary.energySaved.wattsSaved} W.`
      );
      await fetchAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCaptureSnapshot = async () => {
    setBusyAction('snapshot');
    try {
      const data = await apiFetch('/api/hosts/snapshot', { method: 'POST' });
      setHeatmap(data);
      notify('success', 'Captured fresh utilisation snapshot.');
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyAction(null);
    }
  };

  const handleVmAction = async (vmId, body) => {
    setBusyVmId(vmId);
    try {
      const res = await apiFetch(`/api/vms/${vmId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
      if (body.action === 'start' && res.autoMigrated) {
        notify('info', `Original host was full — auto-migrated & started on ${res.toHostName}.`);
      } else if (body.action !== 'load') {
        notify('success', `VM "${res.vm?.name || vmId}" updated (${body.action}).`);
      }
      await fetchAll();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusyVmId(null);
    }
  };

  if (authLoading) {
    return (
      <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', color: '#475569' }}>
        Loading NimbusLab Console…
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const images = config?.osImages || [];

  return (
    <div className="app-shell">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <div className="main-area">
        <TopBar
          activePage={activePage}
          policy={policy}
          refreshing={refreshing}
          onRefresh={fetchAll}
          onOpenCreateVm={() => setCreateOpen(true)}
          onOpenMenu={() => setSidebarOpen(true)}
        />

        <main className="page-content">
          {activePage === 'overview' && (
            <OverviewPage
              hosts={hosts}
              totals={totals}
              vms={vms}
              policy={policy}
              heatmap={heatmap}
              isAdmin={isAdmin}
              onChangePolicy={handleChangePolicy}
              onTogglePower={handleTogglePower}
              onConsolidate={handleConsolidate}
              onCaptureSnapshot={handleCaptureSnapshot}
              lastConsolidation={lastConsolidation}
              busyAction={busyAction}
              busyHostId={busyHostId}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'hosts' && (
            <HostsPage
              hosts={hosts}
              heatmap={heatmap}
              isAdmin={isAdmin}
              onTogglePower={handleTogglePower}
              onConsolidate={handleConsolidate}
              onCaptureSnapshot={handleCaptureSnapshot}
              lastConsolidation={lastConsolidation}
              busyAction={busyAction}
              busyHostId={busyHostId}
            />
          )}

          {activePage === 'vms' && (
            <VmsPage
              vms={vms}
              isAdmin={isAdmin}
              onOpenCreate={() => setCreateOpen(true)}
              onVmAction={handleVmAction}
              onOpenMigrate={(vm) => setMigrateVm(vm)}
              busyVmId={busyVmId}
            />
          )}

          {activePage === 'billing' && <BillingPage tenants={tenants} />}

          {activePage === 'autoscale' && (
            <AutoscalePage
              groups={asgGroups}
              tenants={tenants}
              images={images}
              onRefresh={fetchAll}
              notify={notify}
            />
          )}

          {activePage === 'events' && <EventsPage events={events} isAdmin={isAdmin} />}

          {activePage === 'architecture' && <ArchitecturePage config={config} />}
        </main>
      </div>

      <CreateVmModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        images={images}
        tenants={tenants}
        hosts={hosts}
        config={config}
        policy={policy}
        onCreated={(res) => {
          notify(
            'success',
            `VM "${res.vm.name}" placed on ${res.placedOnHost} (${res.policyUsed})${res.wokeHost ? ' — woke powered-off host' : ''}.`
          );
          fetchAll();
        }}
      />

      {migrateVm && (
        <MigrateVmModal
          vm={migrateVm}
          hosts={hosts}
          onClose={() => setMigrateVm(null)}
          onMigrated={(res) => {
            notify('success', `Migrated "${res.vm.name}" from ${res.fromHostName} → ${res.toHostName}.`);
            fetchAll();
          }}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
