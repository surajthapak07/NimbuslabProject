import { SYSTEM_PARAMS } from '../config/systemParams.js';

/**
 * Optional AI Bonus: Plain-English request -> recommended VM size & OS image.
 *
 * Uses Hugging Face Inference API (free tier, card-free) when `HF_TOKEN` is set.
 * Falls back transparently to a deterministic rule-based sizer if no token is
 * configured or if the external endpoint is unavailable.
 */
export async function recommendVmFromText(promptText) {
  const prompt = String(promptText || '').trim();
  if (!prompt) {
    throw new Error('Describe your workload in plain English.');
  }

  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) {
    try {
      const aiResult = await callHuggingFaceSizer(prompt, hfToken);
      if (aiResult) {
        return attachCostEstimate({ ...aiResult, provider: 'huggingface', model: process.env.HF_MODEL || 'Qwen/Qwen2.5-7B-Instruct' });
      }
    } catch (err) {
      console.warn('[ai-sizer] Hugging Face call failed, using heuristic fallback:', err.message);
    }
  }

  return attachCostEstimate({
    ...heuristicSizer(prompt),
    provider: 'heuristic-fallback',
    model: 'rule-based-v1 (set HF_TOKEN for live Hugging Face LLM)',
  });
}

async function callHuggingFaceSizer(prompt, token) {
  const model = process.env.HF_MODEL || 'Qwen/Qwen2.5-7B-Instruct';
  const imageIds = SYSTEM_PARAMS.osImages.map((i) => `${i.id} (${i.name})`).join(', ');
  const systemInstruction = `You are a cloud VM sizing assistant for NimbusLab (max 24 vCPU, max 32 GB RAM per host).
Available OS images: ${imageIds}.
Respond ONLY with valid JSON: {"vcpu": integer 1-24, "ramGb": integer 1-32, "osImage": "one of the image ids", "suggestedName": "short-kebab-name", "reasoning": "one concise sentence"}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch('https://router.huggingface.co/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
        max_tokens: 180,
        temperature: 0.2,
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]);
    const validImg = SYSTEM_PARAMS.osImages.find((i) => i.id === parsed.osImage)?.id || 'ubuntu-24.04-lts';
    const vcpu = clampInt(parsed.vcpu, 1, SYSTEM_PARAMS.cluster.vcpuPerHost, 2);
    const ramGb = clampInt(parsed.ramGb, 1, SYSTEM_PARAMS.cluster.ramGbPerHost, 4);

    return {
      vcpu,
      ramGb,
      osImage: validImg,
      suggestedName: sanitizeName(parsed.suggestedName || 'ai-lab-vm'),
      reasoning: String(parsed.reasoning || 'Sized using Hugging Face LLM inference.').slice(0, 220),
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function heuristicSizer(prompt) {
  const lower = prompt.toLowerCase();

  // Extract approximate student/user count if mentioned (e.g. "40 students")
  const countMatch = lower.match(/(\d+)\s*(students?|users?|concurrent|people|devs?|developers?)/);
  const users = countMatch ? Number(countMatch[1]) : 0;

  let osImage = 'ubuntu-24.04-lts';
  let suggestedName = 'abes-lab-vm';
  let vcpu = 2;
  let ramGb = 4;
  const reasons = [];

  if (/python|jupyter|ml|machine learning|ai\b|data science|pandas|pytorch|tensorflow/.test(lower)) {
    osImage = 'python-lab-3.12';
    suggestedName = 'python-lab-vm';
    vcpu = Math.max(vcpu, 4);
    ramGb = Math.max(ramGb, 8);
    reasons.push('selected ABES Python & ML Lab image for Python/ML tooling');
  } else if (/postgres|mysql|database|sql|mongo|redis|db\b/.test(lower)) {
    osImage = 'debian-12-bookworm';
    suggestedName = 'db-lab-server';
    vcpu = Math.max(vcpu, 4);
    ramGb = Math.max(ramGb, 8);
    reasons.push('selected Debian 12 for stable database hosting');
  } else if (/network|sysadmin|rhcsa|enterprise|rocky|centos|rhel|linux admin/.test(lower)) {
    osImage = 'rocky-9-enterprise';
    suggestedName = 'sysadmin-rocky-vm';
    vcpu = Math.max(vcpu, 2);
    ramGb = Math.max(ramGb, 4);
    reasons.push('selected Rocky Linux 9 for enterprise systems coursework');
  } else if (/tiny|micro|alpine|minimal|runner|ci\b|sandbox|lightweight|small/.test(lower)) {
    osImage = 'alpine-3.20-micro';
    suggestedName = 'alpine-micro-vm';
    vcpu = 1;
    ramGb = 1;
    reasons.push('selected Alpine Linux 3.20 for minimal footprint');
  }

  if (/heavy|large|training|gpu|deep learning|big data|spark/.test(lower)) {
    vcpu = Math.max(vcpu, 12);
    ramGb = Math.max(ramGb, 24);
    reasons.push('boosted headroom for compute/memory-intensive workload');
  } else if (users >= 60) {
    vcpu = Math.max(vcpu, 12);
    ramGb = Math.max(ramGb, 24);
    reasons.push(`scaled up for ~${users} concurrent users`);
  } else if (users >= 30) {
    vcpu = Math.max(vcpu, 8);
    ramGb = Math.max(ramGb, 16);
    reasons.push(`scaled up for ~${users} concurrent users`);
  } else if (users >= 15) {
    vcpu = Math.max(vcpu, 4);
    ramGb = Math.max(ramGb, 8);
    reasons.push(`sized for a lab batch of ~${users} users`);
  }

  vcpu = clampInt(vcpu, 1, SYSTEM_PARAMS.cluster.vcpuPerHost, 2);
  ramGb = clampInt(ramGb, 1, SYSTEM_PARAMS.cluster.ramGbPerHost, 4);

  return {
    vcpu,
    ramGb,
    osImage,
    suggestedName,
    reasoning: reasons.length
      ? `Recommended ${vcpu} vCPU / ${ramGb} GB RAM: ${reasons.join('; ')}.`
      : `Balanced starter profile (${vcpu} vCPU / ${ramGb} GB RAM) on Ubuntu 24.04 LTS.`,
  };
}

function attachCostEstimate(rec) {
  const hourly =
    rec.vcpu * SYSTEM_PARAMS.billing.ratePerVcpuHour +
    rec.ramGb * SYSTEM_PARAMS.billing.ratePerRamGbHour;
  return {
    ...rec,
    estimatedHourlyCostInr: Math.round(hourly * 100) / 100,
    estimatedMonthlyCostInr: Math.round(hourly * 730 * 100) / 100,
    currencySymbol: SYSTEM_PARAMS.billing.currencySymbol,
  };
}

function clampInt(val, min, max, fallback) {
  const n = Math.round(Number(val));
  if (Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeName(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'ai-lab-vm';
}
