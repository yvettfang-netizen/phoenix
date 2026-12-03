'use client';

import { useEffect, useRef, useState } from 'react';

type Locale = 'zh' | 'en';
type ApplicationEvent = { status: string; changedAt: string };
type Application = {
  id: string;
  institution: string;
  program: string;
  cycle: string;
  status: string;
  updatedAt: string;
  events: ApplicationEvent[];
};
type Page = { items: Application[]; nextBefore: string | null };
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const states: Record<string, [string, string]> = {
  DRAFT: ['准备中', 'In preparation'],
  READY: ['待递交', 'Ready to submit'],
  SUBMITTED: ['已递交', 'Submitted'],
  DECIDED: ['已出结果', 'Decision recorded'],
  WITHDRAWN: ['已撤回', 'Withdrawn'],
};

function isDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function isApplication(value: unknown): value is Application {
  if (!value || typeof value !== 'object') return false;
  const row = value as Application;
  return typeof row.id === 'string' && uuid.test(row.id) && typeof row.institution === 'string' &&
    typeof row.program === 'string' && typeof row.cycle === 'string' && Object.hasOwn(states, row.status) &&
    isDate(row.updatedAt) && Array.isArray(row.events) &&
    row.events.every((event) => event && Object.hasOwn(states, event.status) && isDate(event.changedAt));
}

export function StudentHubApplications({ locale, studentId }: { locale: Locale; studentId: string }) {
  const en = locale === 'en';
  const statusLabel = (status: string) => states[status][en ? 1 : 0];
  const dateLabel = (date: string) => new Date(date).toLocaleDateString(en ? 'en-GB' : 'zh-CN');
  const active = useRef<AbortController | null>(null);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => active.current?.abort(), []);

  async function read(before?: string) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/student-application-hub/students/' + studentId + '/applications' +
        (before ? '/' + before : ''), { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) setPage(null);
      if (!response.ok) throw new Error('Application history unavailable');
      const data: Page = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(data.items) || !data.items.every(isApplication) ||
          (data.nextBefore !== null && (typeof data.nextBefore !== 'string' || !uuid.test(data.nextBefore)))) {
        throw new Error('Invalid application history');
      }
      setPage((old) => before && old
        ? { ...data, items: [...old.items, ...data.items.filter((item) => !old.items.some((known) => known.id === item.id))] }
        : data);
    } catch {
      if (!controller.signal.aborted) setError(en ? 'Application history is unavailable.' : '当前无法读取申请记录。');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  function toggle() {
    if (open) {
      active.current?.abort();
      setOpen(false);
      setPage(null);
      setLoading(false);
      setError('');
      return;
    }
    setOpen(true);
    void read();
  }

  return (
    <section className="student-hub-panel" data-testid="student-hub-applications">
      <h2>{en ? 'Application history' : '历次申请记录'}</h2>
      <button className="student-hub-secondary" type="button" aria-expanded={open} onClick={toggle}>
        {open ? (en ? 'Hide application history' : '收起申请记录') : (en ? 'View application history' : '查看申请记录')}
      </button>
      {open && <>
        {loading && <p role="status">{en ? 'Loading…' : '读取中…'}</p>}
        {error && <p role="alert">{error}</p>}
        {page?.items.length === 0 && <p>{en ? 'There are no application records for this student.' : '该学生暂无申请记录。'}</p>}
        {!!page?.items.length && <ul className="student-hub-history-list" data-testid="student-hub-application-records">
          {page.items.map((item) => <li className="student-hub-snapshot" key={item.id}>
            <div><strong>{item.program}</strong><span>{item.institution} · {item.cycle}</span></div>
            <p>{statusLabel(item.status)} · <time dateTime={item.updatedAt}>{dateLabel(item.updatedAt)}</time></p>
            {item.events.length > 0 && <details>
              <summary>{en ? 'Status history' : '状态记录'}</summary>
              <ul>{item.events.map((event, index) => (
                <li key={event.changedAt + ':' + index}>{statusLabel(event.status)} · <time dateTime={event.changedAt}>{dateLabel(event.changedAt)}</time></li>
              ))}</ul>
            </details>}
          </li>)}
        </ul>}
        {page?.nextBefore && <button type="button" className="student-hub-secondary" disabled={loading}
          onClick={() => void read(page.nextBefore ?? undefined)}>{en ? 'Load older applications' : '加载更早申请'}</button>}
        {error && !page && <button type="button" className="student-hub-secondary" onClick={() => void read()}>
          {en ? 'Retry' : '重试'}
        </button>}
      </>}
    </section>
  );
}
