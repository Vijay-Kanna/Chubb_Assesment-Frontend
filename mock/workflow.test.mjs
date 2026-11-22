import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout } from 'node:timers/promises';
import test from 'node:test';
import { createMockServer } from './server.mjs';

test('both roles share the lifecycle and notices arrive asynchronously for the owner', async t => {
  const server = createMockServer({ latency: 0, deliveryDelay: 600 });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  async function request(path, method = 'GET', body, cookie) {
    const headers = { 'X-Claims-Workspace': '1', 'Content-Type': 'application/json' };
    if (cookie) headers.Cookie = cookie;
    return fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function signIn(account) {
    const result = await request('/api/claims/auth/session', 'POST', { email: account + '@example.test', password: 'claims-demo' });
    assert.equal(result.status, 200);
    const cookie = result.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    return cookie.split(';')[0];
  }

  const owner = await signIn('claimant');
  const other = await signIn('other-claimant');
  const staff = await signIn('staff');
  const competitor = await signIn('other-staff');
  const restored = await request('/api/claims/auth/session', 'GET', undefined, owner);
  assert.equal((await restored.json()).role, 'Claimant');
  const claims = '/api/claims/claims';
  const response = await request(claims, 'POST', {
    type: 'Motor', incidentDate: new Date().toISOString().slice(0, 10), description: 'Damage in a car park.',
    requestedAmount: 1150, requestedCurrency: 'MYR',
  }, owner);
  assert.equal(response.status, 201);
  const claim = await response.json();
  const path = claims + '/' + claim.id;
  assert.equal((await request(path, 'GET', undefined, other)).status, 404);
  assert.equal((await request(path + '/messages', 'GET', undefined, staff)).status, 404);
  assert.equal((await request(path + '/pick-up', 'POST', undefined, staff)).status, 200);
  assert.equal((await request(path + '/pick-up', 'POST', undefined, competitor)).status, 409);
  assert.equal((await request(path + '/questions', 'POST', { body: 'Where was the car parked?' }, staff)).status, 200);
  const inbox = '/api/notifications';
  const ownNotices = async () => (await (await request(inbox, 'GET', undefined, owner)).json())
    .filter(notice => notice.claimId === claim.id);
  assert.equal((await ownNotices()).length, 0);
  assert.equal((await request(path + '/approve', 'POST', { amount: 800, currency: 'MYR' }, staff)).status, 409);
  assert.equal((await request(path + '/replies', 'POST', { body: 'Outside my home.' }, owner)).status, 200);
  assert.equal((await request(path + '/exposure', 'PUT', { amount: 900, currency: 'MYR' }, staff)).status, 200);
  const messages = await request(path + '/messages?pageSize=1', 'GET', undefined, owner);
  assert.equal(messages.headers.get('x-total-count'), '2');
  assert.equal((await messages.json())[0].body, 'Outside my home.');
  assert.equal((await request(path + '/approve', 'POST', { amount: 800, currency: 'MYR' }, staff)).status, 200);
  assert.equal((await request(path + '/settle', 'POST', undefined, staff)).status, 200);
  const final = await (await request(path, 'GET', undefined, owner)).json();
  assert.equal(final.status, 'Settled');
  assert.equal(final.approvedAmountMinor, 80000);
  await setTimeout(650);
  assert.deepEqual((await ownNotices()).map(notice => notice.type), ['Settled', 'Approved', 'QuestionAsked']);
  assert.equal((await (await request(inbox, 'GET', undefined, other)).json()).some(item => item.claimId === claim.id), false);
  const report = '/api/claims/reports/overview';
  assert.equal((await request(report, 'GET', undefined, owner)).status, 403);
  const totals = await (await request(report, 'GET', undefined, staff)).json();
  assert.ok(totals.approved.find(row => row.currency === 'MYR' && row.amountMinor === 80000));
  assert.equal((await request('/api/claims/auth/session', 'DELETE', undefined, owner)).status, 204);
  assert.equal((await request(path, 'GET', undefined, owner)).status, 401);
});
