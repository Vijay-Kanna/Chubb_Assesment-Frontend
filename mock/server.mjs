import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createStore, currencies, now, overview, publicClaim, statuses } from './store.mjs';

const demoPassword = 'claims-demo';
const lifetime = 20 * 60 * 1000;
const updates = '/api/claims/updates';

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function check(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

async function readJson(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    check(text.length <= 16384, 413, 'Request too large.');
  }
  try {
    const input = text ? JSON.parse(text) : {};
    check(input && typeof input === 'object' && !Array.isArray(input), 400, 'Enter a JSON object.');
    return input;
  } catch {
    throw new RequestError(400, 'Enter a valid JSON object.');
  }
}

function date(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

function amount(value, currency) {
  check(typeof value === 'number' && value >= 0 && value <= 1e9 &&
    Number((value).toFixed(2)) === value && currencies.includes(currency), 400, 'Enter a valid amount and currency.');
  return Math.round(value * 100);
}

function text(value, maximum, label) {
  check(typeof value === 'string' && value.trim() && value.length <= maximum, 400, label);
  return value.trim();
}

function send(response, status, body) {
  if (status === 204) return response.writeHead(status).end();
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function page(response, list, params, reverse = false) {
  const index = Number(params.get('page') ?? 1);
  const size = Number(params.get('pageSize') ?? 50);
  check(Number.isInteger(index) && index >= 1 && index <= 10000 &&
    Number.isInteger(size) && size >= 1 && size <= 500, 400, 'Invalid pagination.');
  response.setHeader('X-Total-Count', list.length);
  const slice = list.slice((index - 1) * size, index * size);
  send(response, 200, reverse ? slice.reverse() : slice);
}

const transitions = {
  questions: ['ClaimsStaff', 'UnderReview', 'AwaitingInformation', 'QuestionAsked'],
  replies: ['Claimant', 'AwaitingInformation', 'UnderReview', 'ReplyReceived'],
  approve: ['ClaimsStaff', 'UnderReview', 'Approved', 'Approved'],
  reject: ['ClaimsStaff', 'UnderReview', 'Rejected', 'Rejected'],
  settle: ['ClaimsStaff', 'Approved', 'Settled', 'Settled'],
};

export function createMockServer({ latency = 180, deliveryDelay = 1100 } = {}) {
  const store = createStore(deliveryDelay);
  const sessions = new Map();
  const cookie = (id, seconds) => `ChubbFrontendDemo=${id}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;

  return createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');

    const method = request.method;
    try {
      const { pathname, searchParams } = new URL(request.url, 'http://localhost');
      if (pathname !== updates && latency > 0) await new Promise(resolve => setTimeout(resolve, latency));
      if (method !== 'GET') {
        check(request.headers['x-claims-workspace'] === '1', 403, 'Workspace header required.');
      }
      const sessionId = request.headers.cookie?.match(/(?:^|;\s*)ChubbFrontendDemo=([^;]+)/)?.[1];
      const session = sessions.get(sessionId);
      const user = session?.expires > Date.now() ? session.user : undefined;
      if (session && !user) sessions.delete(sessionId);
      if (pathname === '/api/claims/auth/session' && method === 'DELETE') {
        sessions.delete(sessionId);
        response.setHeader('Set-Cookie', cookie('', 0));
        return send(response, 204);
      }
      if (pathname === '/api/claims/auth/session' && method === 'POST') {
        const body = await readJson(request);
        const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
        const account = store.users.find(item => item.email === email);
        check(account && body.password === demoPassword, 401, 'Email or password is incorrect.');
        sessions.delete(sessionId);
        const id = randomUUID();
        const expires = Date.now() + lifetime;
        sessions.set(id, { user: account, expires });
        response.setHeader('Set-Cookie', cookie(id, lifetime / 1000));
        return send(response, 200, { ...account, expiresAt: new Date(expires).toISOString() });
      }
      check(user, 401, 'Sign in to continue.');
      const staff = user.role === 'ClaimsStaff';
      const sees = claim => staff ? !claim.assignedStaffId || claim.assignedStaffId === user.userId : claim.claimantId === user.userId;
      if (method === 'GET') {
        if (pathname === '/api/claims/auth/session') return send(response, 200, { ...user, expiresAt: new Date(session.expires).toISOString() });
        if (pathname === updates) return send(response, 200, store.revisions(user));
        if (pathname === '/api/notifications') {
          check(!staff, 403, 'Claimant account required.');
          return page(response, store.inbox(user), searchParams);
        }
        if (pathname === '/api/claims/reports/overview') {
          check(staff, 403, 'Staff account required.');
          const start = searchParams.get('startDate');
          const end = searchParams.get('endDate');
          check((start === null && end === null) || (date(start) && date(end) && start <= end), 400, 'Invalid date range.');
          return send(response, 200, overview(store, start, end));
        }
        if (pathname === '/api/claims/claims') {
          const status = searchParams.get('status');
          const assignment = searchParams.get('assignedStaffId');
          check(!status || statuses.includes(status), 400, 'Invalid status.');
          check(!assignment || staff, 403, 'Staff account required.');
          const items = [...store.claims.values()].toReversed().filter(claim => sees(claim) &&
            (!status || status === claim.status) && (!assignment || assignment === claim.assignedStaffId));
          return page(response, items.map(publicClaim), searchParams);
        }
      }
      if (pathname === '/api/claims/claims' && method === 'POST') {
        check(!staff, 403, 'Claimant account required.');
        const body = await readJson(request);
        check(['Motor', 'Property'].includes(body.type) && date(body.incidentDate) &&
          body.incidentDate <= now().slice(0, 10), 400, 'Enter a valid claim type and incident date.');
        text(body.description, 2000, 'Enter an incident description.');
        if (body.requestedAmount != null || body.requestedCurrency != null) amount(body.requestedAmount, body.requestedCurrency);
        return send(response, 201, publicClaim(store.submit(user, body)));
      }

      const match = pathname.match(/^\/api\/claims\/claims\/([^/]+)(?:\/([^/]+))?$/);
      check(match, 404, 'Route unavailable.');
      const [, id, action] = match;
      const claim = store.claims.get(id);
      const participant = claim && (staff ? claim.assignedStaffId === user.userId : claim.claimantId === user.userId);
      if (action === 'pick-up' && method === 'POST') {
        check(staff, 403, 'Staff account required.');
        check(claim, 404, 'Claim unavailable.');
        check(claim.status === 'Submitted' && !claim.assignedStaffId, 409, 'Claim has already been accepted.');
        store.assign(claim, user);
        return send(response, 200, publicClaim(claim));
      }
      check(claim && sees(claim), 404, 'Claim unavailable.');
      if (method === 'GET') {
        if (!action) return send(response, 200, publicClaim(claim));
        if (action === 'history') return page(response,
          claim.history.filter(entry => staff || entry.action !== 'ExposureUpdated').reverse(), searchParams);
        if (action === 'messages') {
          check(participant, 404, 'Conversation unavailable.');
          const anchor = Number(searchParams.get('throughMessageId') ?? Infinity);
          return page(response, claim.messages.filter(item => item.id <= anchor).reverse(), searchParams, true);
        }
        if (action === 'exposure') {
          check(staff && participant, 404, 'Estimate unavailable.');
          return send(response, 200, claim.exposure);
        }
      }
      if (method === 'PUT' && action === 'exposure') {
        check(staff && participant, 404, 'Estimate unavailable.');
        const body = await readJson(request);
        check(!['Rejected', 'Settled'].includes(claim.status), 409, 'Claim has closed.');
        claim.exposure = { currency: body.currency, amountMinor: amount(body.amount, body.currency) };
        store.log(claim, user.userId, 'ExposureUpdated', claim.status);
        return send(response, 200, publicClaim(claim));
      }
      const transition = Object.hasOwn(transitions, action) ? transitions[action] : undefined;
      check(method === 'POST' && transition, 404, 'Action unavailable.');
      const [role, from, to, entry] = transition;
      check(user.role === role, 403, 'This role cannot perform the action.');
      check(participant, 404, 'Claim unavailable.');
      const body = ['settle'].includes(action) ? {} : await readJson(request);
      check(claim.status === from, 409, 'The claim changed.');
      let message;
      if (action === 'questions' || action === 'replies') message = text(body.body, 2000, 'Enter a message.');
      if (action === 'approve') {
        claim.approvedAmountMinor = amount(body.amount, body.currency);
        claim.approvedCurrency = body.currency;
      }
      if (action === 'reject') claim.rejectionReason = text(body.reason, 1000, 'Enter a rejection reason.');
      store.move(claim, user, to, entry, message);
      return send(response, 200, publicClaim(claim));
    } catch (error) {
      if (!(error instanceof RequestError)) console.error('Mock request failed:', error.message);
      if (!response.destroyed) send(response, error.status ?? 500, { title: error.status ? error.message : 'Mock service error.' });
    }
  });
}
