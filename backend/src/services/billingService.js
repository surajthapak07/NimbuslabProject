import { SYSTEM_PARAMS } from '../config/systemParams.js';

/**
 * Pure event-log metering & billing calculator.
 *
 * RULE (Page 1 spec):
 *   Every bill MUST be computed strictly from the start and stop timestamps
 *   of each Running period in the event log — NEVER from (now - created_at).
 */

const START_EVENTS = new Set(['VM_CREATED', 'VM_STARTED', 'AUTOSCALE_OUT']);
const STOP_EVENTS = new Set(['VM_STOPPED', 'VM_TERMINATED', 'AUTOSCALE_IN']);

export function computeTenantBill({
  tenantId,
  tenantName = null,
  vms = [],
  events = [],
  asOf = new Date(),
  rates = SYSTEM_PARAMS.billing,
}) {
  const asOfMs = asOf instanceof Date ? asOf.getTime() : new Date(asOf).getTime();

  // Map VM metadata for fast lookup
  const vmMap = new Map();
  for (const vm of vms) {
    vmMap.set(vm.id, vm);
  }

  // Group lifecycle events per VM, sorted chronologically
  const eventsByVm = new Map();
  const sortedEvents = [...events].sort((a, b) => {
    const tDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (tDiff !== 0) return tDiff;
    return Number(a.id || 0) - Number(b.id || 0);
  });

  for (const ev of sortedEvents) {
    if (!ev.vm_id) continue;
    if (!START_EVENTS.has(ev.event_type) && !STOP_EVENTS.has(ev.event_type)) continue;
    if (!eventsByVm.has(ev.vm_id)) eventsByVm.set(ev.vm_id, []);
    eventsByVm.get(ev.vm_id).push(ev);
  }

  const lineItems = [];
  let totalRunningHours = 0;
  let totalVcpuHours = 0;
  let totalRamGbHours = 0;
  let totalVcpuCost = 0;
  let totalRamCost = 0;

  // Include every VM belonging to this tenant (even if currently stopped/terminated)
  const allVmIds = new Set([...vmMap.keys(), ...eventsByVm.keys()]);

  for (const vmId of allVmIds) {
    const vm = vmMap.get(vmId);
    const vmEvents = eventsByVm.get(vmId) || [];
    const fallbackMeta = vmEvents[0]?.metadata || {};

    const vcpu = Number(vm?.vcpu ?? fallbackMeta.vcpu ?? 0);
    const ramGb = Number(vm?.ram_gb ?? fallbackMeta.ramGb ?? 0);
    const vmName = vm?.name ?? fallbackMeta.vmName ?? vmId;
    const osImage = vm?.os_image ?? fallbackMeta.osImage ?? 'unknown';
    const currentStatus = vm?.status ?? 'terminated';

    const periods = [];
    let openStartMs = null;

    for (const ev of vmEvents) {
      const tsMs = new Date(ev.created_at).getTime();
      if (Number.isNaN(tsMs) || tsMs > asOfMs) continue;

      if (START_EVENTS.has(ev.event_type)) {
        // Ignore duplicate start if already running
        if (openStartMs === null) {
          openStartMs = tsMs;
        }
      } else if (STOP_EVENTS.has(ev.event_type)) {
        if (openStartMs !== null) {
          const durationMs = Math.max(0, tsMs - openStartMs);
          periods.push({
            startedAt: new Date(openStartMs).toISOString(),
            stoppedAt: new Date(tsMs).toISOString(),
            ongoing: false,
            durationHours: durationMs / 3600000,
          });
          openStartMs = null;
        }
      }
    }

    // Close an open Running interval at `asOf` (only if VM hasn't been stopped/terminated)
    if (openStartMs !== null) {
      const durationMs = Math.max(0, asOfMs - openStartMs);
      periods.push({
        startedAt: new Date(openStartMs).toISOString(),
        stoppedAt: new Date(asOfMs).toISOString(),
        ongoing: true,
        durationHours: durationMs / 3600000,
      });
    }

    const vmHours = periods.reduce((acc, p) => acc + p.durationHours, 0);
    const vcpuHours = vmHours * vcpu;
    const ramGbHours = vmHours * ramGb;
    const vcpuCost = vcpuHours * rates.ratePerVcpuHour;
    const ramCost = ramGbHours * rates.ratePerRamGbHour;
    const totalCost = vcpuCost + ramCost;

    totalRunningHours += vmHours;
    totalVcpuHours += vcpuHours;
    totalRamGbHours += ramGbHours;
    totalVcpuCost += vcpuCost;
    totalRamCost += ramCost;

    lineItems.push({
      vmId,
      vmName,
      osImage,
      status: currentStatus,
      vcpu,
      ramGb,
      runningPeriods: periods.map((p) => ({
        startedAt: p.startedAt,
        stoppedAt: p.stoppedAt,
        ongoing: p.ongoing,
        durationHours: round4(p.durationHours),
        cost: round2(
          p.durationHours * (vcpu * rates.ratePerVcpuHour + ramGb * rates.ratePerRamGbHour)
        ),
      })),
      periodCount: periods.length,
      runningHours: round4(vmHours),
      vcpuHours: round4(vcpuHours),
      ramGbHours: round4(ramGbHours),
      vcpuCost: round2(vcpuCost),
      ramCost: round2(ramCost),
      totalCost: round2(totalCost),
    });
  }

  lineItems.sort((a, b) => b.totalCost - a.totalCost || a.vmName.localeCompare(b.vmName));

  return {
    tenantId,
    tenantName,
    asOf: new Date(asOfMs).toISOString(),
    billingMethod: 'event-log-intervals',
    currency: rates.currency,
    currencySymbol: rates.currencySymbol,
    rates: {
      perVcpuHour: rates.ratePerVcpuHour,
      perRamGbHour: rates.ratePerRamGbHour,
    },
    totals: {
      vmCount: lineItems.length,
      runningHours: round4(totalRunningHours),
      vcpuHours: round4(totalVcpuHours),
      ramGbHours: round4(totalRamGbHours),
      vcpuCost: round2(totalVcpuCost),
      ramCost: round2(totalRamCost),
      totalCost: round2(totalVcpuCost + totalRamCost),
    },
    lineItems,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function round4(n) {
  return Math.round(n * 10000) / 10000;
}
