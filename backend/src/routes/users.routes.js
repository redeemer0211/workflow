import { Router } from 'express';
import { store } from '../store.js';
import { authenticate, requireRole, publicUser } from '../middleware/auth.js';
import { hashPassword, genTempPassword } from '../utils/password.js';

const router = Router();

// Admin: list the team
router.get('/', authenticate, requireRole('admin'), async (req, res) => {
  const users = await store.getUsers();
  res.json({ users: users.map(publicUser) });
});

// Admin: invite a new user. Returns the one-time temp password.
router.post('/invite', authenticate, requireRole('admin'), async (req, res) => {
  const { username, role } = req.body || {};
  if (!username || !['user', 'tl'].includes(role)) {
    return res.status(400).json({ error: 'Username and a valid role are required' });
  }
  const users = await store.getUsers();
  if (users.some((u) => u.username.toLowerCase() === String(username).toLowerCase())) {
    return res.status(409).json({ error: 'That username is taken' });
  }
  const password = genTempPassword(8);
  const passwordHash = await hashPassword(password);
  users.push({
    username,
    passwordHash,
    role,
    createdAt: new Date().toISOString(),
    fullName: '',
    employeeNumber: '',
    email: '',
    profileComplete: false,
  });
  await store.saveUsers(users);
  res.json({ username, password });
});

// Admin: reset a user's password
router.post('/:username/reset-password', authenticate, requireRole('admin'), async (req, res) => {
  const users = await store.getUsers();
  const user = users.find((u) => u.username === req.params.username);
  if (!user) return res.status(404).json({ error: 'User not found' });
  const password = genTempPassword(8);
  user.passwordHash = await hashPassword(password);
  await store.saveUsers(users);
  res.json({ username: user.username, password });
});

// Admin: remove a user
router.delete('/:username', authenticate, requireRole('admin'), async (req, res) => {
  let users = await store.getUsers();
  users = users.filter((u) => u.username !== req.params.username);
  await store.saveUsers(users);
  res.json({ ok: true });
});

// Any authenticated user: complete their profile
router.put('/me/profile', authenticate, async (req, res) => {
  const { fullName, employeeNumber, email } = req.body || {};
  const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '');
  if (!fullName || !employeeNumber || !okEmail) {
    return res.status(400).json({ error: 'Full name, employee number, and a valid email are required' });
  }
  const users = await store.getUsers();
  const dupe = users.some(
    (u) => u.username !== req.user.username && (u.employeeNumber || '').toLowerCase() === employeeNumber.toLowerCase()
  );
  if (dupe) return res.status(409).json({ error: 'That employee number is already in use' });

  const user = users.find((u) => u.username === req.user.username);
  user.fullName = fullName;
  user.employeeNumber = employeeNumber;
  user.email = email;
  user.profileComplete = true;
  await store.saveUsers(users);
  res.json({ user: publicUser(user) });
});

// Any authenticated user: change their own password
router.put('/me/password', authenticate, async (req, res) => {
  const { newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: 'Use at least 6 characters' });
  }
  const users = await store.getUsers();
  const user = users.find((u) => u.username === req.user.username);
  user.passwordHash = await hashPassword(newPassword);
  await store.saveUsers(users);
  res.json({ ok: true });
});

export default router;
