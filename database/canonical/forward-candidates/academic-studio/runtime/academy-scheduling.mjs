import {randomBytes} from 'node:crypto';

const uuid = v => typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/i.test(v);
const stamp = v => typeof v === 'string' && Number.isFinite(Date.parse(v)) &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/.test(v);
const fields = (value, keys) => Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const range = (value, maxDays) => fields(value, ['from','until']) && stamp(value.from) &&
  stamp(value.until) && Date.parse(value.until) > Date.parse(value.from) &&
  Date.parse(value.until) - Date.parse(value.from) <= maxDays * 86_400_000;
const result = (status, body) => ({status, body});
const denied = () => result(403, {error: 'LESSON_ACCESS_DENIED'});
const conflict = () => result(409, {error: 'LESSON_CHANGE_REJECTED'});

export function academyRecordId() {
  const bytes = randomBytes(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  bytes[6] = (bytes[6] & 0x0f) | 0x70;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function meeting(v) {
  if (typeof v !== 'string' || v.length > 2048) return false;
  try {
    const url = new URL(v);
    return url.origin === 'https://meeting.tencent.com' && url.href === v &&
      !url.username && !url.password && !url.hash && /^\/[A-Za-z0-9]/.test(url.pathname);
  } catch {
    return false;
  }
}

const lesson = row => ({
  id: row.slot_id, startsAt: row.starts_at, endsAt: row.ends_at, timezone: row.timezone_name,
});

export const academySchedulingOperations = {
  '/api/academy/lessons/calendar': {
    method: 'GET',
    validate: p => range(p, 31),
    async execute(client, input, channel) {
      if (channel !== 'STAFF') return denied();
      const query = await client.query('SELECT * FROM learning.read_online_pilot_teacher_calendar($1,$2)', [
        input.from, input.until,
      ]);
      return result(200, {lessons: query.rows.map(row => ({...lesson(row), classId: row.class_id}))});
    },
  },
  '/api/academy/lessons/student-calendar': {
    method: 'GET',
    validate: p => range(p, 31),
    async execute(client, input, channel) {
      if (channel !== 'STUDENT') return denied();
      const query = await client.query('SELECT * FROM learning.read_online_pilot_student_calendar($1,$2)', [
        input.from, input.until,
      ]);
      return result(200, {lessons: query.rows.map(row => ({
        ...lesson(row), ...(row.course_title ? {courseTitle:row.course_title} : {}),
      }))});
    },
  },
  '/api/academy/lessons/availability': {
    method: 'POST',
    validate: p => range(p, 31) && Date.parse(p.until) - Date.parse(p.from) >= 60 * 60_000,
    execute: (client, p, channel) => change(client, channel,
      'SELECT learning.set_online_pilot_availability($1,$2,$3) AS ok',
      [academyRecordId(), p.from, p.until]),
  },
  '/api/academy/lessons/join': {
    method: 'GET',
    validate: p => fields(p, ['id']) && uuid(p.id),
    async execute(client, input, channel) {
      if (channel !== 'STUDENT' && channel !== 'FAMILY') return denied();
      const query = await client.query('SELECT * FROM learning.read_online_pilot_student_join($1)', [input.id]);
      const row = query.rows[0];
      return row?.join_eligible === true && meeting(row.meeting_url)
        ? result(200, {lesson: lesson(row), joinUrl: row.meeting_url})
        : denied();
    },
  },
  '/api/academy/lessons/create': {
    method: 'POST',
    validate: p => (fields(p, ['classId','startsAt','timezone','meetingUrl']) ||
      (fields(p, ['classId','startsAt','timezone','meetingUrl','durationMinutes']) && [60,90].includes(p.durationMinutes))) && uuid(p.classId) && stamp(p.startsAt) &&
      typeof p.timezone === 'string' && /^[A-Za-z_+0-9/-]{1,64}$/.test(p.timezone) && meeting(p.meetingUrl),
    async execute(client, input, channel) {
      if (channel !== 'STAFF') return denied();
      const id = academyRecordId();
      const query = await client.query(
        'SELECT learning.create_online_pilot_slot($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) AS ok',
        [id, input.classId, input.startsAt, input.timezone, input.meetingUrl,
          academyRecordId(), academyRecordId(), academyRecordId(), academyRecordId(), 'TEACHER_CREATED_ONLINE_LESSON', input.durationMinutes ?? 60],
      );
      return query.rows[0]?.ok === true ? result(201, {id}) : conflict();
    },
  },
  '/api/academy/lessons/reschedule': {
    method: 'POST',
    validate: p => fields(p, ['id','startsAt']) && uuid(p.id) && stamp(p.startsAt),
    execute: (client, p, channel) => change(client, channel,
      'SELECT learning.reschedule_online_pilot_slot($1,$2,$3) AS ok',
      [p.id, p.startsAt, 'TEACHER_RESCHEDULED_LESSON']),
  },
  '/api/academy/lessons/cancel': {
    method: 'POST',
    validate: p => fields(p, ['id']) && uuid(p.id),
    execute: (client, p, channel) => change(client, channel,
      'SELECT learning.cancel_online_pilot_slot($1,$2,$3) AS ok',
      [p.id, academyRecordId(), 'TEACHER_CANCELLED_LESSON']),
  },
  '/api/academy/lessons/complete': {
    method: 'POST',
    validate: p => fields(p, ['id','attendance']) && uuid(p.id) &&
      ['PRESENT','ABSENT','LATE','LEAVE'].includes(p.attendance),
    execute: (client, p, channel) => change(client, channel,
      'SELECT learning.complete_online_pilot_slot($1,$2,$3,$4) AS ok',
      [p.id, academyRecordId(), p.attendance, 'TEACHER_CONFIRMED_ATTENDANCE']),
  },
};

async function change(client, channel, sql, args) {
  if (channel !== 'STAFF') return denied();
  const query = await client.query(sql, args);
  return query.rows[0]?.ok === true ? result(200, {ok: true}) : conflict();
}
