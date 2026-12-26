import { Router } from 'express';
import { getPublicSystemConfig, SYSTEM_PARAMS } from '../config/systemParams.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { recommendVmFromText } from '../services/aiSizerService.js';

const router = Router();

// GET /api/meta/config — public system parameters for UI transparency & viva
router.get('/meta/config', (_req, res) => {
  res.json(getPublicSystemConfig());
});

// GET /api/meta/images — OS image catalogue (5 images)
router.get('/meta/images', (_req, res) => {
  res.json({ images: SYSTEM_PARAMS.osImages });
});

// POST /api/ai/recommend-vm — optional AI bonus (natural language -> VM spec)
router.post(
  '/ai/recommend-vm',
  requireAuth,
  asyncHandler(async (req, res) => {
    const prompt = String(req.body?.prompt || '').trim();
    if (!prompt) {
      throw new AppError(400, 'Please enter a plain-English description of your workload.');
    }
    const recommendation = await recommendVmFromText(prompt);
    res.json(recommendation);
  })
);

export default router;
