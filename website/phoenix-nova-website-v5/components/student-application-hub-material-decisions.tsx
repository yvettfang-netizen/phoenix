'use client';

import { useEffect, useRef, useState } from 'react';

type Locale = 'zh' | 'en';
type Material = { versionId: string; label: string };
type Decision = { versionId: string; status: string; note: string | null; reviewedAt: string | null };
type Props = {
  locale: Locale;
  snapshotPath: string;
  materials: Material[];
  onScopeLost: () => void;
};

const statuses: Record<string, [string, string]> = {
  SUBMITTED: ['待顾问核验', 'Awaiting review'],
  APPROVED: ['已核验', 'Reviewed'],
  CHANGES_REQUESTED: ['需补件', 'Changes requested'],
};

export function StudentHubMaterialDecisions({ locale, snapshotPath, materials, onScopeLost }: Props) {
  const en = locale === 'en';
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState('');
  const [decision, setDecision] = useState<Decision | null>(null);
  const [error, setError] = useState('');
  useEffect(() => () => active.current?.abort(), []);

  async function read(versionId: string) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setDecision(null);
    setError('');
    setPending(versionId);
    try {
      const response = await fetch(snapshotPath + '/materials/' + versionId + '/review', {
        cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401 || response.status === 403) {
        onScopeLost();
        return;
      }
      if (!response.ok) throw new Error('Review request failed');
      const result: Decision = await response.json();
      if (controller.signal.aborted) return;
      if (result.versionId !== versionId || !Object.hasOwn(statuses, result.status) ||
          (result.note !== null && typeof result.note !== 'string') ||
          (result.reviewedAt !== null && (typeof result.reviewedAt !== 'string' || !Number.isFinite(Date.parse(result.reviewedAt))))) {
        throw new Error('Invalid review response');
      }
      setDecision(result);
    } catch {
      if (!controller.signal.aborted) setError(en ? 'The material review could not be read.' : '暂时无法读取材料审核。');
    } finally {
      if (!controller.signal.aborted) setPending('');
    }
  }

  if (!materials.length) return null;
  const current = materials.find((material) => material.versionId === decision?.versionId);
  return (
    <div className="student-hub-material-decisions" data-testid="snapshot-material-decisions">
      <h4>{en ? 'Material reviews' : '材料审核与补件'}</h4>
      <div className="student-hub-material-actions">
        {materials.map((material) => (
          <button type="button" key={material.versionId} disabled={pending === material.versionId}
            onClick={() => void read(material.versionId)}>
            {pending === material.versionId ? (en ? 'Loading…' : '读取中…') : material.label}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {decision && current && (
        <div role="status" data-testid="snapshot-material-decision">
          <strong>{current.label} · {statuses[decision.status][en ? 1 : 0]}</strong>
          {decision.reviewedAt && <p><time dateTime={decision.reviewedAt}>{new Date(decision.reviewedAt).toLocaleString(en ? 'en-GB' : 'zh-CN')}</time></p>}
          {decision.note && <p>{decision.note}</p>}
          {decision.status === 'CHANGES_REQUESTED' &&
            <p>{en ? 'Replace the material in the student profile, then share the new version with this project.'
              : '请在学生档案替换材料，再将新版本共享给此项目。'}</p>}
        </div>
      )}
    </div>
  );
}
