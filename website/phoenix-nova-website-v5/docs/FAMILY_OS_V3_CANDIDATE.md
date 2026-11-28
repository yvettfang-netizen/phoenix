# Family OS V3.0 unified candidate

## Review baseline

- Family identity and reminder candidates: #120 at `29f3a1b4f8c5bfe1888522582d3967ca41571b74`.
- Family login and authorization regression: #106 at `2a869990dad0053c730bb99ac8558c17f5d2bc05`.
- Academic Studio, ASKWISE, and P1 read-only Workbench: #111 at `8f1364a4121b074ebf1af5659f50ed9c81a2d187`.
- Same-case CRM verification: #119 at `fd0e1090253a1e2e36f156e7b0e6085cd165ad6d`, stacked on #74 at `aabf55a200c53d36b4928eef3f933c0f2273849d`.
- Founder reference: `phoenix-family-os-demo.html`, SHA-256 `7dd77b20a66e5144bec907dfec01033b0757cc4eeec7b71d42b78d0e127d9f31`, desktop overview, desktop identity, and mobile overview screenshots.

The draft uses #74's branch as its base to keep its Education Compass changes out of the review diff. Education Compass retains its own release decision. Compare immutable migrations against `main`; the 0001–0037 source is unchanged and 0041 is outside the runtime.

## Conflict resolutions

| File | Resolution |
| --- | --- |
| `components/family-center-v2.tsx` | Shared V3 navigation and truthful review mode. Authorized identity profile, inbox, timeline, consents, delegations and residence mount with their existing flags. Learning and authorized service panels retain their scope checks. |
| `components/family-center-v2.css` | Keep candidate styles from both inputs, apply the V3 shell palette and responsive frame within the Family OS root. |
| `components/service-workbench.tsx` | Keep renewal commands on the authorized staff surface and retain the Family P1 read-only surface. |
| `worker/index.ts` | Match the previously verified Worker reconciliation. Preserve website traffic, server-derived origin and locale, and the separate identity scheduled entry. |

The independent application routes retain their backing Canonical APIs. The signed-in P1 path now builds the same gated center as the identity path. The unbound UI review layout does not query private services and does not display generated deadlines, customer names, or service progress. Notes, consent and actions from the founder HTML are presentation references; the shipped review page does not execute the HTML demo or persist its state.

## Review and rollout gates

- In CI, `family-os-v3-bilingual-browser` records review layout and route-scope checks against the built Worker. The separate PG16/17 and synthetic Chromium jobs exercise the authorized candidate flows. These environments contain synthetic fixtures.
- Actual #107/#115 Core identity sessions, lawful IDENTITY test scope, Founder organization authority, private Ops commercial source and reminders remain independent preconditions of real joint acceptance. The existing EDUCATION synthetic approval remains in force within its documented scope.
- Meta #6 references a separate Sites source. The Windows workerd crash stays open. Reproduce the rebuilt V70 source in a Linux runner that already has authorization to read that source and locked dependencies before marking native Meta PASS.
- Prepare rollback around the verified deployed artifacts, website Sites V31 and Meta Sites V70. Preserve their archive and runtime binding fingerprints. Keep real sessions, schedules and provisioned scopes unchanged until the corresponding private acceptance and independent release approval. Verify compatibility with the frozen ledger and replay of revocations before any application rollback.
