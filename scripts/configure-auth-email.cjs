/* Uses the existing authorized Firebase CLI session. Never print its tokens or
 * the full auth configuration (which may contain secrets). No emails are sent.
 * Read-only by default; --apply changes only the password-reset template.
 */
const { readFileSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const project = 'allshop-store-70851';
const root = path.resolve(__dirname, '..');
const cli = process.env.FIREBASE_TOOLS_LIB || path.join(process.env.APPDATA || '', 'npm/node_modules/firebase-tools/lib');
const body = readFileSync(path.join(root, 'config/emails/password-reset.html'), 'utf8');
const expected = {
  senderDisplayName: 'All-Shop',
  senderLocalPart: 'noreply',
  replyTo: 'suporte@all-shop.net',
  subject: 'Repor a palavra-passe | All-Shop',
  bodyFormat: 'HTML',
  body,
};

async function main() {
  assert.ok(body.includes('%LINK%') && body.includes('%EMAIL%'));
  assert.ok(!body.includes('%APP_NAME%') && !body.includes('@gmail.com'));
  const account = require(path.join(cli, 'auth.js')).getProjectDefaultAccount(root);
  if (!account) throw new Error('Inicie sessão no Firebase CLI.');
  await require(path.join(cli, 'requireAuth.js')).requireAuth({ ...account, project, nonInteractive: true });
  const { Client } = require(path.join(cli, 'apiv2.js'));
  const client = new Client({ urlPrefix: 'https://identitytoolkit.googleapis.com', apiVersion: 'admin/v2' });
  const resource = `/projects/${project}/config`;
  const options = { skipLog: { body: true, resBody: true } };
  const before = (await client.get(resource, options)).body;
  const original = before.notification?.sendEmail?.resetPasswordTemplate || {};
  if (process.argv.includes('--apply')) {
    // Narrow field mask preserves DNS, SMTP, action URL, auth providers, MFA,
    // other email templates and every user's password/session.
    await client.patch(resource, { notification: { sendEmail: { resetPasswordTemplate: expected } } }, {
      ...options,
      queryParams: { updateMask: Object.keys(expected).map(key => `notification.sendEmail.resetPasswordTemplate.${key}`).join(',') },
    });
  }
  const current = (await client.get(resource, options)).body;
  const template = current.notification?.sendEmail?.resetPasswordTemplate || {};
  if (process.argv.includes('--apply')) {
    for (const [key, value] of Object.entries(expected)) assert.equal(template[key], value, `${key} não foi guardado corretamente`);
    assert.deepEqual(current.notification.sendEmail.dnsInfo, before.notification.sendEmail.dnsInfo);
    assert.equal(current.notification.sendEmail.callbackUri, before.notification.sendEmail.callbackUri);
    assert.deepEqual(current.signIn, before.signIn);
    assert.deepEqual(current.notification.sendEmail.verifyEmailTemplate, before.notification.sendEmail.verifyEmailTemplate);
    assert.deepEqual(current.notification.sendEmail.changeEmailTemplate, before.notification.sendEmail.changeEmailTemplate);
  }
  console.log(JSON.stringify({ project, applied: process.argv.includes('--apply'), senderDisplayName: template.senderDisplayName || null, senderLocalPart: template.senderLocalPart, replyTo: template.replyTo, subject: template.subject, brandedBody: template.body === body, bodyFormat: template.bodyFormat, actionUrlPreserved: current.notification.sendEmail.callbackUri === before.notification.sendEmail.callbackUri, previousSenderDisplayName: original.senderDisplayName || null, emailsSent: 0 }, null, 2));
}
main().catch(error => { console.error(String(error.message || 'Não foi possível configurar o email.')); process.exitCode = 1; });
