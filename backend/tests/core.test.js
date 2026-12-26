import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { SYSTEM_PARAMS } from '../src/config/systemParams.js';
import { enrichHostCapacity, selectHost } from '../src/services/placementService.js';
import { computeTenantBill } from '../src/services/billingService.js';
import { planConsolidation } from '../src/services/consolidationService.js';
import { heuristicSizer, recommendVmFromText } from '../src/services/aiSizerService.js';

function makeHostRows() {
  return [1, 2, 3, 4].map((i) => ({
    id: `host-${i}`,
    name: `abes-node-0${i}`,
    zone: 'abes-ghaziabad-az1',
    physical_cores: SYSTEM_PARAMS.cluster.physicalCoresPerHost,
    ram_gb: SYSTEM_PARAMS.cluster.ramGbPerHost,
    cpu_overcommit_ratio: SYSTEM_PARAMS.cluster.cpuOvercommitRatio,
    power_state: 'online',
    sort_order: i,
  }));
}

describe('System Parameters (Page 1 spec)', () => {
  it('matches all required NimbusLab parameters in single config file', () => {
    assert.equal(SYSTEM_PARAMS.cluster.physicalHosts, 4);
    assert.equal(SYSTEM_PARAMS.cluster.physicalCoresPerHost, 16);
    assert.equal(SYSTEM_PARAMS.cluster.ramGbPerHost, 32);
    assert.equal(SYSTEM_PARAMS.cluster.cpuOvercommitRatio, 1.5);
    assert.equal(SYSTEM_PARAMS.cluster.vcpuPerHost, 24);
    assert.equal(SYSTEM_PARAMS.placement.defaultPolicy, 'best-fit');
    assert.equal(SYSTEM_PARAMS.billing.ratePerVcpuHour, 3.0);
    assert.equal(SYSTEM_PARAMS.billing.ratePerRamGbHour, 0.5);
    assert.ok(SYSTEM_PARAMS.osImages.length >= 4);
  });
});

describe('Placement Service (Best-Fit, First-Fit, Overcommit & Rejections)', () => {
  it('allows CPU overcommit to 24 vCPU but never overcommits 32 GB RAM', () => {
    const [h1] = makeHostRows();
    const vms = [
      { id: 'v1', host_id: 'host-1', vcpu: 18, ram_gb: 16, status: 'running' },
      { id: 'v2', host_id: 'host-1', vcpu: 6, ram_gb: 16, status: 'stopped' }, // stopped frees resources!
    ];
    const enriched = enrichHostCapacity(h1, vms);
    assert.equal(enriched.virtualVcpu, 24);
    assert.equal(enriched.usedVcpu, 18);
    assert.equal(enriched.freeVcpu, 6);
    assert.equal(enriched.usedRamGb, 16);
    assert.equal(enriched.freeRamGb, 16);
    assert.equal(enriched.stoppedVmCount, 1);
  });

  it('picks tighter host under Best-Fit and lowest-index host under First-Fit', () => {
    const raw = makeHostRows();
    const vms = [
      { id: 'v1', host_id: 'host-1', vcpu: 4, ram_gb: 8, status: 'running' }, // free: 20 vCPU, 24 GB
      { id: 'v2', host_id: 'host-2', vcpu: 16, ram_gb: 20, status: 'running' }, // free: 8 vCPU, 12 GB (tight!)
    ];
    const hosts = raw.map((h) => enrichHostCapacity(h, vms));

    const best = selectHost({ hosts, vcpu: 4, ramGb: 8, policy: 'best-fit' });
    assert.equal(best.host.id, 'host-2');

    const first = selectHost({ hosts, vcpu: 4, ramGb: 8, policy: 'first-fit' });
    assert.equal(first.host.id, 'host-1');
  });

  it('returns exact rejection reason when no host has enough free RAM', () => {
    const raw = makeHostRows();
    const vms = [1, 2, 3, 4].map((i) => ({
      id: `v${i}`,
      host_id: `host-${i}`,
      vcpu: 8,
      ram_gb: 24, // leaves only 8 GB free on every host
      status: 'running',
    }));
    const hosts = raw.map((h) => enrichHostCapacity(h, vms));
    const res = selectHost({ hosts, vcpu: 4, ramGb: 12, policy: 'best-fit' });
    assert.equal(res.host, null);
    assert.match(res.reason, /no host has 12 GB free RAM/i);
  });

  it('auto-wakes a powered-off host when online hosts are full', () => {
    const raw = makeHostRows();
    raw[3].power_state = 'powered_off';
    const vms = [1, 2, 3].map((i) => ({
      id: `v${i}`,
      host_id: `host-${i}`,
      vcpu: 16,
      ram_gb: 30,
      status: 'running',
    }));
    const hosts = raw.map((h) => enrichHostCapacity(h, vms));
    const res = selectHost({ hosts, vcpu: 4, ramGb: 8, policy: 'best-fit', allowWakePoweredOff: true });
    assert.equal(res.host.id, 'host-4');
    assert.equal(res.wokeHost, true);
  });
});

describe('Billing Service (Event-Log Intervals Only)', () => {
  it('bills only Running periods and ignores Stopped time', () => {
    const base = Date.parse('2026-12-18T10:00:00.000Z');
    const hr = 3600000;
    const vms = [
      { id: 'vm-a', name: 'lab-a', vcpu: 4, ram_gb: 8, os_image: 'ubuntu-24.04-lts', status: 'running' },
    ];
    // Created at t=0, stopped at t=2h, stayed stopped for 5h (!), started at t=7h, billed at t=8h -> 3 hours total!
    const events = [
      { id: 1, vm_id: 'vm-a', event_type: 'VM_CREATED', created_at: new Date(base).toISOString() },
      { id: 2, vm_id: 'vm-a', event_type: 'VM_STOPPED', created_at: new Date(base + 2 * hr).toISOString() },
      { id: 3, vm_id: 'vm-a', event_type: 'VM_STARTED', created_at: new Date(base + 7 * hr).toISOString() },
    ];
    const bill = computeTenantBill({
      tenantId: 'tenant-cse',
      vms,
      events,
      asOf: new Date(base + 8 * hr),
    });

    assert.equal(bill.totals.runningHours, 3); // NOT 8 hours since creation!
    assert.equal(bill.totals.vcpuHours, 12); // 3 * 4
    assert.equal(bill.totals.ramGbHours, 24); // 3 * 8
    assert.equal(bill.totals.vcpuCost, 36); // 12 * ₹3
    assert.equal(bill.totals.ramCost, 12); // 24 * ₹0.50
    assert.equal(bill.totals.totalCost, 48);
    assert.equal(bill.lineItems[0].periodCount, 2);
  });

  it('closes terminated VM interval properly', () => {
    const base = Date.parse('2026-12-18T10:00:00.000Z');
    const hr = 3600000;
    const vms = [
      { id: 'vm-b', name: 'temp-b', vcpu: 2, ram_gb: 4, os_image: 'alpine-3.20-micro', status: 'terminated' },
    ];
    const events = [
      { id: 1, vm_id: 'vm-b', event_type: 'VM_CREATED', created_at: new Date(base).toISOString() },
      { id: 2, vm_id: 'vm-b', event_type: 'VM_TERMINATED', created_at: new Date(base + 1 * hr).toISOString() },
    ];
    const bill = computeTenantBill({
      tenantId: 'tenant-cse',
      vms,
      events,
      asOf: new Date(base + 10 * hr),
    });
    assert.equal(bill.totals.runningHours, 1);
    assert.equal(bill.totals.totalCost, 8); // (2*3 + 4*0.5) * 1 = ₹8
  });
});

describe('Consolidation Engine (Bonus)', () => {
  it('packs scattered VMs onto fewer hosts and computes energy saved', () => {
    const hosts = makeHostRows();
    const vms = [
      { id: 'v1', name: 'a', tenant_id: 't1', host_id: 'host-1', vcpu: 4, ram_gb: 8, status: 'running' },
      { id: 'v2', name: 'b', tenant_id: 't1', host_id: 'host-2', vcpu: 4, ram_gb: 8, status: 'running' },
      { id: 'v3', name: 'c', tenant_id: 't1', host_id: 'host-3', vcpu: 4, ram_gb: 8, status: 'running' },
      { id: 'v4', name: 'd', tenant_id: 't1', host_id: 'host-4', vcpu: 4, ram_gb: 8, status: 'running' },
    ];
    const plan = planConsolidation(hosts, vms);
    assert.equal(plan.summary.nowOnline, 1);
    assert.equal(plan.summary.poweredOffCount, 3);
    assert.equal(plan.moves.length, 3);
    assert.ok(plan.summary.energySaved.wattsSaved > 0);
    assert.ok(plan.summary.energySaved.costSavedInrPerMonth > 0);
  });
});

describe('AI VM Sizer (Bonus)', () => {
  it('sizes a Python lab for 40 students accurately using heuristic fallback', async () => {
    const rec = heuristicSizer('a Linux machine for a Python lab of 40 students');
    assert.equal(rec.osImage, 'python-lab-3.12');
    assert.ok(rec.vcpu >= 8);
    assert.ok(rec.ramGb >= 16);

    const wrapped = await recommendVmFromText('small alpine sandbox');
    assert.equal(wrapped.osImage, 'alpine-3.20-micro');
    assert.ok(wrapped.estimatedHourlyCostInr > 0);
  });
});
