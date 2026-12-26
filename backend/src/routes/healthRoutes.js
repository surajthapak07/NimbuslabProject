import { Router } from 'express';
import { execSync } from 'child_process';
import { SYSTEM_PARAMS } from '../config/systemParams.js';

const router = Router();

let cachedGitCommit = null;

function resolveCommitSha() {
  const envCommit =
    process.env.GIT_COMMIT ||
    process.env.RENDER_GIT_COMMIT ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    process.env.COMMIT_SHA;
  if (envCommit && envCommit.trim()) {
    return envCommit.trim().slice(0, 7);
  }
  if (cachedGitCommit) return cachedGitCommit;
  try {
    cachedGitCommit = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    return cachedGitCommit || 'dev';
  } catch {
    return 'dev';
  }
}

// Mandatory hackathon health endpoint:
// { "roll_no": "2300320100147", "problem": 1, "commit": "a1b2c3d" }
router.get('/', (_req, res) => {
  res.json({
    roll_no: process.env.ROLL_NO || 'REPLACE_WITH_YOUR_ROLL_NO',
    problem: SYSTEM_PARAMS.problemNumber,
    commit: resolveCommitSha(),
  });
});

export default router;
