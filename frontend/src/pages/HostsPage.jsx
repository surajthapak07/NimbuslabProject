import HostCard from '../components/HostCard.jsx';
import ConsolidationCard from '../components/ConsolidationCard.jsx';
import HeatmapChart from '../components/HeatmapChart.jsx';

export default function HostsPage({
  hosts,
  heatmap,
  isAdmin,
  onTogglePower,
  onConsolidate,
  onCaptureSnapshot,
  lastConsolidation,
  busyAction,
  busyHostId,
}) {
  return (
    <div className="stack-md">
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

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">Host Capacity Matrix</h3>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Host</th>
                <th>Power State</th>
                <th>Physical Capacity</th>
                <th>Overcommit</th>
                <th>Virtual vCPU (Used / Free)</th>
                <th>RAM GB (Used / Free)</th>
                <th>VMs (Run / Stop)</th>
              </tr>
            </thead>
            <tbody className="mono">
              {hosts.map((h) => (
                <tr key={h.id}>
                  <td><strong>{h.name}</strong></td>
                  <td>
                    <span className={`badge ${h.powerState === 'online' ? 'badge-online' : 'badge-powered_off'}`}>
                      {h.powerState === 'online' ? 'Online' : 'Powered Off'}
                    </span>
                  </td>
                  <td>{h.physicalCores} cores / {h.ramGb} GB</td>
                  <td>{h.cpuOvercommitRatio}x</td>
                  <td>{h.virtualVcpu} ({h.usedVcpu} / {h.freeVcpu})</td>
                  <td>{h.ramGb} GB ({h.usedRamGb} / {h.freeRamGb})</td>
                  <td>{h.runningVmCount} / {h.stoppedVmCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConsolidationCard
        isAdmin={isAdmin}
        onConsolidate={onConsolidate}
        busy={busyAction === 'consolidate'}
        lastResult={lastConsolidation}
      />

      <HeatmapChart
        heatmap={heatmap}
        isAdmin={isAdmin}
        onCaptureSnapshot={onCaptureSnapshot}
        capturing={busyAction === 'snapshot'}
      />
    </div>
  );
}
