import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {CAT4_LEVELS, CAT4_TYPES} from './bank.mjs';
import {Cat4PracticeError, openCat4Practice} from './practice.mjs';

const cohort = 'internal-uat';
const student = 'synthetic-student';
const zero = {started:0, completed:0, correct:0, total:0};

function bankFixture({label = 'Synthetic', approved = 20} = {}) {
  return {questions:CAT4_TYPES.flatMap(type => Array.from({length:25}, (_, index) => ({
    id:`${type}-${index + 1}`,
    type,
    level:CAT4_LEVELS[index % CAT4_LEVELS.length],
    prompt:`${label} ${type} ${index + 1}`,
    choices:['1', '2', '3', '4'],
    answer:'B',
    status:index < approved ? 'approved' : 'review',
  })))};
}

function memoryStore(context) {
  const store = openCat4Practice(':memory:');
  context.after(() => store.close());
  return store;
}

function expectError(action, code, status) {
  assert.throws(action, error => error instanceof Cat4PracticeError && error.code === code && error.status === status);
}

test('an empty bank fails closed and staging a valid bank does not activate it', context => {
  const store = memoryStore(context);
  assert.deepEqual(store.teacherSummary(cohort), {activeVersion:null, banks:[], outcomes:zero});
  expectError(() => store.createAttempt(cohort, student), 'CAT4_NOT_ACTIVE', 409);

  const bank = bankFixture();
  const metadata = store.install(bank);
  assert.match(metadata.version, /^[0-9a-f]{64}$/);
  assert.equal(metadata.ready, true);
  assert.deepEqual(metadata.counts.verbal, {approved:20, review:5});
  assert.equal(store.install({questions:[...bank.questions].reverse()}).version, metadata.version);
  assert.deepEqual(store.studentStatus(cohort), {activeVersion:null});
  expectError(() => store.createAttempt(cohort, student), 'CAT4_NOT_ACTIVE', 409);

  assert.deepEqual(store.activate(cohort, metadata.version), {version:metadata.version});
  assert.deepEqual(store.activate(cohort, metadata.version), {version:metadata.version});
  assert.deepEqual(store.studentStatus(cohort), {activeVersion:metadata.version});
  assert.deepEqual(store.studentStatus('other-cohort'), {activeVersion:null});
  const summary = store.teacherSummary(cohort);
  assert.equal(summary.banks.length, 1);
  assert.equal(summary.banks[0].heldQuestions.length, 20);
  assert.deepEqual(Object.keys(summary.banks[0].heldQuestions[0]), ['id', 'type', 'prompt']);
});

test('invalid bank rows fail validation and a held bank remains inactive', context => {
  const store = memoryStore(context);
  const invalid = [
    input => input.questions.pop(),
    input => { input.questions[0].id = input.questions[1].id; },
    input => { input.questions[0].type = 'spatial'; },
    input => { input.questions[0].level = 'D'; },
    input => { input.questions[0].choices = ['A', ' A ', 'B', 'C']; },
    input => { input.questions[0].answer = 'E'; },
    input => { input.questions[0].status = 'unrecognized'; },
    input => { input.questions[0].extra = 'unexpected'; },
  ];
  for (const change of invalid) {
    const input = bankFixture();
    change(input);
    expectError(() => store.install(input), 'CAT4_INVALID_BANK', 400);
  }
  const held = store.install(bankFixture({approved:1}));
  assert.equal(held.ready, false);
  expectError(() => store.activate(cohort, held.version), 'CAT4_INSUFFICIENT_APPROVED_QUESTIONS', 409);
  expectError(() => store.activate(cohort, '0'.repeat(64)), 'CAT4_BANK_NOT_FOUND', 404);
  assert.deepEqual(store.studentStatus(cohort), {activeVersion:null});
});

test('sampling balances available levels and prioritizes unseen items before reusing them', context => {
  const store = memoryStore(context);
  const bank = bankFixture({approved:4});
  const levels = new Map(bank.questions.map(({id, level}) => [id, level]));
  const {version} = store.install(bank);
  store.activate(cohort, version);

  const first = store.createAttempt(cohort, student);
  const initialCounts = CAT4_LEVELS.map(level => first.questions.filter(({id}) => levels.get(id) === level).length);
  assert.deepEqual(initialCounts.sort(), [2, 3, 3]);
  store.submitAttempt(cohort, student, first.attemptId, Object.fromEntries(first.questions.map(({id}) => [id, 'B'])));

  const second = store.createAttempt(cohort, student);
  assert.equal(new Set([...first.questions, ...second.questions].map(({id}) => id)).size, 16);
  store.submitAttempt(cohort, student, second.attemptId, Object.fromEntries(second.questions.map(({id}) => [id, 'B'])));

  const third = store.createAttempt(cohort, student);
  assert.equal(new Set(third.questions.map(({id}) => id)).size, 8);
  for (const type of CAT4_TYPES) assert.equal(third.questions.filter(question => question.type === type).length, 2);
});

test('a balanced attempt stays scoped and survives restart and bank switch', () => {
  const directory = mkdtempSync(join(tmpdir(), 'novahall-cat4-'));
  const filename = join(directory, 'practice.sqlite');
  let store = openCat4Practice(filename);
  try {
    const bank = bankFixture();
    const {version} = store.install(bank);
    store.activate(cohort, version);
    const pending = store.createAttempt(cohort, student);
    assert.equal(pending.status, 'pending');
    assert.equal(pending.version, version);
    assert.equal(pending.questions.length, 8);
    assert.equal(new Set(pending.questions.map(question => question.id)).size, 8);
    for (const type of CAT4_TYPES) assert.equal(pending.questions.filter(question => question.type === type).length, 2);
    for (const question of pending.questions) {
      assert.deepEqual(Object.keys(question), ['id', 'type', 'prompt', 'choices']);
      assert.equal(bank.questions.find(({id}) => id === question.id).status, 'approved');
    }
    assert.equal(Object.hasOwn(pending, 'results'), false);
    assert.deepEqual(store.createAttempt(cohort, student), pending);
    assert.deepEqual(store.teacherSummary(cohort).outcomes, {...zero, started:1});
    expectError(() => store.getAttempt(cohort, 'other-student', pending.attemptId), 'CAT4_ATTEMPT_NOT_FOUND', 404);
    expectError(() => store.submitAttempt('other-cohort', student, pending.attemptId, {}), 'CAT4_ATTEMPT_NOT_FOUND', 404);

    store.close();
    store = openCat4Practice(filename);
    assert.deepEqual(store.getAttempt(cohort, student, pending.attemptId), pending);
    assert.deepEqual(store.createAttempt(cohort, student), pending);
    expectError(() => store.submitAttempt(cohort, student, pending.attemptId, {}), 'CAT4_INVALID_ANSWERS', 400);
    const entries = pending.questions.map(({id}, index) => [id, index === 0 ? 'A' : 'B']);
    const choices = Object.fromEntries(entries);
    const completed = store.submitAttempt(cohort, student, pending.attemptId, choices);
    assert.equal(completed.status, 'completed');
    assert.equal(completed.score, 7);
    assert.equal(completed.total, 8);
    assert.deepEqual(completed.results[0], {id:pending.questions[0].id, selected:'A', correctAnswer:'B', correct:false});
    assert.deepEqual(store.getAttempt(cohort, student, pending.attemptId), completed);
    assert.deepEqual(store.submitAttempt(cohort, student, pending.attemptId, Object.fromEntries(entries.reverse())), completed);
    const changed = {...choices, [pending.questions[0].id]:'C'};
    expectError(() => store.submitAttempt(cohort, student, pending.attemptId, changed), 'CAT4_ATTEMPT_ALREADY_SUBMITTED', 409);
    assert.deepEqual(store.teacherSummary(cohort).outcomes, {started:1, completed:1, correct:7, total:8});
    assert.deepEqual(store.teacherSummary('other-cohort').outcomes, zero);

    const nextAttemptId = store.createAttempt(cohort, student).attemptId;
    assert.notEqual(nextAttemptId, pending.attemptId);
    const next = store.install(bankFixture({label:'Second revision'}));
    assert.notEqual(next.version, version);
    store.activate(cohort, next.version);
    assert.equal(store.createAttempt(cohort, student).version, next.version);
    assert.equal(store.getAttempt(cohort, student, nextAttemptId).version, version);
    assert.deepEqual(store.getAttempt(cohort, student, pending.attemptId), completed);
    assert.deepEqual(store.teacherSummary(cohort).outcomes, {...zero, started:1});
  } finally {
    store.close();
    for (const suffix of ['', '-shm', '-wal']) rmSync(filename + suffix, {force:true});
    rmdirSync(directory);
  }
});
