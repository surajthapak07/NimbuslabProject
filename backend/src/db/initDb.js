import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { getPool, withTransaction } from './pool.js';
import { SYSTEM_PARAMS } from '../config/systemParams.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Applies idempotent DDL schema and seeds initial hosts, policy,
 * demo tenants/users, sample VMs (with realistic event-log history so billing
 * works immediately out of the box), an auto-scaling group, and heatmap snapshots.
 */
export async function initDatabase({ seedDemo = true } = {}) {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  await getPool().query(schemaSql);

  await withTransaction(async (client) => {
    // 1. Ensure cluster hosts match SYSTEM_PARAMS
    for (let i = 1; i <= SYSTEM_PARAMS.cluster.physicalHosts; i += 1) {
      const hostId = `host-${i}`;
      const hostName = `${SYSTEM_PARAMS.cluster.hostNamePrefix}${String(i).padStart(2, '0')}`;
      await client.query(
        `INSERT INTO hosts (id, name, zone, physical_cores, ram_gb, cpu_overcommit_ratio, power_state, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, 'online', $7)
         ON CONFLICT (id) DO UPDATE SET
           physical_cores = EXCLUDED.physical_cores,
           ram_gb = EXCLUDED.ram_gb,
           cpu_overcommit_ratio = EXCLUDED.cpu_overcommit_ratio,
           zone = EXCLUDED.zone,
           sort_order = EXCLUDED.sort_order`,
        [
          hostId,
          hostName,
          SYSTEM_PARAMS.cluster.hostZone,
          SYSTEM_PARAMS.cluster.physicalCoresPerHost,
          SYSTEM_PARAMS.cluster.ramGbPerHost,
          SYSTEM_PARAMS.cluster.cpuOvercommitRatio,
          i,
        ]
      );
    }

    // 2. Ensure default placement policy exists
    await client.query(
      `INSERT INTO cluster_settings (key, value, updated_by)
       VALUES ('placement_policy', $1, 'system')
       ON CONFLICT (key) DO NOTHING`,
      [SYSTEM_PARAMS.placement.defaultPolicy]
    );

    if (!seedDemo) return;

    // 3. Seed demo tenants
    const tenants = [
      { id: 'tenant-cse', name: 'CSE-2nd-Year-Lab', department: 'Computer Science & Engineering' },
      { id: 'tenant-aiml', name: 'AIML-Project-Hub', department: 'CSE (AI & ML)' },
      { id: 'tenant-ds', name: 'DS-Analytics-Club', department: 'CSE (Data Science)' },
    ];
    for (const t of tenants) {
      await client.query(
        `INSERT INTO tenants (id, name, department)
         VALUES ($1, $2, $3)
         ON CONFLICT (id) DO NOTHING`,
        [t.id, t.name, t.department]
      );
    }

    // 4. Seed default admin & demo tenant logins (passwords hashed with bcrypt)
    const adminEmail = (process.env.DEMO_ADMIN_EMAIL || 'admin@nimbuslab.abes.ac.in').toLowerCase();
    const adminPassword = process.env.DEMO_ADMIN_PASSWORD || 'Admin@1234';
    const adminHash = await bcrypt.hash(adminPassword, 10);
    const tenantHash = await bcrypt.hash('Tenant@1234', 10);

    const seedUsers = [
      {
        id: 'user-admin',
        email: adminEmail,
        passwordHash: adminHash,
        fullName: 'Cluster Administrator',
        role: 'admin',
        tenantId: null,
      },
      {
        id: 'user-cse',
        email: 'cse@nimbuslab.abes.ac.in',
        passwordHash: tenantHash,
        fullName: 'CSE Lab Coordinator',
        role: 'tenant',
        tenantId: 'tenant-cse',
      },
      {
        id: 'user-aiml',
        email: 'aiml@nimbuslab.abes.ac.in',
        passwordHash: tenantHash,
        fullName: 'AIML Project Lead',
        role: 'tenant',
        tenantId: 'tenant-aiml',
      },
      {
        id: 'user-ds',
        email: 'ds@nimbuslab.abes.ac.in',
        passwordHash: tenantHash,
        fullName: 'DS Analytics Lead',
        role: 'tenant',
        tenantId: 'tenant-ds',
      },
    ];

    for (const u of seedUsers) {
      await client.query(
        `INSERT INTO users (id, email, password_hash, full_name, role, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (email) DO NOTHING`,
        [u.id, u.email, u.passwordHash, u.fullName, u.role, u.tenantId]
      );
    }

    // 5. Seed sample VMs + realistic event-log billing history ONLY when DB has no VMs yet
    const vmCountRes = await client.query('SELECT COUNT(*)::int AS cnt FROM vms');
    if (vmCountRes.rows[0].cnt === 0) {
      const now = Date.now();
      const hr = 60 * 60 * 1000;

      // Seed one Auto-Scaling Group
      await client.query(
        `INSERT INTO autoscale_groups
           (id, name, tenant_id, template_vcpu, template_ram_gb, template_os_image, min_vms, max_vms, scale_out_cpu_pct, scale_in_cpu_pct, enabled)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
         ON CONFLICT (id) DO NOTHING`,
        ['asg-cse-web', 'cse-portal-web-pool', 'tenant-cse', 2, 4, 'ubuntu-24.04-lts', 1, 5, 75, 25]
      );

      const demoVms = [
        {
          id: 'vm-1001',
          name: 'cse-web-node-1',
          tenantId: 'tenant-cse',
          hostId: 'host-1',
          vcpu: 4,
          ramGb: 8,
          osImage: 'ubuntu-24.04-lts',
          status: 'running',
          cpuLoadPct: 58,
          asgId: 'asg-cse-web',
          events: [
            { type: 'VM_CREATED', offsetHr: -6, toHost: 'host-1', reason: 'Initial lab deployment (Best-Fit)' },
            { type: 'VM_STOPPED', offsetHr: -4, toHost: 'host-1', reason: 'Scheduled lab break' },
            { type: 'VM_STARTED', offsetHr: -2, toHost: 'host-1', reason: 'Afternoon lab session resumed' },
          ],
        },
        {
          id: 'vm-1002',
          name: 'cse-pg-sandbox',
          tenantId: 'tenant-cse',
          hostId: 'host-1',
          vcpu: 4,
          ramGb: 8,
          osImage: 'debian-12-bookworm',
          status: 'stopped',
          cpuLoadPct: 0,
          asgId: null,
          events: [
            { type: 'VM_CREATED', offsetHr: -10, toHost: 'host-1', reason: 'Database practical VM (Best-Fit)' },
            { type: 'VM_STOPPED', offsetHr: -7, toHost: 'host-1', reason: 'Stopped after practical — billing paused' },
          ],
        },
        {
          id: 'vm-1003',
          name: 'aiml-python-lab',
          tenantId: 'tenant-aiml',
          hostId: 'host-2',
          vcpu: 8,
          ramGb: 16,
          osImage: 'python-lab-3.12',
          status: 'running',
          cpuLoadPct: 64,
          asgId: null,
          events: [
            { type: 'VM_CREATED', offsetHr: -5, toHost: 'host-2', reason: 'Python & ML lab batch (Best-Fit)' },
          ],
        },
        {
          id: 'vm-1004',
          name: 'aiml-jupyter-dev',
          tenantId: 'tenant-aiml',
          hostId: 'host-1',
          vcpu: 4,
          ramGb: 8,
          osImage: 'python-lab-3.12',
          status: 'running',
          cpuLoadPct: 42,
          asgId: null,
          events: [
            { type: 'VM_CREATED', offsetHr: -3, toHost: 'host-1', reason: 'Model evaluation notebook server' },
          ],
        },
        {
          id: 'vm-1005',
          name: 'ds-analytics-api',
          tenantId: 'tenant-ds',
          hostId: 'host-3',
          vcpu: 6,
          ramGb: 12,
          osImage: 'rocky-9-enterprise',
          status: 'running',
          cpuLoadPct: 37,
          asgId: null,
          events: [
            { type: 'VM_CREATED', offsetHr: -4.5, toHost: 'host-3', reason: 'Campus dataset API' },
          ],
        },
      ];

      for (const vm of demoVms) {
        const createdAt = new Date(now + vm.events[0].offsetHr * hr);
        await client.query(
          `INSERT INTO vms
             (id, name, tenant_id, host_id, vcpu, ram_gb, os_image, status, cpu_load_pct, autoscale_group_id, created_by, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'seed', $11, NOW())`,
          [
            vm.id,
            vm.name,
            vm.tenantId,
            vm.hostId,
            vm.vcpu,
            vm.ramGb,
            vm.osImage,
            vm.status,
            vm.cpuLoadPct,
            vm.asgId,
            createdAt,
          ]
        );

        for (const ev of vm.events) {
          await client.query(
            `INSERT INTO vm_events
               (vm_id, tenant_id, event_type, from_host_id, to_host_id, actor_id, actor_role, reason, metadata, created_at)
             VALUES ($1, $2, $3, NULL, $4, 'seed', 'admin', $5, $6::jsonb, $7)`,
            [
              vm.id,
              vm.tenantId,
              ev.type,
              ev.toHost,
              ev.reason,
              JSON.stringify({ vcpu: vm.vcpu, ramGb: vm.ramGb, osImage: vm.osImage, vmName: vm.name }),
              new Date(now + ev.offsetHr * hr),
            ]
          );
        }
      }

      // 6. Seed 12 historical host utilisation snapshots so the heatmap looks informative on first load
      const profile = [
        [25, 31, 40, 48, 45, 52, 60, 56, 48, 42, 33, 33], // host-1
        [15, 22, 33, 38, 42, 50, 46, 39, 33, 33, 33, 33], // host-2
        [10, 12, 18, 22, 28, 30, 26, 25, 25, 25, 25, 25], // host-3
        [0, 0, 8, 12, 10, 4, 0, 0, 0, 0, 0, 0], // host-4
      ];
      for (let h = 1; h <= SYSTEM_PARAMS.cluster.physicalHosts; h += 1) {
        const hostId = `host-${h}`;
        const vcpuCap = SYSTEM_PARAMS.cluster.vcpuPerHost;
        const ramCap = SYSTEM_PARAMS.cluster.ramGbPerHost;
        const arr = profile[h - 1] || profile[3];
        for (let step = 0; step < arr.length; step += 1) {
          const ts = new Date(now - (arr.length - step) * 30 * 60 * 1000);
          const cpuPct = arr[step];
          const ramPct = Math.min(100, Math.round(cpuPct * 1.15 * 10) / 10);
          await client.query(
            `INSERT INTO host_metrics
               (host_id, cpu_util_pct, ram_util_pct, used_vcpu, total_vcpu, used_ram_gb, total_ram_gb, power_state, recorded_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, 'online', $8)`,
            [
              hostId,
              cpuPct,
              ramPct,
              Math.round((cpuPct / 100) * vcpuCap),
              vcpuCap,
              Math.round((ramPct / 100) * ramCap),
              ramCap,
              ts,
            ]
          );
        }
      }
    }
  }, { lockScheduler: true });
}
