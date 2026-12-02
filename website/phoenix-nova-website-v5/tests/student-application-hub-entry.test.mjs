import assert from 'node:assert/strict';
import test from 'node:test';
import { createV5Worker } from './worker-fixture.mjs';

test('the built default Family OS Worker keeps the private student Hub closed', async (t) => {
  const worker = createV5Worker();
  t.after(() => worker.dispose());
  const origin = 'http://127.0.0.1:4677';
  for (const locale of ['zh', 'en']) {
    const page = await worker.dispatchFetch(origin + '/' + locale + '/family-center/student-application');
    assert.equal(page.status, 404);
    assert.doesNotMatch(await page.text(), /data-testid="student-application-hub"/);
  }
  const api = await worker.dispatchFetch(origin + '/api/student-application-hub/students');
  assert.equal(api.status, 404);
  assert.equal(api.headers.get('cache-control'), 'private, no-store');
});
