import {createCipheriv, createDecipheriv, createHmac, randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {normalizeStudentId} from '../core/store.mjs';
import {normalizeMailAddress} from './mail-address.mjs';

const kindNames = {
  activate:'Set your Phoenix password',
  reset:'Reset your Phoenix password',
};
const validKind = kind => Object.hasOwn(kindNames, kind);
const subjectPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const leaseLifetime = 120_000;
const maxAttempts = 8;
const batchLimit = 8;

const schema = `
  CREATE TABLE IF NOT EXISTS core_email_outbox (
    id TEXT PRIMARY KEY,
    subject TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('activate','reset')),
    ciphertext BLOB NOT NULL,
    expires_at INTEGER NOT NULL,
    ready_at INTEGER NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    lease_owner TEXT,
    leased_until INTEGER,
    UNIQUE(subject, kind)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS core_email_outbox_ready ON core_email_outbox(ready_at, expires_at);
  CREATE TABLE IF NOT EXISTS core_email_outbox_meta (
    id INTEGER PRIMARY KEY CHECK(id=1),
    key_check BLOB NOT NULL CHECK(length(key_check)=32)
  ) STRICT;
`;

function checkLink(issuer, kind, link) {
  if (typeof link !== 'string' || link.length > 1000) return false;
  const target = URL.parse(link);
  if (!target) return false;
  const entries = [...target.searchParams];
  return target.href === link && target.origin === new URL(issuer).origin &&
    target.pathname === new URL(`${issuer}/${kind}`).pathname &&
    !target.username && !target.password && !target.hash && entries.length === 1 &&
    entries[0][0] === 'token' && tokenPattern.test(entries[0][1]);
}

function checkLoginUrl(url) {
  if (typeof url !== 'string') return false;
  const target = URL.parse(url);
  return target?.protocol === 'https:' && target.origin + target.pathname === url &&
    /^\/__pilot\/(?:zh|en)\/login$/.test(target.pathname);
}

function approvedMap(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('An approved mail roster is required');
  const bySubject = new Map();
  const emails = new Set();
  const studentIds = new Set();
  for (const {email, sub, deliveryEmail = email, studentId} of rows) {
    const validStudent = studentId === undefined || (typeof studentId === 'string' &&
      studentId === normalizeStudentId(studentId) && deliveryEmail !== email && !studentIds.has(studentId));
    if (typeof email !== 'string' || normalizeMailAddress(email) !== email ||
      typeof sub !== 'string' || !subjectPattern.test(sub) ||
      typeof deliveryEmail !== 'string' || normalizeMailAddress(deliveryEmail) !== deliveryEmail ||
      bySubject.has(sub) || emails.has(email) || !validStudent) throw new Error('Invalid or duplicate approved mail roster entry');
    bySubject.set(sub, {email,deliveryEmail,studentId});
    emails.add(email);
    if (studentId !== undefined) studentIds.add(studentId);
  }
  return bySubject;
}

function messageFor({from, email, deliveryEmail, studentId, link, id, kind, loginUrl, registration}) {
  const subject = registration && kind === 'activate' ? 'Verify your email for Nova Hall' : kindNames[kind];
  const instruction = kind === 'reset' ? 'Open this single-use password reset link' :
    registration ? 'Open this single-use link to verify your email and' : 'Open this single-use invitation to';
  const identifier = studentId ? 'Student ID' : 'email';
  const login = loginUrl ? `\n\nFor future sign-ins, use your ${identifier} and password at this fixed address.\n${loginUrl}` : '';
  const student = studentId ? `\n\nStudent ID / 学生编号: ${studentId}` : '';
  const account = deliveryEmail === email ? '' : `\n\nNova Hall sign-in ID / 启明堂登录名: ${email}`;
  return {from, to:deliveryEmail, subject, messageId:`<${id}@${from.split('@')[1]}>`,
    text:`${instruction} ${kind === 'reset' ? 'to change' : 'set'} your Phoenix password.\n\n${link}${student}${account}${login}\n\nIf you did not expect this email, you can ignore it.`};
}

export function createMailOutbox({db, issuer, from, approvedRecipients, encryptionKey, transport, loginUrl,
  allowRegisteredRecipient = () => false, assignedStudentId = () => undefined, clock = Date.now}) {
  const trustedIssuer = new URL(issuer);
  if (trustedIssuer.protocol !== 'https:' || trustedIssuer.href !== issuer || trustedIssuer.username ||
    trustedIssuer.password || trustedIssuer.search || trustedIssuer.hash || trustedIssuer.pathname !== '/canonical-identity' ||
    typeof from !== 'string' || normalizeMailAddress(from) !== from ||
    !Buffer.isBuffer(encryptionKey) || encryptionKey.length !== 32 || typeof transport?.send !== 'function' ||
    typeof allowRegisteredRecipient !== 'function' || (loginUrl !== undefined && !checkLoginUrl(loginUrl))) {
    throw new Error('Invalid Core email outbox configuration');
  }
  const approved = approvedMap(approvedRecipients);
  const key = Buffer.from(encryptionKey);
  db.exec(schema);
  const keyCheck = createHmac('sha256',key).update('Phoenix Core email outbox key check v1').digest();
  db.prepare('INSERT OR IGNORE INTO core_email_outbox_meta(id,key_check) VALUES(1,?)').run(keyCheck);
  const stored = Buffer.from(db.prepare('SELECT key_check FROM core_email_outbox_meta WHERE id=1').get().key_check);
  if (!timingSafeEqual(stored,keyCheck)) {
    key.fill(0);
    throw new Error('The configured key does not unlock the Core email outbox');
  }
  const insert = db.prepare(`INSERT INTO core_email_outbox(id,subject,kind,ciphertext,expires_at,ready_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(subject,kind) DO UPDATE SET
    id=excluded.id, ciphertext=excluded.ciphertext, expires_at=excluded.expires_at, ready_at=excluded.ready_at,
    attempts=0, lease_owner=NULL, leased_until=NULL`);
  const removeSubject = db.prepare('DELETE FROM core_email_outbox WHERE subject=?');
  const removeKind = db.prepare('DELETE FROM core_email_outbox WHERE subject=? AND kind=?');
  const claim = db.prepare(`UPDATE core_email_outbox SET lease_owner=?, leased_until=?, attempts=attempts+1
    WHERE id=(SELECT id FROM core_email_outbox WHERE expires_at>? AND ready_at<=?
      AND attempts<? AND (leased_until IS NULL OR leased_until<=?) ORDER BY ready_at,id LIMIT 1)
    RETURNING id,subject,kind,ciphertext,expires_at,attempts`);
  const finish = db.prepare('DELETE FROM core_email_outbox WHERE id=? AND lease_owner=?');
  const retry = db.prepare(`UPDATE core_email_outbox SET ready_at=?,lease_owner=NULL,leased_until=NULL
    WHERE id=? AND lease_owner=?`);
  const prune = db.prepare(`DELETE FROM core_email_outbox WHERE (expires_at<=? OR attempts>=?)
    AND (leased_until IS NULL OR leased_until<=?)`);
  const pending = db.prepare('SELECT count(*) AS total FROM core_email_outbox WHERE expires_at>?');
  let timer;
  let inFlight;
  let stopped = false;

  const context = row => Buffer.from(JSON.stringify([issuer, row.id, row.subject, row.kind, row.expires_at]));

  function recipientSource({sub,email,kind}) {
    if (typeof sub !== 'string' || !subjectPattern.test(sub) || typeof email !== 'string' ||
        normalizeMailAddress(email) !== email || !validKind(kind)) return null;
    const invitation = approved.get(sub);
    if (invitation?.email === email) return {deliveryEmail:invitation.deliveryEmail,
      studentId:assignedStudentId(sub) ?? invitation.studentId,legacyId:invitation.studentId,registration:false};
    return allowRegisteredRecipient({sub,email,kind}) === true ? {deliveryEmail:email,registration:true} : null;
  }

  function enqueue({sub, email, kind, link, expiresAt}) {
    const now = clock();
    const recipient = recipientSource({sub,email,kind});
    if (stopped || !recipient ||
      !Number.isSafeInteger(expiresAt) || expiresAt <= now || !checkLink(issuer, kind, link)) {
      throw new Error('Email is outside the approved Core invitation');
    }
    const id = randomUUID();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(context({id, subject:sub, kind, expires_at:expiresAt}));
    const body = Buffer.concat([cipher.update(JSON.stringify({email,link,deliveryEmail:recipient.deliveryEmail,
      studentId:recipient.studentId}), 'utf8'), cipher.final()]);
    insert.run(id, sub, kind, Buffer.concat([iv, cipher.getAuthTag(), body]), expiresAt, now);
  }

  function invalidate(sub, kind) {
    if (kind === undefined) removeSubject.run(sub);
    else if (validKind(kind)) removeKind.run(sub, kind);
  }

  function decode(row) {
    const encrypted = Buffer.from(row.ciphertext);
    const decipher = createDecipheriv('aes-256-gcm', key, encrypted.subarray(0,12));
    decipher.setAAD(context(row));
    decipher.setAuthTag(encrypted.subarray(12,28));
    return JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]).toString('utf8'));
  }

  async function deliverBatch() {
    const result = {sent:0, retried:0, discarded:0};
    const now = clock();
    result.discarded += Number(prune.run(now, maxAttempts, now).changes);
    for (let index = 0; index < batchLimit && !stopped; index++) {
      const current = clock();
      const owner = randomUUID();
      const row = claim.get(owner, current + leaseLifetime, current, current, maxAttempts, current);
      if (!row) break;
      let mail;
      let source;
      try {
        mail = decode(row);
        source = recipientSource({sub:row.subject,email:mail.email,kind:row.kind});
        if (!source || source.deliveryEmail !== (mail.deliveryEmail ?? mail.email) ||
          (source.studentId !== mail.studentId && !(source.legacyId && source.legacyId === mail.studentId)) ||
          !checkLink(issuer, row.kind, mail.link) || row.expires_at <= clock()) throw new Error('Invalid outbox record');
      } catch {
        finish.run(row.id, owner);
        result.discarded++;
        continue;
      }
      try {
        await transport.send(messageFor({from,...mail,...source,studentId:mail.studentId,id:row.id,kind:row.kind,loginUrl}));
      } catch (error) {
        const next = clock() + Math.min(60_000, 5_000 * 2 ** (row.attempts - 1));
        if (error?.permanent || row.attempts >= maxAttempts || next >= row.expires_at) {
          finish.run(row.id, owner);
          result.discarded++;
        } else {
          retry.run(next, row.id, owner);
          result.retried++;
        }
        continue;
      }
      finish.run(row.id, owner);
      result.sent++;
    }
    return result;
  }

  function dispatchDue() {
    if (stopped) return Promise.resolve({sent:0, retried:0, discarded:0});
    inFlight ??= deliverBatch().finally(() => { inFlight = undefined; });
    return inFlight;
  }

  function start({intervalMs = 1000, onError = () => {}} = {}) {
    if (stopped || timer || !Number.isSafeInteger(intervalMs) || intervalMs < 100 || intervalMs > 300_000 ||
      typeof onError !== 'function') throw new Error('Invalid outbox worker startup');
    const tick = () => void dispatchDue().catch(() => onError('CORE_EMAIL_OUTBOX_UNAVAILABLE'));
    timer = setInterval(tick, intervalMs);
    timer.unref();
    tick();
  }

  async function stop() {
    stopped = true;
    clearInterval(timer);
    try { await inFlight; }
    finally { key.fill(0); }
  }

  return {enqueue, invalidate, dispatchDue, start, stop, pendingCount:() => pending.get(clock()).total};
}
