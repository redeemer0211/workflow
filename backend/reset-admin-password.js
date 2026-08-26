// backend/reset-admin-password.js
import { hashPassword } from './src/utils/password.js';

const newPassword = process.argv[2];

if (!newPassword) {
  console.error('Usage: node reset-admin-password.js "NewStrongPassword"');
  process.exit(1);
}

const hash = await hashPassword(newPassword);

console.log(hash);