import { Router } from 'express';
import { store } from '../store.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

router.get('/', authenticate, requireRole('admin'), async (req, res) => {
  const completions = await store.getCompletions();
  res.json({ completions });
});

export default router;
