-- NimbusLab PostgreSQL Schema (Idempotent)
-- All cluster state lives in Postgres — zero in-memory or local-disk state.

CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  department TEXT NOT NULL DEFAULT 'CSE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'tenant')),
  tenant_id TEXT REFERENCES tenants(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hosts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  zone TEXT NOT NULL,
  physical_cores INTEGER NOT NULL CHECK (physical_cores > 0),
  ram_gb INTEGER NOT NULL CHECK (ram_gb > 0),
  cpu_overcommit_ratio NUMERIC(4,2) NOT NULL CHECK (cpu_overcommit_ratio >= 1.0),
  power_state TEXT NOT NULL DEFAULT 'online' CHECK (power_state IN ('online', 'powered_off')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS cluster_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS autoscale_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  template_vcpu INTEGER NOT NULL CHECK (template_vcpu >= 1),
  template_ram_gb INTEGER NOT NULL CHECK (template_ram_gb >= 1),
  template_os_image TEXT NOT NULL,
  min_vms INTEGER NOT NULL DEFAULT 1 CHECK (min_vms >= 1),
  max_vms INTEGER NOT NULL DEFAULT 4 CHECK (max_vms >= 1),
  scale_out_cpu_pct INTEGER NOT NULL DEFAULT 75 CHECK (scale_out_cpu_pct BETWEEN 10 AND 100),
  scale_in_cpu_pct INTEGER NOT NULL DEFAULT 25 CHECK (scale_in_cpu_pct BETWEEN 0 AND 90),
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS vms (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE RESTRICT,
  vcpu INTEGER NOT NULL CHECK (vcpu >= 1),
  ram_gb INTEGER NOT NULL CHECK (ram_gb >= 1),
  os_image TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('running', 'stopped', 'terminated')),
  cpu_load_pct INTEGER NOT NULL DEFAULT 35 CHECK (cpu_load_pct BETWEEN 0 AND 100),
  autoscale_group_id TEXT REFERENCES autoscale_groups(id) ON DELETE SET NULL,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  terminated_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS vm_events (
  id BIGSERIAL PRIMARY KEY,
  vm_id TEXT REFERENCES vms(id) ON DELETE SET NULL,
  tenant_id TEXT REFERENCES tenants(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  from_host_id TEXT REFERENCES hosts(id) ON DELETE SET NULL,
  to_host_id TEXT REFERENCES hosts(id) ON DELETE SET NULL,
  actor_id TEXT,
  actor_role TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS host_metrics (
  id BIGSERIAL PRIMARY KEY,
  host_id TEXT NOT NULL REFERENCES hosts(id) ON DELETE CASCADE,
  cpu_util_pct NUMERIC(5,2) NOT NULL CHECK (cpu_util_pct BETWEEN 0 AND 100),
  ram_util_pct NUMERIC(5,2) NOT NULL CHECK (ram_util_pct BETWEEN 0 AND 100),
  used_vcpu INTEGER NOT NULL DEFAULT 0,
  total_vcpu INTEGER NOT NULL DEFAULT 0,
  used_ram_gb INTEGER NOT NULL DEFAULT 0,
  total_ram_gb INTEGER NOT NULL DEFAULT 0,
  power_state TEXT NOT NULL DEFAULT 'online',
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes for fast billing queries, tenant isolation, and heatmap scans
CREATE INDEX IF NOT EXISTS idx_vms_tenant_status ON vms(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_vms_host_status ON vms(host_id, status);
CREATE INDEX IF NOT EXISTS idx_vms_asg ON vms(autoscale_group_id) WHERE autoscale_group_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_vm_events_tenant_time ON vm_events(tenant_id, created_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_vm_events_vm_time ON vm_events(vm_id, created_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_vm_events_created ON vm_events(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_host_metrics_host_time ON host_metrics(host_id, recorded_at DESC);
