import { Power, Cpu, MemoryStick } from 'lucide-react';

export default function HostCard({ host, isAdmin, onTogglePower, busyHostId }) {
  const isOnline = host.powerState === 'online';
  const cpuHigh = host.cpuUtilPct >= 80;
  const ramHigh = host.ramUtilPct >= 80;

  return (
    <div className={`host-card ${isOnline ? '' : 'powered-off'}`}>
      <div className="host-card-top">
        <div>
          <div className="host-name">{host.name}</div>
          <div className="host-zone">{host.zone}</div>
        </div>
        <span className={`badge ${isOnline ? 'badge-online' : 'badge-powered_off'}`}>
          {isOnline ? 'Online' : 'Powered Off'}
        </span>
      </div>

      <div className="host-specs-row mono">
        <span>Physical: {host.physicalCores} cores / {host.ramGb} GB</span>
        <span>Overcommit: {host.cpuOvercommitRatio}x → {host.virtualVcpu} vCPU</span>
      </div>

      <div className="meter">
        <div className="meter-header">
          <span className="meter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <Cpu size={13} /> vCPU
          </span>
          <span className="mono" style={{ fontSize: 11.5 }}>
            <strong>{host.usedVcpu}</strong> / {host.virtualVcpu} used ({host.freeVcpu} free)
          </span>
        </div>
        <div className="meter-track">
          <div
            className={`meter-fill ${cpuHigh ? 'high' : 'cpu'}`}
            style={{ width: `${isOnline ? Math.min(100, host.cpuUtilPct) : 0}%` }}
          />
        </div>
      </div>

      <div className="meter">
        <div className="meter-header">
          <span className="meter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <MemoryStick size={13} /> RAM (no overcommit)
          </span>
          <span className="mono" style={{ fontSize: 11.5 }}>
            <strong>{host.usedRamGb}</strong> / {host.ramGb} GB ({host.freeRamGb} GB free)
          </span>
        </div>
        <div className="meter-track">
          <div
            className={`meter-fill ${ramHigh ? 'high' : 'ram'}`}
            style={{ width: `${isOnline ? Math.min(100, host.ramUtilPct) : 0}%` }}
          />
        </div>
      </div>

      <div className="host-footer">
        <span className="tabular">
          {host.runningVmCount} running · {host.stoppedVmCount} stopped VM(s)
        </span>
        {isAdmin && (
          <button
            type="button"
            className={`btn btn-sm ${isOnline ? 'btn-secondary' : 'btn-success'}`}
            disabled={busyHostId === host.id || (isOnline && host.runningVmCount > 0)}
            onClick={() => onTogglePower(host.id, isOnline ? 'powered_off' : 'online')}
            title={isOnline && host.runningVmCount > 0 ? 'Migrate VMs off before powering down' : ''}
          >
            <Power size={13} />
            <span>{isOnline ? 'Power Off' : 'Power On'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
