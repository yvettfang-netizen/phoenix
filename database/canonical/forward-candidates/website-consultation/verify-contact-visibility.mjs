import assert from "node:assert/strict";

/** Regression for #113 on the existing real SQL/HTTP/browser fixture, not a mocked 404. */
export async function verifyContactVisibilityAfterFollowUp({ db, page, item, leadId, readCount, contactResponses }) {
  const contact = item.getByText("visitor@example.test", { exact: true });
  const reveal = () => item.getByRole("button", { name: "查看邮箱", exact: true });
  const hide = () => item.getByRole("button", { name: "隐藏邮箱", exact: true });
  const before = await readCount();

  // Completing the first follow-up must not erase an otherwise valid assignment.
  await reveal().click();
  await contact.waitFor();
  assert.equal(await readCount(), before + 1);
  await hide().click();
  assert.equal(await contact.count(), 0);

  const { rows } = await db.query(
    "SELECT contact_expires_at FROM crm.website_consultation_intake WHERE lead_id=$1", [leadId],
  );
  assert.equal(rows.length, 1);
  const expiresAt = rows[0].contact_expires_at;
  const allowedReads = await readCount();
  await db.query(
    "UPDATE crm.website_consultation_intake SET contact_expires_at=clock_timestamp()-interval '1 second' WHERE lead_id=$1", [leadId],
  );
  try {
    // The stale button remains on the open page. The live database must deny it.
    const denied = page.waitForResponse(response =>
      response.url().endsWith("/" + leadId + "/contact") && response.request().method() === "POST");
    await reveal().click();
    const response = await denied;
    assert.equal(response.status(), 404);
    const actual = contactResponses.at(-1);
    assert.equal(actual.url, response.url());
    assert.equal(actual.status, 404);
    assert.deepEqual(actual.body, { code: "NOT_FOUND" });
    await page.getByRole("status").filter({
      hasText: "当前无法查看邮箱，负责关系、授权或有效期可能已变化；请刷新队列后重试。",
    }).waitFor();
    assert.equal(await contact.count(), 0);
    assert.equal(await page.getByText("visitor@example.test", { exact: true }).count(), 0);
    assert.equal(await readCount(), allowedReads);
  } finally {
    // Restore only this synthetic fixture so the remaining revocation tests run unchanged.
    await db.query(
      "UPDATE crm.website_consultation_intake SET contact_expires_at=$2 WHERE lead_id=$1", [leadId, expiresAt],
    );
  }

  await reveal().click();
  await contact.waitFor();
  assert.equal(await readCount(), allowedReads + 1);
  await hide().click();
  console.log("PASS #113 contact visibility after follow-up: live expiry denies stale browser reveal, no successful read audit, explicit hint, authorized recovery");
}
