/**
 * NimbusLab — Single Source of Truth for System Parameters
 * ========================================================
 * Problem 1 (Cloud Hackathon 2026, ABES Engineering College, 25VA302).
 * Every host capacity, overcommit ratio, default placement policy,
 * billing rate, OS image catalogue, and energy constant is defined here
 * so values are easy to inspect and update during evaluation / viva.
 */

export const SYSTEM_PARAMS = Object.freeze({
  problemNumber: 1,
  projectName: 'NimbusLab',

  // Physical cluster pool (Page 1 spec)
  cluster: Object.freeze({
    physicalHosts: 4,
    physicalCoresPerHost: 16,
    ramGbPerHost: 32,
    cpuOvercommitRatio: 1.5, // 16 * 1.5 = 24 vCPU per host
    // Derived virtual capacity per host — RAM is NEVER overcommitted
    get vcpuPerHost() {
      return Math.floor(this.physicalCoresPerHost * this.cpuOvercommitRatio);
    },
    ramOvercommitRatio: 1.0,
    hostNamePrefix: 'abes-node-',
    hostZone: 'abes-ghaziabad-az1',
  }),

  // Placement policy (Page 1 spec)
  placement: Object.freeze({
    defaultPolicy: 'best-fit', // Admin can switch to 'first-fit'
    allowedPolicies: Object.freeze(['best-fit', 'first-fit']),
    autoMigrateOnRestart: true, // If stopped VM's host is full on restart, try migrating automatically
    autoWakePoweredOffHost: true, // Wake a consolidated powered-off host when active hosts cannot fit
  }),

  // Measured service / billing rates (Page 1 spec)
  billing: Object.freeze({
    currency: 'INR',
    currencySymbol: '₹',
    ratePerVcpuHour: 3.0, // ₹3.00 per vCPU-hour
    ratePerRamGbHour: 0.5, // ₹0.50 per GB-hour of RAM
  }),

  // OS Image Catalogue (minimum 4 required by spec; 5 provided for ABES labs)
  osImages: Object.freeze([
    {
      id: 'ubuntu-24.04-lts',
      name: 'Ubuntu Server 24.04 LTS',
      family: 'Linux',
      version: '24.04',
      minVcpu: 1,
      minRamGb: 1,
      description: 'General-purpose lab VM with SSH, Docker-ready kernel, and LTS security updates.',
      defaultUseCase: 'Web apps, Node.js, DevOps labs',
    },
    {
      id: 'python-lab-3.12',
      name: 'ABES Python & ML Lab',
      family: 'Linux',
      version: '3.12 (Ubuntu 24.04)',
      minVcpu: 2,
      minRamGb: 4,
      description: 'Pre-configured with Python 3.12, JupyterLab, NumPy, Pandas, and scikit-learn.',
      defaultUseCase: 'Python, Data Science & AIML classes',
    },
    {
      id: 'debian-12-bookworm',
      name: 'Debian 12 Bookworm',
      family: 'Linux',
      version: '12.7',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Minimal, rock-solid Linux server image ideal for backend APIs and databases.',
      defaultUseCase: 'PostgreSQL, Nginx, lightweight services',
    },
    {
      id: 'rocky-9-enterprise',
      name: 'Rocky Linux 9.4',
      family: 'Linux',
      version: '9.4',
      minVcpu: 2,
      minRamGb: 2,
      description: 'RHEL-compatible enterprise OS for systems administration and networking labs.',
      defaultUseCase: 'Sysadmin, RHCSA practice, enterprise stacks',
    },
    {
      id: 'alpine-3.20-micro',
      name: 'Alpine Linux 3.20',
      family: 'Linux',
      version: '3.20',
      minVcpu: 1,
      minRamGb: 1,
      description: 'Ultra-lightweight container host image with minimal memory overhead.',
      defaultUseCase: 'Microservices, CI runners, quick sandboxes',
    },
  ]),

  // Bonus: Energy estimation constants for Host Consolidation
  energy: Object.freeze({
    idleHostWatts: 120, // Watts drawn by a powered-on idle physical server
    maxHostWatts: 340, // Watts drawn at 100% load
    standbyHostWatts: 5, // Watts drawn when powered off (BMC/management plane)
    electricityCostPerKwhInr: 8.0, // Approximate campus tariff in ₹/kWh
    co2KgPerKwh: 0.71, // India grid emission factor (~0.71 kg CO2 / kWh)
    hoursPerMonth: 730,
  }),

  // Bonus: Auto-Scaling defaults
  autoscale: Object.freeze({
    defaultScaleOutCpuPct: 75,
    defaultScaleInCpuPct: 25,
    maxVmsPerGroup: 8,
  }),

  // Bonus: Host heatmap retention
  metrics: Object.freeze({
    maxSnapshotsPerHost: 48,
    defaultSnapshotCount: 16,
  }),

  // Validation bounds
  vmLimits: Object.freeze({
    minVcpu: 1,
    minRamGb: 1,
    maxNameLength: 60,
  }),
});

export function getPublicSystemConfig() {
  return {
    problemNumber: SYSTEM_PARAMS.problemNumber,
    projectName: SYSTEM_PARAMS.projectName,
    cluster: {
      physicalHosts: SYSTEM_PARAMS.cluster.physicalHosts,
      physicalCoresPerHost: SYSTEM_PARAMS.cluster.physicalCoresPerHost,
      ramGbPerHost: SYSTEM_PARAMS.cluster.ramGbPerHost,
      cpuOvercommitRatio: SYSTEM_PARAMS.cluster.cpuOvercommitRatio,
      vcpuPerHost: SYSTEM_PARAMS.cluster.vcpuPerHost,
      ramOvercommitRatio: SYSTEM_PARAMS.cluster.ramOvercommitRatio,
      totalPhysicalCores:
        SYSTEM_PARAMS.cluster.physicalHosts * SYSTEM_PARAMS.cluster.physicalCoresPerHost,
      totalVirtualVcpu:
        SYSTEM_PARAMS.cluster.physicalHosts * SYSTEM_PARAMS.cluster.vcpuPerHost,
      totalRamGb: SYSTEM_PARAMS.cluster.physicalHosts * SYSTEM_PARAMS.cluster.ramGbPerHost,
    },
    placement: SYSTEM_PARAMS.placement,
    billing: SYSTEM_PARAMS.billing,
    energy: SYSTEM_PARAMS.energy,
    osImages: SYSTEM_PARAMS.osImages,
    autoscale: SYSTEM_PARAMS.autoscale,
    configFile: 'backend/src/config/systemParams.js',
  };
}
