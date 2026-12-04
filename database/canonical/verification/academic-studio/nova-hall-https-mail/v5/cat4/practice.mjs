import {randomInt, randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {
  CAT4_LEVELS, CAT4_TYPES, CHOICE_LABELS, QUESTIONS_PER_TYPE, Cat4PracticeError, isJsonObject, validateCat4Bank,
} from './bank.mjs';

export {Cat4PracticeError};

const SCOPE_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/;
const VERSION = /^[0-9a-f]{64}$/;
const ATTEMPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function requireId(value, pattern, code) {
  if (typeof value !== 'string' || !pattern.test(value)) throw new Cat4PracticeError(code, 400);
}

function shuffled(items) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const swap = randomInt(index + 1);
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function chooseQuestions(questions, seen) {
  const pools = new Map(CAT4_TYPES.map(type => [type,
    shuffled(questions.filter(question => question.type === type && question.status === 'approved')),
  ]));
  const levelCounts = Object.fromEntries(CAT4_LEVELS.map(level => [level, 0]));
  const selections = [];
  for (let pick = 0; pick < QUESTIONS_PER_TYPE; pick++) {
    for (const type of shuffled(CAT4_TYPES)) {
      const pool = pools.get(type);
      const selected = pool.reduce((best, candidate) => {
        const freshness = Number(seen.has(candidate.id)) - Number(seen.has(best.id));
        const levelBalance = levelCounts[candidate.level] - levelCounts[best.level];
        return (freshness || levelBalance) < 0 ? candidate : best;
      });
      pool.splice(pool.indexOf(selected), 1);
      levelCounts[selected.level]++;
      selections.push(selected.id);
    }
  }
  return shuffled(selections);
}

function bankSummary({version, counts, ready}) {
  return {version, counts, ready};
}

function readBank(row) {
  const bank = validateCat4Bank(JSON.parse(row.content));
  if (bank.version !== row.version) throw new Error('CAT4 bank integrity check failed');
  return bank;
}

function findQuestions(attempt, bank) {
  const questions = new Map(bank.questions.map(question => [question.id, question]));
  return JSON.parse(attempt.question_ids).map(id => {
    const question = questions.get(id);
    if (!question || question.status !== 'approved') throw new Error('CAT4 attempt integrity check failed');
    return question;
  });
}

function formatAttempt(attempt, bank) {
  const questions = findQuestions(attempt, bank);
  const view = {
    attemptId:attempt.id, version:bank.version,
    status:attempt.submitted_at === null ? 'pending' : 'completed',
    questions:questions.map(({id, type, prompt, choices}) => ({id, type, prompt, choices})),
  };
  if (attempt.submitted_at === null) return view;

  const selections = JSON.parse(attempt.answer_choices);
  const results = questions.map(({id, answer}, index) => ({
    id, selected:selections[index], correctAnswer:answer, correct:selections[index] === answer,
  }));
  return {...view, score:attempt.score, total:questions.length, results};
}

export function openCat4Practice(databasePath) {
  const db = new DatabaseSync(databasePath, {enableForeignKeyConstraints:true});
  try {
    db.exec(`
      PRAGMA busy_timeout=2000;
      PRAGMA journal_mode=WAL;
      PRAGMA trusted_schema=OFF;
      CREATE TABLE IF NOT EXISTS cat4_bank (
        version TEXT PRIMARY KEY,
        content TEXT NOT NULL,
        installed_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS cat4_active_bank (
        cohort_id TEXT PRIMARY KEY,
        version TEXT NOT NULL REFERENCES cat4_bank(version)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS cat4_attempt (
        id TEXT PRIMARY KEY,
        cohort_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        version TEXT NOT NULL REFERENCES cat4_bank(version),
        question_ids TEXT NOT NULL,
        answer_choices TEXT,
        score INTEGER,
        submitted_at TEXT,
        CHECK ((answer_choices IS NULL AND score IS NULL AND submitted_at IS NULL) OR
          (answer_choices IS NOT NULL AND score IS NOT NULL AND submitted_at IS NOT NULL))
      ) STRICT;
      CREATE UNIQUE INDEX IF NOT EXISTS cat4_pending_attempt
        ON cat4_attempt(cohort_id, student_id, version) WHERE submitted_at IS NULL;
      CREATE INDEX IF NOT EXISTS cat4_cohort_attempts ON cat4_attempt(cohort_id, version);
      CREATE INDEX IF NOT EXISTS cat4_student_attempts ON cat4_attempt(cohort_id, student_id, version);
    `);

    const getBank = db.prepare('SELECT version, content FROM cat4_bank WHERE version = ?');
    const getActive = db.prepare('SELECT version FROM cat4_active_bank WHERE cohort_id = ?');
    const selectAttempt = db.prepare('SELECT * FROM cat4_attempt WHERE cohort_id = ? AND student_id = ? AND id = ?');
    const selectPending = db.prepare(`SELECT * FROM cat4_attempt
      WHERE cohort_id = ? AND student_id = ? AND version = ? AND submitted_at IS NULL`);
    const selectSeen = db.prepare(`SELECT DISTINCT questions.value AS id FROM cat4_attempt AS attempt
      CROSS JOIN json_each(attempt.question_ids) AS questions
      WHERE attempt.cohort_id = ? AND attempt.student_id = ? AND attempt.version = ?`);
    const insertAttempt = db.prepare(`INSERT INTO cat4_attempt (id, cohort_id, student_id, version, question_ids)
      VALUES (?, ?, ?, ?, ?)`);
    const completeAttempt = db.prepare(`UPDATE cat4_attempt SET answer_choices = ?, score = ?, submitted_at = ?
      WHERE cohort_id = ? AND student_id = ? AND id = ? AND submitted_at IS NULL`);
    const insertBank = db.prepare(`INSERT INTO cat4_bank (version, content, installed_at) VALUES (?, ?, ?)
      ON CONFLICT(version) DO NOTHING`);
    const activateBank = db.prepare(`INSERT INTO cat4_active_bank (cohort_id, version) VALUES (?, ?)
      ON CONFLICT(cohort_id) DO UPDATE SET version = excluded.version WHERE version <> excluded.version`);
    const allBanks = db.prepare('SELECT version, content FROM cat4_bank ORDER BY installed_at DESC, version');
    const countOutcomes = db.prepare(`SELECT count(*) AS started, count(submitted_at) AS completed,
        coalesce(sum(score), 0) AS correct,
        coalesce(sum(CASE WHEN submitted_at IS NOT NULL THEN json_array_length(question_ids) ELSE 0 END), 0) AS total
      FROM cat4_attempt WHERE cohort_id = ? AND version = ?`);

    function transaction(work) {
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

    function bankForVersion(version) {
      const row = getBank.get(version);
      if (!row) throw new Cat4PracticeError('CAT4_BANK_NOT_FOUND', 404);
      return readBank(row);
    }

    function scopedAttempt(cohortId, studentId, attemptId) {
      requireId(cohortId, SCOPE_ID, 'CAT4_INVALID_COHORT');
      requireId(studentId, SCOPE_ID, 'CAT4_INVALID_STUDENT');
      requireId(attemptId, ATTEMPT_ID, 'CAT4_INVALID_ATTEMPT');
      const attempt = selectAttempt.get(cohortId, studentId, attemptId);
      if (!attempt) throw new Cat4PracticeError('CAT4_ATTEMPT_NOT_FOUND', 404);
      return attempt;
    }

    return {
      install(input) {
        const bank = validateCat4Bank(input);
        insertBank.run(bank.version, bank.content, new Date().toISOString());
        return bankSummary(bankForVersion(bank.version));
      },

      activate(cohortId, version) {
        requireId(cohortId, SCOPE_ID, 'CAT4_INVALID_COHORT');
        requireId(version, VERSION, 'CAT4_INVALID_VERSION');
        const bank = bankForVersion(version);
        if (!bank.ready) throw new Cat4PracticeError('CAT4_INSUFFICIENT_APPROVED_QUESTIONS', 409);
        activateBank.run(cohortId, version);
        return {version};
      },

      studentStatus(cohortId) {
        requireId(cohortId, SCOPE_ID, 'CAT4_INVALID_COHORT');
        return {activeVersion:getActive.get(cohortId)?.version ?? null};
      },

      teacherSummary(cohortId) {
        requireId(cohortId, SCOPE_ID, 'CAT4_INVALID_COHORT');
        const activeVersion = getActive.get(cohortId)?.version ?? null;
        const outcomes = countOutcomes.get(cohortId, activeVersion);
        const banks = allBanks.all().map(row => {
          const bank = readBank(row);
          const heldQuestions = bank.questions.filter(({status}) => status === 'review')
            .map(({id, type, prompt}) => ({id, type, prompt}));
          return {...bankSummary(bank), heldQuestions};
        });
        return {activeVersion, banks, outcomes:{...outcomes}};
      },

      createAttempt(cohortId, studentId) {
        requireId(cohortId, SCOPE_ID, 'CAT4_INVALID_COHORT');
        requireId(studentId, SCOPE_ID, 'CAT4_INVALID_STUDENT');
        return transaction(() => {
          const activeVersion = getActive.get(cohortId)?.version;
          if (!activeVersion) throw new Cat4PracticeError('CAT4_NOT_ACTIVE', 409);
          const bank = bankForVersion(activeVersion);
          if (!bank.ready) throw new Cat4PracticeError('CAT4_INSUFFICIENT_APPROVED_QUESTIONS', 409);
          const existing = selectPending.get(cohortId, studentId, bank.version);
          if (existing) return formatAttempt(existing, bank);

          const attemptId = randomUUID();
          const seen = new Set(selectSeen.all(cohortId, studentId, bank.version).map(({id}) => id));
          const questionIds = chooseQuestions(bank.questions, seen);
          insertAttempt.run(attemptId, cohortId, studentId, bank.version, JSON.stringify(questionIds));
          return formatAttempt(selectAttempt.get(cohortId, studentId, attemptId), bank);
        });
      },

      getAttempt(cohortId, studentId, attemptId) {
        const attempt = scopedAttempt(cohortId, studentId, attemptId);
        return formatAttempt(attempt, bankForVersion(attempt.version));
      },

      submitAttempt(cohortId, studentId, attemptId, answers) {
        return transaction(() => {
          const attempt = scopedAttempt(cohortId, studentId, attemptId);
          const bank = bankForVersion(attempt.version);
          const questions = findQuestions(attempt, bank);
          if (!isJsonObject(answers) || Object.keys(answers).length !== questions.length ||
              questions.some(({id}) => !Object.hasOwn(answers, id) || !CHOICE_LABELS.includes(answers[id]))) {
            throw new Cat4PracticeError('CAT4_INVALID_ANSWERS', 400);
          }
          const serialized = JSON.stringify(questions.map(({id}) => answers[id]));
          if (attempt.submitted_at !== null) {
            if (serialized !== attempt.answer_choices) throw new Cat4PracticeError('CAT4_ATTEMPT_ALREADY_SUBMITTED', 409);
            return formatAttempt(attempt, bank);
          }

          const score = questions.filter(({id, answer}) => answers[id] === answer).length;
          completeAttempt.run(serialized, score, new Date().toISOString(), cohortId, studentId, attemptId);
          return formatAttempt(selectAttempt.get(cohortId, studentId, attemptId), bank);
        });
      },

      close() {
        db.close();
      },
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
