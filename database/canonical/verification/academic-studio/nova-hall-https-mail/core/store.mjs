import {
  createHash, randomBytes, randomUUID, scrypt, timingSafeEqual,
} from 'node:crypto';
import {closeSync, lstatSync, mkdirSync, openSync, realpathSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {promisify} from 'node:util';
import {normalizeMailAddress} from '../mail/mail-address.mjs';

const derive = promisify(scrypt);
const minute = 60_000;
const invitationLifetime = 30 * minute;
const registrationResendDelay = minute;
const resetLifetime = 15 * minute;
const requestLifetime = 5 * minute;
const codeLifetime = 60_000;
const sessionLifetime = 60 * minute;
const scryptProfile = {N: 2 ** 17, r: 8, p: 1, maxmem: 160 * 1024 * 1024};
const fixtureDomain = /\.(?:invalid|test)$/;
const reservedRegistrationDomain = /(?:^|\.)(?:invalid|test|example|localhost|local|internal)$|(?:^|\.)example\.(?:com|net|org)$/;
export const opaqueFormat = /^[A-Za-z0-9_-]{43}$/;
export const newPasswordMinLength = 8;
export const newPasswordMaxLength = 16;
const passwordBlocklist = new Set([
  'password', 'password1', 'passwordpassword', '12345678', '123456789', '1234567890',
  '123456789012345', 'qwerty123', 'letmeinletmein1',
]);
const subjectPattern = /^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
const studentIdPattern = /^NH-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/i;
const assignedStudentIdPattern = /^NH[0-9]{2}-(?!00000)[0-9]{5}$/i;
const opaque = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
const dummySalt = randomBytes(16);
const dummyPasswordHash = randomBytes(32);

const schema = [
  'CREATE TABLE IF NOT EXISTS accounts (sub TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL,',
  ' status TEXT NOT NULL CHECK(status IN (\'INVITED\',\'ACTIVE\',\'REVOKED\')), salt TEXT, hash TEXT, revision INTEGER NOT NULL DEFAULT 0) STRICT;',
  'CREATE TABLE IF NOT EXISTS account_registrations (sub TEXT PRIMARY KEY REFERENCES accounts(sub),',
  ' email TEXT NOT NULL, registered_at INTEGER NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS student_identifiers (sub TEXT PRIMARY KEY, student_id TEXT UNIQUE NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS links (hash TEXT PRIMARY KEY, sub TEXT NOT NULL REFERENCES accounts(sub),',
  ' kind TEXT NOT NULL CHECK(kind IN (\'activate\',\'reset\')), expires INTEGER NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS requests (hash TEXT PRIMARY KEY, binding TEXT NOT NULL, expires INTEGER NOT NULL,',
  ' state TEXT NOT NULL, nonce TEXT NOT NULL, challenge TEXT NOT NULL, redirect TEXT NOT NULL, client TEXT NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS codes (hash TEXT PRIMARY KEY, sub TEXT NOT NULL REFERENCES accounts(sub), revision INTEGER NOT NULL,',
  ' expires INTEGER NOT NULL, nonce TEXT NOT NULL, challenge TEXT NOT NULL, redirect TEXT NOT NULL, client TEXT NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, sid TEXT UNIQUE NOT NULL, sub TEXT NOT NULL REFERENCES accounts(sub),',
  ' revision INTEGER NOT NULL, client TEXT NOT NULL, expires INTEGER NOT NULL, revoked INTEGER) STRICT;',
  'CREATE INDEX IF NOT EXISTS sessions_by_subject ON sessions(sub);',
  'CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, used INTEGER NOT NULL, until_at INTEGER NOT NULL) STRICT;',
  'CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, occurred INTEGER NOT NULL,',
  ' action TEXT NOT NULL, subject TEXT) STRICT;',
].join('\n');

export function normalizeEmail(email) {
  return typeof email === 'string' ? normalizeMailAddress(email.trim()) : null;
}

export function normalizeStudentId(value) {
  if (typeof value !== 'string' || value.length > 32) return null;
  const candidate = value.trim();
  return studentIdPattern.test(candidate) || assignedStudentIdPattern.test(candidate) ? candidate.toUpperCase() : null;
}

export function registrationAddress(email, mode) {
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  if (mode === 'local-test') return fixtureDomain.test(normalized) ? normalized : null;
  const domain = normalized.slice(normalized.indexOf('@') + 1);
  return mode === 'private-staging' && !reservedRegistrationDomain.test(domain) ? normalized : null;
}

export const signInEmailBudgetKey = email => 'sign-in-email:' + (normalizeEmail(email) ?? '');

export function approveRecipients(recipients, mode) {
  if (!Array.isArray(recipients) || recipients.length === 0) throw new Error('an approved mail roster is required');
  const byEmail = new Map();
  const bySubject = new Map();
  const byStudentId = new Map();
  const students = new Set();
  for (const entry of recipients) {
    const email = normalizeEmail(entry?.email);
    const sub = entry?.sub;
    const deliveryEmail = entry?.deliveryEmail;
    const studentId = entry?.studentId;
    const validDelivery = deliveryEmail === undefined || (typeof deliveryEmail === 'string' &&
      normalizeEmail(deliveryEmail) === deliveryEmail && (mode === 'local-test') === fixtureDomain.test(deliveryEmail));
    const validStudent = studentId === undefined || (studentId === normalizeStudentId(studentId) &&
      studentIdPattern.test(studentId) && !byStudentId.has(studentId));
    const student = entry?.student === true || studentId !== undefined;
    if (entry?.email !== email || !email || typeof sub !== 'string' || !subjectPattern.test(sub) ||
        byEmail.has(email) || bySubject.has(sub) || (mode === 'local-test') !== fixtureDomain.test(email) ||
        !validDelivery || !validStudent || (entry?.student !== undefined && entry.student !== true) ||
        (student && (deliveryEmail === undefined || deliveryEmail === email))) {
      throw new Error('invalid or duplicate approved mail identity');
    }
    byEmail.set(email, sub);
    bySubject.set(sub, email);
    if (studentId !== undefined) byStudentId.set(studentId, sub);
    if (student) students.add(sub);
  }
  return {byEmail, bySubject, byStudentId, students};
}

export function validNewPassword(password) {
  if (typeof password !== 'string' || password.length > 128 || /[\u0000-\u001f\u007f]/u.test(password)) return false;
  const normalized = password.normalize('NFC');
  const length = Array.from(normalized).length;
  return length >= newPasswordMinLength && length <= newPasswordMaxLength &&
    !passwordBlocklist.has(normalized.toLowerCase());
}

function passwordMaterial(password) {
  return password.normalize('NFC');
}

async function passwordHash(password, salt) {
  return derive(passwordMaterial(password), salt, 32, scryptProfile);
}

export function ensurePrivateDirectory(directory) {
  mkdirSync(directory, {recursive:true, mode:0o700});
  const layout = lstatSync(directory);
  if (!layout.isDirectory() || layout.isSymbolicLink() || (process.platform !== 'win32' && (layout.mode & 0o077))) {
    throw new Error('Core state must be a private directory');
  }
  return realpathSync(directory);
}

export function openBrokerStore({directory, issuer, clock = Date.now, approved, mailFactory, mode = 'private-staging'}) {
  if (!['local-test','private-staging'].includes(mode)) throw new Error('invalid Core registration mode');
  const storePath = join(ensurePrivateDirectory(directory), 'core-https.sqlite');
  try { closeSync(openSync(storePath, 'wx', 0o600)); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const databaseFile = lstatSync(storePath);
  if (!databaseFile.isFile() || databaseFile.isSymbolicLink() ||
      (process.platform !== 'win32' && (databaseFile.mode & 0o077))) throw new Error('Core database must be private');
  const db = new DatabaseSync(storePath, {
    enableForeignKeyConstraints:true,
  });
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const get = (sql, ...args) => db.prepare(sql).get(...args);

  function isRegistered(account) {
    if (!account || registrationAddress(account.email, mode) !== account.email) return false;
    return Boolean(get('SELECT sub FROM account_registrations WHERE sub=? AND email=?',account.sub,account.email));
  }

  function eligibleAccount(account) {
    return Boolean(account && (approved.bySubject.get(account.sub) === account.email || isRegistered(account)));
  }

  function approvedStudent(studentId) {
    const id = normalizeStudentId(studentId);
    const sub = approved.byStudentId.get(id) ?? (id && get('SELECT sub FROM student_identifiers WHERE student_id=?',id)?.sub);
    if (!approved.students?.has(sub)) return null;
    const email = approved.bySubject.get(sub);
    return email ? {sub,email} : null;
  }

  function assignedStudentId(sub) {
    return approved.students?.has(sub) ? get('SELECT student_id FROM student_identifiers WHERE sub=?',sub)?.student_id : undefined;
  }

  function allocateStudentIds() {
    const prefix = 'NH'+String(new Date(clock()).getUTCFullYear()).slice(-2)+'-';
    const last = get('SELECT MAX(student_id) AS id FROM student_identifiers WHERE student_id GLOB ?',prefix+'*').id;
    let next = last ? Number(last.slice(prefix.length))+1 : 1;
    for (const sub of approved.students ?? []) {
      if (assignedStudentId(sub)) continue;
      if (next > 99999) throw new Error('Nova Hall student identifier range exhausted');
      run('INSERT INTO student_identifiers(sub,student_id) VALUES(?,?)',sub,prefix+String(next++).padStart(5,'0'));
    }
  }

  function allowRegisteredRecipient(recipient) {
    const kind = recipient?.kind;
    if (!['activate','reset'].includes(kind) || typeof recipient.sub !== 'string' ||
        typeof recipient.email !== 'string') return false;
    const status = kind === 'activate' ? 'INVITED' : 'ACTIVE';
    const account = get('SELECT sub,email FROM accounts WHERE sub=? AND email=? AND status=?',
      recipient.sub,recipient.email,status);
    return isRegistered(account);
  }

  let mail;
  try {
    db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL; PRAGMA trusted_schema=OFF;');
    db.exec(schema);
    atomic(allocateStudentIds);
    mail = mailFactory({db, issuer, clock, allowRegisteredRecipient, assignedStudentId});
    if (!['enqueue','invalidate','stop','dispatchDue','start'].every(method => typeof mail?.[method] === 'function')) {
      throw new Error('Core mail outbox interface is required');
    }
  } catch (error) {
    db.close();
    throw error;
  }
  let hashing = 0;
  let mutatedAt = 0;

  const note = (action, subject = null) =>
    run('INSERT INTO audit(occurred, action, subject) VALUES(?,?,?)', clock(), action, subject);
  function atomic(work) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function purge() {
    const now = clock();
    if (now < mutatedAt + minute) return;
    mutatedAt = now;
    run('DELETE FROM limits WHERE until_at <= ?', now);
    run('DELETE FROM requests WHERE expires <= ?', now);
    run('DELETE FROM codes WHERE expires <= ?', now);
    run('DELETE FROM links WHERE expires <= ?', now);
    run('DELETE FROM sessions WHERE expires <= ?', now);
  }
  function recordBudget(key, limit, interval) {
    return budgetRetrySeconds(key, limit, interval) === 0;
  }
  function budgetRetrySeconds(key, limit, interval) {
    return atomic(() => {
      const now = clock();
      const keyHash = digest(key);
      const row = get('SELECT used, until_at FROM limits WHERE key=?', keyHash);
      if (row && row.until_at > now) {
        if (row.used >= limit) return Math.ceil((row.until_at - now) / 1000);
        run('UPDATE limits SET used=used+1 WHERE key=?', keyHash);
      } else {
        run('INSERT INTO limits(key,used,until_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET used=1,until_at=excluded.until_at',
          keyHash, now + interval);
      }
      return 0;
    });
  }
  async function hashBounded(password, salt) {
    if (hashing >= 2) return null;
    hashing++;
    try { return await passwordHash(password, salt); }
    finally { hashing--; }
  }
  function issueLink(account, kind) {
    const token = opaque();
    const expires = clock() + (kind === 'activate' ? invitationLifetime : resetLifetime);
    run('DELETE FROM links WHERE sub=? AND kind=?', account.sub, kind);
    mail.invalidate(account.sub, kind);
    run('INSERT INTO links(hash,sub,kind,expires) VALUES(?,?,?,?)', digest(token), account.sub, kind, expires);
    const url = new URL(issuer + '/' + kind);
    url.searchParams.set('token', token);
    mail.enqueue({sub:account.sub, email:account.email, kind, link:url.href, expiresAt:expires});
    note(kind + '_link_issued', account.sub);
  }

  function requestResetFor(email, expectedSubject) {
    if (!email) return;
    atomic(() => {
      const account = get('SELECT sub,email FROM accounts WHERE email=? AND status=\'ACTIVE\'',email);
      if (eligibleAccount(account) && (expectedSubject === undefined || account.sub === expectedSubject)) {
        issueLink(account, 'reset');
      }
    });
  }
  function findLink(kind, token) {
    if (!opaqueFormat.test(token ?? '') || !['activate','reset'].includes(kind)) return null;
    const status = kind === 'activate' ? 'INVITED' : 'ACTIVE';
    const account = get('SELECT links.sub, accounts.email FROM links JOIN accounts USING(sub) WHERE links.hash=? AND links.kind=? AND links.expires>? AND accounts.status=?',
      digest(token), kind, clock(), status);
    return eligibleAccount(account) ? account : null;
  }

  try {
    atomic(() => {
      const now = clock();
      for (const account of db.prepare('SELECT sub,email FROM accounts').all()) {
        if (eligibleAccount(account)) continue;
        run('DELETE FROM links WHERE sub=?', account.sub);
        run('DELETE FROM codes WHERE sub=?', account.sub);
        mail.invalidate(account.sub);
        run('UPDATE sessions SET revoked=? WHERE sub=? AND revoked IS NULL', now, account.sub);
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }

  return {
    mail,
    assignedStudentId,
    invite({email, sub}) {
      const normalized = normalizeEmail(email);
      if (!normalized || approved.bySubject.get(sub) !== normalized) throw new Error('identity is absent from the approved roster');
      purge();
      return atomic(() => {
        const account = get('SELECT sub,email,status FROM accounts WHERE sub=? OR email=?', sub, normalized);
        if (account && (account.sub !== sub || account.email !== normalized || account.status !== 'INVITED')) {
          throw new Error('invitation cannot change identity or reset an active account');
        }
        if (!account) run('INSERT INTO accounts(sub,email,status) VALUES(?,?,\'INVITED\')', sub, normalized);
        issueLink({sub, email:normalized}, 'activate');
        return {sub, email:normalized};
      });
    },
    requestRegistration(email) {
      const normalized = registrationAddress(email, mode);
      if (!normalized || approved.byEmail.has(normalized)) return;
      atomic(() => {
        const account = get('SELECT sub,email,status FROM accounts WHERE email=?',normalized);
        if (account) {
          if (account.status !== 'INVITED' || !isRegistered(account)) return;
          const pending = get('SELECT expires FROM links WHERE sub=? AND kind=\'activate\'',account.sub);
          if (pending && pending.expires > clock() + invitationLifetime - registrationResendDelay) return;
          issueLink(account, 'activate');
        } else {
          const sub = 'registration-' + randomUUID();
          run('INSERT INTO accounts(sub,email,status) VALUES(?,?,\'INVITED\')',sub,normalized);
          run('INSERT INTO account_registrations(sub,email,registered_at) VALUES(?,?,?)',sub,normalized,clock());
          issueLink({sub,email:normalized}, 'activate');
        }
      });
    },
    requestReset(email) {
      requestResetFor(normalizeEmail(email));
    },
    requestStudentReset(studentId) {
      const student = approvedStudent(studentId);
      if (student) requestResetFor(student.email,student.sub);
    },
    studentSignInBudgetKey(studentId) {
      const student = approvedStudent(studentId);
      return student ? signInEmailBudgetKey(student.email) : 'sign-in-student:' + (normalizeStudentId(studentId) ?? '');
    },
    studentResetBudgetKey(studentId) {
      const student = approvedStudent(studentId);
      return student ? 'reset-email:' + student.email : 'reset-student:' + (normalizeStudentId(studentId) ?? '');
    },
    linkIsActive(kind, token) {
      return Boolean(findLink(kind, token));
    },
    async setPassword(kind, token, password) {
      if (!validNewPassword(password) || !findLink(kind, token)) return false;
      const salt = randomBytes(16);
      const hash = await hashBounded(password, salt);
      if (!hash) return false;
      return atomic(() => {
        const active = findLink(kind, token);
        if (!active) return false;
        run('UPDATE accounts SET status=\'ACTIVE\',salt=?,hash=?,revision=revision+1 WHERE sub=?',
          salt.toString('base64url'), hash.toString('base64url'), active.sub);
        run('DELETE FROM links WHERE sub=?', active.sub);
        mail.invalidate(active.sub);
        run('DELETE FROM codes WHERE sub=?', active.sub);
        run('UPDATE sessions SET revoked=? WHERE sub=? AND revoked IS NULL', clock(), active.sub);
        note(kind === 'activate' ? 'account_activated' : 'password_reset', active.sub);
        return true;
      });
    },
    beginAuthorization(input) {
      purge();
      const request = opaque();
      const binding = opaque();
      run('INSERT INTO requests(hash,binding,expires,state,nonce,challenge,redirect,client) VALUES(?,?,?,?,?,?,?,?)',
        digest(request), digest(binding), clock() + requestLifetime, input.state, input.nonce,
        input.challenge, input.redirect, input.client);
      return {request,binding};
    },
    async signIn({request,binding,email,studentId,password}) {
      if (!opaqueFormat.test(request ?? '') || !opaqueFormat.test(binding ?? '') ||
          typeof password !== 'string' || password.length > 256) return null;
      const auth = get('SELECT * FROM requests WHERE hash=? AND binding=? AND expires>?',
        digest(request), digest(binding), clock());
      if (!auth) return null;
      const student = studentId !== undefined && email === undefined ? approvedStudent(studentId) : null;
      const address = studentId === undefined ? normalizeEmail(email) : student?.email ?? null;
      const matching = get('SELECT * FROM accounts WHERE email=? AND status=\'ACTIVE\'',address);
      const approvedSubject = studentId === undefined || matching?.sub === student?.sub;
      const account = approvedSubject && eligibleAccount(matching) ? matching : null;
      const salt = account ? Buffer.from(account.salt,'base64url') : dummySalt;
      const expected = account ? Buffer.from(account.hash,'base64url') : dummyPasswordHash;
      const hash = await hashBounded(password,salt);
      if (!hash || !timingSafeEqual(hash, expected) || !account) return null;
      return atomic(() => {
        const fresh = get('SELECT sub,email FROM accounts WHERE sub=? AND status=\'ACTIVE\' AND revision=?', account.sub, account.revision);
        if (!eligibleAccount(fresh)) return null;
        const erased = run('DELETE FROM requests WHERE hash=? AND binding=? AND expires>?',
          digest(request),digest(binding),clock());
        if (erased.changes !== 1) return null;
        const code = opaque();
        run('INSERT INTO codes(hash,sub,revision,expires,nonce,challenge,redirect,client) VALUES(?,?,?,?,?,?,?,?)',
          digest(code),account.sub,account.revision,clock()+codeLifetime,auth.nonce,auth.challenge,auth.redirect,auth.client);
        run('DELETE FROM limits WHERE key=?', digest(signInEmailBudgetKey(account.email)));
        note('sign_in',account.sub);
        return {code,state:auth.state,redirect:auth.redirect};
      });
    },
    redeem({code, verifier, redirect, client}) {
      if (!opaqueFormat.test(code ?? '') || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier ?? '')) return null;
      return atomic(() => {
        const auth = get('SELECT codes.*,accounts.email FROM codes JOIN accounts USING(sub) WHERE codes.hash=? AND codes.expires>? AND codes.client=? AND codes.redirect=? AND codes.revision=accounts.revision AND accounts.status=\'ACTIVE\'',
          digest(code), clock(), client, redirect);
        if (!eligibleAccount(auth) || digest(verifier) !== auth.challenge) return null;
        run('DELETE FROM codes WHERE hash=?', auth.hash);
        const accessToken = opaque();
        const sid = randomUUID();
        const now = clock();
        const exp = Math.floor((now + sessionLifetime) / 1000);
        run('INSERT INTO sessions(hash,sid,sub,revision,client,expires) VALUES(?,?,?,?,?,?)',
          digest(accessToken),sid,auth.sub,auth.revision,client,exp*1000);
        note('session_created',auth.sub);
        return {accessToken,sid,sub:auth.sub,nonce:auth.nonce,iat:Math.floor(now/1000),exp};
      });
    },
    session(client, token) {
      if (!opaqueFormat.test(token ?? '')) return {active:false};
      const row = get('SELECT sessions.sid, sessions.sub, sessions.expires, accounts.email FROM sessions JOIN accounts USING(sub) WHERE sessions.hash=? AND sessions.client=? AND sessions.expires>? AND sessions.revoked IS NULL AND sessions.revision=accounts.revision AND accounts.status=\'ACTIVE\'',
        digest(token),client,clock());
      return eligibleAccount(row)
        ? {active:true,sub:row.sub,sid:row.sid,exp:Math.floor(row.expires/1000)} : {active:false};
    },
    revoke(client, token) {
      if (!opaqueFormat.test(token ?? '')) return;
      atomic(() => {
        const row = get('SELECT sub FROM sessions WHERE client=? AND hash=? AND revoked IS NULL',client,digest(token));
        if (!row) return;
        run('UPDATE sessions SET revoked=? WHERE client=? AND hash=?',clock(),client,digest(token));
        note('session_revoked',row.sub);
      });
    },
    recordBudget,
    budgetRetrySeconds,
    async close() {
      try { await mail.stop(); }
      finally { db.close(); }
    },
  };
}
