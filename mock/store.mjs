import { randomUUID } from 'node:crypto';

export const statuses = ['Submitted', 'UnderReview', 'AwaitingInformation', 'Approved', 'Rejected', 'Settled'];
export const currencies = ['MYR', 'SGD', 'AUD', 'HKD', 'NZD', 'USD'];
export const now = () => new Date().toISOString();
const people = [
  ['claimant', 'Demo Claimant', 'Claimant'], ['other-claimant', 'Second Claimant', 'Claimant'],
  ['staff', 'Demo Staff', 'ClaimsStaff'], ['other-staff', 'Second Staff', 'ClaimsStaff'],
  ['third-staff', 'Third Staff', 'ClaimsStaff'],
];
const noticeText = {
  QuestionAsked: 'More information requested.', Approved: 'Your claim was approved.',
  Rejected: 'Your claim was rejected.', Settled: 'Your claim was settled.',
};

export function createStore(deliveryDelay) {
  const users = people.map(([account, name, role]) => ({ userId: randomUUID(), email: account + '@example.test', name, role }));
  const claims = new Map();
  const pending = [];
  const notices = [];
  let nextEntry = 0;
  let revision = 0;
  function log(claim, actorUserId, action, previousStatus = null, body) {
    const occurredAt = now();
    const message = body ? { id: ++nextEntry, senderUserId: actorUserId, body, sentAt: occurredAt } : null;
    if (message) claim.messages.push(message);
    claim.history.push({ id: ++nextEntry, actorUserId, action, previousStatus,
      newStatus: claim.status, occurredAt, claimMessageId: message?.id ?? null });
    claim.updatedAt = occurredAt;
    revision++;
    if (noticeText[action]) pending.push({
      dueAt: Date.now() + deliveryDelay, recipient: claim.claimantId,
      eventId: randomUUID(), claimId: claim.id, createdAt: occurredAt, type: action, message: noticeText[action],
    });
  }
  function submit(user, input) {
    const claim = {
      id: randomUUID(), claimantId: user.userId, assignedStaffId: null, type: input.type,
      incidentDate: input.incidentDate, description: input.description.trim(), status: 'Submitted',
      createdAt: now(), updatedAt: now(), rejectionReason: null,
      requestedAmountMinor: input.requestedAmount == null ? null : Math.round(input.requestedAmount * 100),
      requestedCurrency: input.requestedCurrency ?? null, approvedAmountMinor: null, approvedCurrency: null,
      exposure: { amountMinor: null, currency: null }, messages: [], history: [],
    };
    claims.set(claim.id, claim);
    log(claim, user.userId, 'Submitted');
    return claim;
  }
  function move(claim, actor, status, action, body) {
    const previous = claim.status;
    claim.status = status;
    log(claim, actor.userId, action, previous, body);
  }
  function assign(claim, reviewer) {
    claim.assignedStaffId = reviewer.userId;
    move(claim, reviewer, 'UnderReview', 'Assigned');
  }
  const [claimant, other, staff, second] = users;
  function sample(owner, type, description, age, requestedAmount, requestedCurrency) {
    return submit(owner, { type, description, requestedAmount, requestedCurrency,
      incidentDate: new Date(Date.now() - age * 86400000).toISOString().slice(0, 10) });
  }
  sample(other, 'Motor', 'A passenger door was damaged while parked.', 1, 980, 'SGD');
  sample(claimant, 'Motor', 'Rear bumper damage in a shopping centre car park.', 2, 1850.50, 'MYR');
  const waiting = sample(claimant, 'Property', 'A leak from upstairs damaged the kitchen ceiling.', 4, 5700, 'MYR');
  assign(waiting, staff);
  waiting.exposure = { amountMinor: 540000, currency: 'MYR' };
  move(waiting, staff, 'AwaitingInformation', 'QuestionAsked', 'When did you first notice the leak?');
  const rejected = sample(claimant, 'Motor', 'The windscreen was damaged before a previous repair.', 7);
  assign(rejected, second);
  rejected.rejectionReason = 'The damage occurred before cover began under the sample policy.';
  move(rejected, second, 'Rejected', 'Rejected');
  const approved = sample(claimant, 'Property', 'Water damaged the laminate flooring.', 11, 2800, 'SGD');
  assign(approved, staff);
  approved.approvedAmountMinor = 240075;
  approved.approvedCurrency = 'SGD';
  approved.exposure = { amountMinor: 240075, currency: 'SGD' };
  move(approved, staff, 'Approved', 'Approved');
  notices.push(...pending.splice(0));

  function inbox(user) {
    while (pending.length && pending[0].dueAt <= Date.now()) notices.push(pending.shift());
    return notices.filter(item => item.recipient === user.userId).toReversed()
      .map(({ dueAt, recipient, ...notice }) => notice);
  }
  return { users, claims, submit, log, move, assign, inbox,
    revisions: user => ({ claims: revision, notifications: inbox(user).length }) };
}

export function publicClaim({ messages, history, exposure, ...claim }) {
  return claim;
}

export function overview(store, startDate, endDate) {
  const inRange = timestamp => !startDate || (timestamp.slice(0, 10) >= startDate && timestamp.slice(0, 10) <= endDate);
  const cohort = [...store.claims.values()].filter(claim => inRange(claim.createdAt));
  const open = cohort.filter(claim => !['Rejected', 'Settled'].includes(claim.status));
  function summarize(collection, getAmount) {
    const totals = new Map();
    for (const claim of collection) {
      const [currency, amountMinor] = getAmount(claim);
      if (amountMinor == null || !currency) continue;
      const total = totals.get(currency) ?? { currency, amountMinor: 0, claims: 0 };
      total.amountMinor += amountMinor;
      total.claims++;
      totals.set(currency, total);
    }
    return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
  }
  const exposure = summarize(open, claim => [claim.exposure.currency, claim.exposure.amountMinor]);
  const history = cohort.flatMap(claim => claim.history).filter(entry => inRange(entry.occurredAt));
  return {
    generatedAt: now(), startDate, endDate, totalClaims: cohort.length, openClaims: open.length,
    unassigned: open.filter(claim => !claim.assignedStaffId).length,
    awaitingInformation: open.filter(claim => claim.status === 'AwaitingInformation').length,
    missingExposure: open.length - exposure.reduce((acc, row) => acc + row.claims, 0),
    statuses: statuses.map(status => ({ status, count: cohort.filter(claim => claim.status === status).length })),
    requested: summarize(cohort, claim => [claim.requestedCurrency, claim.requestedAmountMinor]),
    approved: summarize(cohort, claim => [claim.approvedCurrency, claim.approvedAmountMinor]),
    exposure,
    staff: store.users.filter(user => user.role === 'ClaimsStaff').map(user => ({
      name: user.name, openClaims: open.filter(claim => claim.assignedStaffId === user.userId).length,
      decisions: history.filter(entry => entry.actorUserId === user.userId && ['Approved', 'Rejected'].includes(entry.action)).length,
      settlements: history.filter(entry => entry.actorUserId === user.userId && entry.action === 'Settled').length,
    })),
  };
}
