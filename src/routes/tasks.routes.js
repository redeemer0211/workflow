import { Router } from 'express';
import { store } from '../store.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();
const LOCKED_STATUSES = ['in_progress', 'pending_approval', 'approved'];

function nameFor(users, username) {
  const u = users.find((x) => x.username === username);
  return u && u.fullName ? u.fullName : username || '';
}
function enrich(tasks, users) {
  return tasks.map((t) => ({
    ...t,
    assignedToName: t.assignedTo ? nameFor(users, t.assignedTo) : '',
    approvedByName: t.approvedByTL ? nameFor(users, t.approvedByTL) : '',
  }));
}

// Admin: every task
router.get('/', authenticate, requireRole('admin'), async (req, res) => {
  const [tasks, users] = await Promise.all([store.getTasks(), store.getUsers()]);
  res.json({ tasks: enrich(tasks, users) });
});

// Employee: their own tasks
router.get('/mine', authenticate, async (req, res) => {
  const [tasks, users] = await Promise.all([store.getTasks(), store.getUsers()]);
  const mine = tasks.filter((t) => t.assignedTo === req.user.username);
  res.json({ tasks: enrich(mine, users) });
});

// TL: queue waiting on review
router.get('/pending-approval', authenticate, requireRole('tl'), async (req, res) => {
  const [tasks, users] = await Promise.all([store.getTasks(), store.getUsers()]);
  res.json({ tasks: enrich(tasks.filter((t) => t.status === 'pending_approval'), users) });
});

// TL: tasks they've approved
router.get('/approved-by-me', authenticate, requireRole('tl'), async (req, res) => {
  const [tasks, users] = await Promise.all([store.getTasks(), store.getUsers()]);
  res.json({ tasks: enrich(tasks.filter((t) => t.approvedByTL === req.user.username), users) });
});

// Admin: import pre-parsed spreadsheet rows { name, procoreNumber, employeeNumber }[]
router.post('/import', authenticate, requireRole('admin'), async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length) return res.status(400).json({ error: 'No rows to import' });

  const [tasks, users] = await Promise.all([store.getTasks(), store.getUsers()]);
  const newTasks = rows
    .filter((r) => r && r.name)
    .map((r) => {
      const match = users.find(
        (u) => u.role === 'user' && (u.employeeNumber || '').toLowerCase() === String(r.employeeNumber || '').toLowerCase()
      );
      return {
        id: 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        name: r.name,
        procoreNumber: r.procoreNumber || '',
        assignedTo: match ? match.username : '',
        status: 'assigned',
        amount: null,
        successfulConversion: null,
        approvedByTL: null,
        approvedAt: null,
        addedToGCPay: false,
        lienReleaseSigned: false,
        paidByCreditCard: false,
        paidByCheck: false,
        startedAt: null,
        submittedAt: null,
        completedAt: null,
        durationMs: null,
        uploadedAt: new Date().toISOString(),
      };
    });
  await store.saveTasks([...tasks, ...newTasks]);
  res.json({ imported: newTasks.length, matched: newTasks.filter((t) => t.assignedTo).length });
});

// Admin: reassign
router.put('/:id/reassign', authenticate, requireRole('admin'), async (req, res) => {
  const { username } = req.body || {};
  const tasks = await store.getTasks();
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t) return res.status(404).json({ error: 'Task not found' });
  if (LOCKED_STATUSES.includes(t.status)) return res.status(409).json({ error: 'Task is locked' });
  t.assignedTo = username || '';
  await store.saveTasks(tasks);
  res.json({ ok: true });
});

// Admin: delete
router.delete('/:id', authenticate, requireRole('admin'), async (req, res) => {
  const tasks = await store.getTasks();
  const t = tasks.find((x) => x.id === req.params.id);
  if (t && LOCKED_STATUSES.includes(t.status)) return res.status(409).json({ error: 'Task is locked' });
  await store.saveTasks(tasks.filter((x) => x.id !== req.params.id));
  res.json({ ok: true });
});

// Employee: start a task (only one active task at a time)
router.post('/:id/start', authenticate, async (req, res) => {
  const tasks = await store.getTasks();
  const alreadyActive = tasks.find(
    (t) => t.assignedTo === req.user.username && LOCKED_STATUSES.includes(t.status)
  );
  if (alreadyActive) return res.status(409).json({ error: 'You already have an active task' });

  const t = tasks.find((x) => x.id === req.params.id);
  if (!t || t.assignedTo !== req.user.username) return res.status(404).json({ error: 'Task not found' });
  if (t.status !== 'assigned') return res.status(409).json({ error: 'Task already started' });

  t.status = 'in_progress';
  t.startedAt = new Date().toISOString();
  await store.saveTasks(tasks);
  res.json({ task: t });
});

// Employee: submit amount + successful conversion, sends to TL
router.post('/:id/stage1', authenticate, async (req, res) => {
  const { amount, successfulConversion } = req.body || {};
  if (amount === undefined || amount === null || Number(amount) < 0 || typeof successfulConversion !== 'boolean') {
    return res.status(400).json({ error: 'Amount and successful conversion are required' });
  }
  const tasks = await store.getTasks();
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t || t.assignedTo !== req.user.username) return res.status(404).json({ error: 'Task not found' });
  if (t.status !== 'in_progress') return res.status(409).json({ error: 'Task is not awaiting stage 1' });

  t.amount = Number(amount);
  t.successfulConversion = !!successfulConversion;
  t.status = 'pending_approval';
  t.submittedAt = new Date().toISOString();
  await store.saveTasks(tasks);
  res.json({ task: t });
});

// TL: approve
router.post('/:id/approve', authenticate, requireRole('tl'), async (req, res) => {
  const tasks = await store.getTasks();
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t || t.status !== 'pending_approval') return res.status(409).json({ error: 'Task is not awaiting approval' });

  t.status = 'approved';
  t.approvedByTL = req.user.username;
  t.approvedAt = new Date().toISOString();
  await store.saveTasks(tasks);
  res.json({ task: t });
});

// Employee: final fields, marks the task complete
router.post('/:id/stage2', authenticate, async (req, res) => {
  const { addedToGCPay, lienReleaseSigned, paidByCreditCard, paidByCheck } = req.body || {};
  const valid = addedToGCPay && lienReleaseSigned && (paidByCreditCard || paidByCheck);
  if (!valid) {
    return res.status(400).json({ error: 'GCPay, lien release, and at least one payment method are required' });
  }
  const tasks = await store.getTasks();
  const t = tasks.find((x) => x.id === req.params.id);
  if (!t || t.assignedTo !== req.user.username) return res.status(404).json({ error: 'Task not found' });
  if (t.status !== 'approved') return res.status(409).json({ error: 'Task is not awaiting final steps' });

  const completedAt = new Date().toISOString();
  const durationMs = new Date(completedAt).getTime() - new Date(t.startedAt).getTime();
  t.addedToGCPay = true;
  t.lienReleaseSigned = true;
  t.paidByCreditCard = !!paidByCreditCard;
  t.paidByCheck = !!paidByCheck;
  t.status = 'completed';
  t.completedAt = completedAt;
  t.durationMs = durationMs;
  await store.saveTasks(tasks);

  const completions = await store.getCompletions();
  completions.push({
    taskId: t.id,
    taskName: t.name,
    procoreNumber: t.procoreNumber,
    username: req.user.username,
    amount: t.amount,
    successfulConversion: t.successfulConversion,
    approvedByTL: t.approvedByTL,
    addedToGCPay: t.addedToGCPay,
    lienReleaseSigned: t.lienReleaseSigned,
    paidByCreditCard: t.paidByCreditCard,
    paidByCheck: t.paidByCheck,
    startedAt: t.startedAt,
    completedAt,
    durationMs,
  });
  await store.saveCompletions(completions);
  res.json({ task: t });
});

export default router;
