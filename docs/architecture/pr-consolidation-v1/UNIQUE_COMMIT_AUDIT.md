# Unique commit and file-delta audit

## Verified relationships

- #57 head `fb2f49c…` is the base of #58 head `a0123c7…`; the PR descriptions and refs confirm the stack. #58 adds controlled failure drills and evidence. No independent conclusion was drawn from titles alone.
- #60 current head differs from its historical fixed head in its description. The latest PR metadata says base `3ceac97…`; current #122 is based on #74 `aabf55a…`. GitHub compare of #122 `ec3eb247…` to #60 `f37db4e…` reports `diverged`, ahead_by=1, behind_by=233. #60’s 23 changed paths include dashboard service/BFF/API, browser and API verification, and documentation.
- #113 changes exactly three paths: `staff-http.mjs`, `staff-queue.sql`, `staff-workbench.mjs`. Its SQL adds `can_read_contact`; HTTP returns only that boolean; UI renders the email action only when true and gives a permission-expiry message on 404. Its read endpoint must still be inspected and tested against the target #74 role/grant schema before integration.
- #114 changes 15 files. #118 changes 8 files. Both modify `v5-site.tsx`, `site-ecosystem-content.tsx`, and `rendered-html.test.mjs`; merge must reconcile those edits, not overwrite one patch with the other.
- At #74 SHA `aabf55a…`, `/privacy` exists and is dynamic through `websitePrivacyPolicy(env)`; `/terms` and `/contact` fetches return 404. About still embeds contact details. This proves partial rather than complete replacement.

## Not yet verified

- Full commit ancestry/cherry-pick audit for all PRs, including every unique commit SHA and #59/#102/#115 dependency trees.
- Byte-for-byte diff of canonical migrations 0001–0037 across latest remote main, #74, #122, and #125.
- #113 private endpoint schema compatibility and organization isolation on combined #74.
- Exact-current-head CI for all candidate heads. PR descriptions contain earlier CI reports; status API returned no commit statuses for the queried heads, which does not prove GitHub Actions checks are absent or passing.
