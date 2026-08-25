import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { store } from '../store.js';
import { comparePassword } from '../utils/password.js';
import { config } from '../config.js';
import { authenticate, publicUser } from '../middleware/auth.js';

const router = Router();

function setAuthCookie(res, username) {
  const token = jwt.sign({ username }, config.jwtSecret, { expiresIn: '8h' });
  res.cookie('token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    maxAge: 8 * 60 * 60 * 1000,
  });
}

router.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  const users = await store.getUsers();
  const user = users.find((u) => u.username.toLowerCase() === String(username).toLowerCase());
  if (!user) return res.status(401).json({ error: 'Incorrect username or password.' });

  const ok = await comparePassword(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Incorrect username or password.' });

  setAuthCookie(res, user.username);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true });
});

router.get('/me', authenticate, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

export default router;
