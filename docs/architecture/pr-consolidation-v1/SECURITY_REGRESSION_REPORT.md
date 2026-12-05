# Security regression report

## #113 consultation email controls

Patch evidence: queue result adds only `canReadContact`, never the email; UI hides the action unless true. The description claims the contact read endpoint already performs a fresh grant/assignment/expiry check and writes audit, with isolated PostgreSQL 16 evidence. That claim is not yet verified against combined #74 code or PG17.

Required negative tests on combined head:

- Dispatcher with no adviser grant never sees email action and cannot call contact endpoint.
- Adviser without current assignment, revoked grant, expired grant, inactive/disqualified lead, or expired contact envelope receives denial; no email in response/log.
- Reassignment after page load causes old read to fail; cross-organization identity cannot read.
- Queue JSON contains no email/contact envelope; rendered HTML, logs, screenshots and test artifacts contain no real contact data.
- Successful read associates principal, lead, grant, request and audit event; CRM follow-up/status transitions still work.

## Family OS authorization and revocation

#60/#122 describe synthetic checks for cross-family denial, guardian authority, Health field filtering and revocation. These are candidate-description evidence, not combined current-head proof. Re-run both PG16 and PG17 on the synchronized candidate, including expiry, termination, empty/unopened account, write-failure behavior and restored database.

## Website privacy and page safety

#114 explicitly marks retention, backup expiry, deletion operations, processor list, mailbox operation and effective date as unverified/review gates. Page copy must not claim controls as live before evidence. Keep legal and contact pages noindex until approved. No evidence collected here establishes production controls.

## Decision

TECHNICAL_GATE: PARTIAL / HOLD  
PRODUCT_GATE: HOLD  
RETIREMENT_GATE: HOLD  
PRODUCTION_RELEASE_GATE: HOLD
