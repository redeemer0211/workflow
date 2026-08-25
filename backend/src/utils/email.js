import nodemailer from 'nodemailer';
import { config } from '../config.js';

let transporterPromise = null;

// When SMTP is configured, use it for real delivery. When it isn't (e.g.
// running this locally without setting up a mail provider), fall back to
// printing the email to the server console instead of failing — the
// onboarding link still works, you just copy it from the terminal instead
// of an inbox. Swap in real SMTP credentials (see .env.example) any time.
function getTransporter() {
  if (transporterPromise) return transporterPromise;

  if (config.smtp.host) {
    transporterPromise = Promise.resolve(
      nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.port === 465,
        auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      })
    );
  } else {
    transporterPromise = Promise.resolve({
      sendMail: async (msg) => {
        console.log('\n---- EMAIL (no SMTP configured — printing instead of sending) ----');
        console.log('To:      ' + msg.to);
        console.log('Subject: ' + msg.subject);
        console.log('');
        console.log(msg.text);
        console.log('---------------------------------------------------------------\n');
        return { messageId: 'console-log' };
      },
    });
  }
  return transporterPromise;
}

export const usingConsoleFallback = () => !config.smtp.host;

export async function sendInviteEmail({ to, role, onboardingUrl }) {
  const transporter = await getTransporter();
  const roleLabel = role === 'tl' ? 'Team Lead' : 'Employee';

  await transporter.sendMail({
    from: config.smtp.from,
    to,
    subject: "You're invited to Workflow",
    text:
      `You've been invited to join Workflow as a ${roleLabel}.\n\n` +
      `Set up your account here (this link expires in 7 days):\n${onboardingUrl}\n\n` +
      `If you weren't expecting this, you can ignore this email.`,
    html:
      `<p>You've been invited to join <strong>Workflow</strong> as a <strong>${roleLabel}</strong>.</p>` +
      `<p><a href="${onboardingUrl}">Set up your account</a> (this link expires in 7 days).</p>` +
      `<p>If you weren't expecting this, you can ignore this email.</p>`,
  });
}
