import {createHash} from 'node:crypto';

export const CAT4_TYPES = Object.freeze(['verbal', 'quantitative', 'nonverbal', 'spatial']);
export const CAT4_LEVELS = Object.freeze(['A', 'B', 'C']);
export const CHOICE_LABELS = Object.freeze(['A', 'B', 'C', 'D']);
export const QUESTIONS_PER_TYPE = 2;
const BANK_QUESTIONS_PER_TYPE = 25;
const ITEM_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,71}$/;
const ITEM_FIELDS = ['id', 'type', 'level', 'prompt', 'choices', 'answer', 'status'];

export class Cat4PracticeError extends Error {
  constructor(code, status, message = code) {
    super(message);
    this.name = 'Cat4PracticeError';
    this.code = code;
    this.status = status;
  }
}

export function isJsonObject(value) {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasFields(value, fields) {
  return isJsonObject(value) && Object.keys(value).length === fields.length &&
    fields.every(field => Object.hasOwn(value, field));
}

function cleanText(value, limit) {
  if (typeof value !== 'string' || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value)) {
    return '';
  }
  return value.trim();
}

function invalidBank(message) {
  return new Cat4PracticeError('CAT4_INVALID_BANK', 400, message);
}

export function validateCat4Bank(input) {
  if (!hasFields(input, ['questions']) || !Array.isArray(input.questions) ||
      input.questions.length !== CAT4_TYPES.length * BANK_QUESTIONS_PER_TYPE) {
    throw invalidBank('The bank must contain 100 questions.');
  }

  const counts = Object.fromEntries(CAT4_TYPES.map(type => [type, {approved:0, review:0}]));
  const ids = new Set();
  const questions = [];
  for (const [index, item] of input.questions.entries()) {
    if (!hasFields(item, ITEM_FIELDS) || typeof item.id !== 'string' || !ITEM_ID.test(item.id) ||
        ids.has(item.id) || !CAT4_TYPES.includes(item.type) || !CAT4_LEVELS.includes(item.level) ||
        !CHOICE_LABELS.includes(item.answer) || !['approved', 'review'].includes(item.status)) {
      throw invalidBank(`Invalid fields or duplicate question ID at row ${index + 1}.`);
    }

    const prompt = cleanText(item.prompt, 2000);
    const choices = Array.isArray(item.choices) ? Array.from(item.choices, value => cleanText(value, 500)) : [];
    if (!prompt || choices.length !== CHOICE_LABELS.length || choices.some(choice => !choice) ||
        new Set(choices).size !== choices.length) {
      throw invalidBank(`A question and four distinct choices are required at row ${index + 1}.`);
    }

    ids.add(item.id);
    counts[item.type][item.status]++;
    questions.push({id:item.id, type:item.type, level:item.level, prompt, choices, answer:item.answer, status:item.status});
  }

  const domains = Object.values(counts);
  if (domains.some(({approved, review}) => approved + review !== BANK_QUESTIONS_PER_TYPE)) {
    throw invalidBank('The bank must contain 25 questions in each of the four types.');
  }
  questions.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const content = JSON.stringify({questions});
  const version = createHash('sha256').update(content).digest('hex');
  const ready = domains.every(({approved}) => approved >= QUESTIONS_PER_TYPE);
  return {version, content, questions, counts, ready};
}
