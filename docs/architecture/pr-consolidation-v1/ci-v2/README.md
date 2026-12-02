# Phoenix Nova CI V2 — executable engineering candidate

Date: 2026-12-02 (Asia/Shanghai). Base: `51eccfdf5d19c2d75204b97f280c3a50f921726e`.

**Status: DRAFT / VALIDATION HOLD.** This is an implementation candidate for independent review. It does not authorize a main merge, a ruleset change, a product acceptance decision or a production release. The reduction targets remain **30–40% workflow runs and 20–30% execution minutes**; no achieved 28-day reduction is claimed.

This evidence belongs to the existing [PR consolidation governance, #126](https://github.com/yvettfang-netizen/phoenix/pull/126). It does not create a second retirement register. Related teaching trigger corrections in [#130](https://github.com/yvettfang-netizen/phoenix/pull/130) remain relevant; in particular, `lib/family-learning.ts` and `worker/index.ts` are teaching dependencies.

## A. Measured baseline and evidence boundaries

The fixed run-creation window is `[2026-11-04T07:27:11Z, 2026-12-02T07:27:11Z)`, or **November 4 15:27:11 through December 2 15:27:11, Asia/Shanghai**. Complete timestamp partitioning and pagination returned **5,304 distinct run IDs**. The user's initial 5,237 refers to a snapshot whose exact window and counting method were not supplied; its difference is not assumed to be a saving or growth measurement.

An initial whole-window response exposed only `total_count: 2500`. It was not used as the baseline. Thirty-two disjoint subwindows and 72 result pages were checked against their reported counts, including splitting the busiest date below the endpoint's search limit. Individual workflow runs, attempts, matrix jobs, build invocations and elapsed job minutes are separate quantities.

`baseline.json` and `workflow-consumption.csv` preserve the complete raw audit totals and resource ranking. Raw run/job pages, pagination receipts and local validation logs are retained in the accompanying evidence package. Elapsed job minutes sum nonnegative `completed_at - started_at` only where a runner was actually allocated; 899 unallocated job records and their 523.78 lifecycle minutes are excluded. The raw API-record total is 23,755.42 minutes. Attempt reconciliation found 38 successful carry-forward Job records in 19 Runs, accounting for 3,954 seconds. The calibrated measure is 13,279 distinct job records, 12,380 runner executions and **23,689.52 minutes**. Raw data is preserved; the 65.90-minute difference is a counting correction, not optimization savings. These figures exclude unallocated queue time and are **not rounded billed minutes or monetary cost**. Runs are attributed by creation time; a billing-period ledger may include other cohorts or late retries. A sampled GitHub timing response returned zero billable duration despite nonzero execution time, so no bill or price is inferred.

Historical `run.head_sha` alone does not establish the source actually checked out. Some workflows test a PR head and others the merge result. Historical cross-workflow identical-build-input counts remain unproven without checkout/configuration/provenance evidence. Current per-matrix repeated backend steps provide a narrower, inspectable optimization opportunity.

## Resource priority from the complete baseline

| Rank | Workflow | Runs | Allocated job execution minutes |
|---|---|---:|---:|
| 1 | `canonical-0037-read-audit.yml` | 498 | 3,854.90 |
| 2 | `health-compass-validation.yml` | 404 | 3,025.33 |
| 3 | `service-project-workbench.yml` | 393 | 2,817.53 |
| 4 | `canonical-0035-premerge.yml` | 612 | 2,762.10 |
| 5 | `family-service-p1.yml` | 391 | 1,996.58 |
| 6 | `education-page-validation.yml` | 404 | 1,965.22 |
| 7 | `p0-learning-catalog.yml` | 499 | 1,722.48 |
| 8 | `family-student-projection.yml` | 499 | 1,578.25 |
| 9 | `website-pr-checks.yml` | 405 | 1,512.07 |
| 10 | `identity-page-validation.yml` | 404 | 962.50 |

The run outcomes are 3,856 success (72.70%), 306 failure (5.77%) and 1,142 cancellation (21.53%). Actual allocated cancelled jobs consumed 2,996.28 minutes; this is observed past work, not a claim that all of it could have been prevented. There are 5,331 reported attempts and 27 retried runs. Of 609 CI-observed head SHAs, the mean fan-out is 8.71 workflow runs; different workflows can represent necessary distinct validation. Only 40 repeated workflow/head-SHA groups were identified, and head equality does not prove identical build inputs.

Historical PR attribution is explicit: 1,809 runs reference their PR directly; 3,495 require a unique head-repository/branch and PR-lifetime inference. PR commit counts in these tables are CI-observed unique head SHAs, not a complete Git history or push-event ledger.

The main snapshot contains 18 workflow files, while the window includes 29 historical/candidate paths. Those additional paths remain audit evidence and are not deleted by this PR. Existing `service-project-build-package.yml` uses source hashes and a staging Worker/API package; it does not share an installed Backend between these PG jobs. Its workflow and staging script are still present unchanged in open PR #63 at `8a75ead8`; this candidate does not replace or retire that release capability. That separate staging/release entry remains distinct from this test-only artifact.

## B. Implemented changes

### Build once within six existing workflows

The following workflows now offer one experimental `Prepare backend once` producer followed by their original independent PG16 and PG17 consumers:

- Canonical 0037 read audit.
- Education assessment candidate.
- Family Service P1.
- Family Student projection.
- P0 learning catalog.
- Service Project workbench.

The experiment is enabled for the exact candidate PR branch `codex/ci-v2-build-efficiency`, or an explicitly enabled repository variable `PHOENIX_CI_V2_SHARED_BACKEND=enabled`. An explicit `disabled` value takes priority. For ordinary PRs the unset default retains the established independent preparation path. No repository variable has been changed. Each PG job accepts only `true:success` or `false:skipped` for mode/producer state; failure in the shared path never falls back to rebuilding and hiding the failure. The selected mode is printed in the job summary and must be supplied independently to the evidence gate.

The producer runs the original `npm ci --ignore-scripts --no-audit --no-fund`, typecheck, production TypeScript build and backend unit suite once. Existing source-integrity guards and scoped secret scans for Canonical 0037, P1 and Service Project execute **before** the producer builds code. Their source scope and scan commands are retained.

Each original PG job retains its check name, runner, matrix entry, service configuration and real database/browser acceptance commands. It verifies the producer result before doing work: a failed prerequisite fails the existing check instead of silently turning it into a skipped success. Education client contracts still execute in both PG consumers. PG-dependent fresh/upgrade, authorization, RLS, sessions, negative cases, drift, atomicity and restore tests are not treated as duplicate builds.

Shared code lives under `Phoenix Compass/education compass/server/.ci/`. All six workflows already watch `server/**`, so changes to the shared code continue to trigger every consumer **without editing event paths**.

### Exact artifact identity and failed-job retries

The producer packages only `node_modules` and `dist`. A manifest records repository, workflow/ref, run, producer attempt, head/base/merge/tested SHA, full source tree, backend tree, lock/package hashes, actual Node/npm/OS/architecture/runner image, relevant build environment and fixed build commands. The Build Input Hash excludes run/attempt/workflow provenance so identical inputs can be compared across executions; restoring still requires matching execution provenance. Actual checkout must equal the declared source, and tracked source must be clean.

The consumer downloads the immutable artifact ID from the prerequisite job. Payload and manifest SHA-256 must match independent job outputs; missing evidence, wrong source/environment, malformed archives and traversal attempts fail before extraction. Internal npm executable links are preserved. The artifact is explicitly ineligible for production.

The fixed `linux-js-ts-text-v1` compatibility policy permits differing runner image revision strings only for Linux text-only payloads. It compares actual `/etc/os-release` distribution/release, ImageOS, architecture, exact Node/npm and Node ABI components, source, lockfile and configuration. Every regular archive file must be valid UTF-8 without NUL; native extensions, ELF/PE/Mach-O/ar/WASM signatures and binary payloads are refused on both pack and restore. ImageVersion remains in provenance and both producer/consumer versions appear in the restore receipt; only that image revision is excluded from the compatibility fingerprint. This is not a policy for native dependencies or arbitrary cross-platform reuse.

Rerunning a failed PG job can reuse an explicitly identified successful producer from an earlier attempt **of the same run**, with unchanged source, compatible environment under the fixed policy above and exact digests. An omitted producer attempt, a future attempt, a different run or stale SHA is rejected. Expired artifacts require a deliberate rerun of the producer; there is no unbounded retry loop.

### Cancellation and download caches

Six previously missing PR concurrency policies were added: Canonical boundary, Website PR, consultation candidate, Education page, Identity page and Health. Their PR runs are grouped by workflow and PR number. Manual dispatches use their own run ID and do not cancel another dispatch. Existing twelve cancellation policies remain in place.

New caches hold npm/pnpm/pip download resources and exact pinned browser downloads. Keys contain applicable OS, architecture, actual runtime/package-manager versions, lockfile hashes and browser versions. Locked installers and browser OS dependency installation still run. Cache hits do not stand for passing tests, a fresh vulnerability audit or a deployable build. The strict V5 high/critical audit remains blocking.

### Conservative routing and evidence evaluation

`.github/scripts/ci-v2-router.mjs` reads real Git base/head/merge context and NUL-delimited diffs, including both sides of renames and deleted paths. `.github/ci/modules.json` describes dependency propagation across V5, East, Digital World, Education, Backend, Identity, Health, Wealth, Family OS, CRM, Service Project, Nova Hall, ASKWISE, Canonical and operations/integrations. Unknown paths or unreliable context select the full candidate scope.

The router produces a dynamic website matrix and domain flags. In this PR candidate, `.github/workflows/website-pr-checks.yml` now runs the router first and consumes its matrix for the three Website site jobs. Router or policy-file changes, shared/security paths, unknown paths and unreliable Git context conservatively fan out to all three sites. The selected site's original npm install, typecheck, lint, test and V5 high/critical audit remain intact. An always-run `Website routed checks` aggregate fails closed on a missing route, malformed matrix, or any failed selected site. The global module router remains in shadow mode and cannot skip the five Canonical required contexts; branch protection, other workflow triggers and required-check enrollment remain unchanged pending complete administrator evidence. The unfiltered Canonical workflow still runs the router, artifact and evidence-gate contract tests and archives routing output.

`.github/scripts/ci-v2-gate.mjs` evaluates PASSED, FAILED, CANCELLED, NOT_APPLICABLE and MISSING_EVIDENCE. Each workflow needs an independently established expected run/attempt and actual checked-out source; the adapter never treats `run.head_sha` as proof of a merge checkout. Applicable but missing, skipped, cancelled or stale evidence blocks. An N/A requires reliable routing. Even a successful candidate evaluation reports product acceptance as unevaluated, human review as pending, and production/release approval as false. The PR-only `.github/workflows/canonical-0035-premerge.yml` aggregate candidate queries matching workflow runs and jobs, reads checked-source annotations, and evaluates the routed check set. Its token is read-only (`contents`, `actions`, `checks`); it is not an enrolled required check and does not cover `merge_group`. Collection errors block evaluation.

## C. Architecture and activation boundary

| Layer | Candidate implementation | Activation state |
|---|---|---|
| 0 Change Router | Git-aware dependency routing, conservative fallback; Website's three-site matrix is consumed in this candidate | Website matrix active in #131; global module routing remains shadow |
| 1 Fast Gate | Existing security/integrity checks plus new route/artifact/gate tests | Candidate workflow implementation |
| 2 Affected modules | Versioned dependency policy and tested domain/site selection | Formal selection BLOCKED |
| 3 Shared preparation | Six experimental producers, verified consumers, exact download caches | Shared build defaults off outside the candidate branch; net benefit requires hosted measurement |
| 4 Domain integration | Existing independent PG/browser/security/restore suites | Preserved; hosted candidate results required |
| 5 Release evidence | Read-only PR aggregate candidate with workflow-specific run/attempt/source evidence | Hosted CI passed at `268e49c`; not enrolled as a required check |

The repository contains **18 workflow files**. The declared expanded job graph is **39 before, 48 after** (six producers and three CI V2 control jobs added: Canonical contract control, Website route, and Website aggregate). This file-level graph is distinct from the Founder-designated hosted snapshot below (**14 workflows, 40 jobs**). With the shared experiment disabled, six producer records are skipped without allocating runners; the established preparations still execute. All **26 PostgreSQL matrix jobs** remain. Website validation has up to three site jobs, with selection recorded by the route artifact/output. This candidate has not yet demonstrated the overall 30%–40% workflow-run or 20%–30% runner-minute goals.

The Founder-designated acceptance baseline is head `6aa25b1f890a71ce79655f14aadace1f73ef0c46`: **14/14 workflows, 40/40 jobs, 66/66 contract tests**. Later candidate heads add the Website routing, trigger corrections and control checks; they are assessed separately and do not replace that baseline.

The current read-only GitHub CLI identity (`yvettfang-netizen`) can read repository-side settings. At the 2026-12-02 checkpoint, `main` protection reports strict required checks, one approval, Code Owner review, last-push approval, stale-review dismissal and conversation resolution; force pushes and deletions are disabled, while admin enforcement is disabled. The five required checks are:

```
public-candidate-scan
isolated-postgres (16, fresh)
isolated-postgres (16, upgrade)
isolated-postgres (17, fresh)
isolated-postgres (17, upgrade)
```

Rulesets (including parents) return `[]`; the GraphQL merge queue for `main` is `null`; Actions are enabled with all actions allowed; workflow token defaults are read-only and cannot approve PRs; and there are zero repository environments. The Founder accepted the owner-side snapshot and Pro's live read-only cross-check as technical review evidence. The owner snapshot at `2026-12-02T10:47:08Z` reported Jimson as `read`; the later Pro observation at `2026-12-02T11:53:52Z` reported `write`. These are distinct observations from different sources and times; the reason for the difference is unknown, and no permission change is inferred. The evidence file preserves the original owner snapshot and records the cross-check separately. The accepted evidence is sufficient to continue engineering; Jimson Admin access is not a blocker. No setting was changed and no existing gate was weakened.

The candidate branch already covers academic Package A's migration dependencies, boundary monitoring scripts, consultation's education candidate and teaching paths documented by #130. This batch adds missing `migrations/**`, `verification/migrate.sh` and `verification/v0038/cluster.mjs` outer paths for direct Service/P1/Education Assessment/Academy consumers, with a contract test. The 17 path-filtered workflows also wake for `.github/**` and enumerated root shared configuration. **Arbitrary unknown paths are not yet dynamically dispatched to every filtered workflow**; Canonical's unfiltered Gate fails closed when required evidence is absent, but that does not itself schedule the missing work. This remains a T3 blocker.

### Codex activation and convergence design

1. Keep the current router in SHADOW: calculate the proposed module/site set while every existing security, permissions, database, product and domain acceptance job continues to run.
2. Validate the read-only CI V2 Gate candidate on `pull_request`; add `merge_group` coverage only if the repository enables a merge queue. It waits for the route-selected runs and any observed runs, checks each expected workflow/job/attempt and independently recorded checked-out SHA, and fails closed on missing, skipped, stale, cancelled or failed evidence. Its token receives only read permissions for contents/Actions/checks and gets no write permission. The Gate does not infer tested source from `run.head_sha`.
3. Converge Education, Identity, Health and Wealth only by mapping each unique acceptance suite into a routed domain job and proving equivalence against its current workflow. Keep every existing workflow and required context until the Gate observes the full unchanged test set across pull requests and merge groups. Reusable YAML or shared preparation alone does not count as convergence.
4. Add the stable Gate to formal required checks and switch the router from SHADOW only after the Founder approves the exact branch-protection change and current gate evidence is rechecked. The Founder-approved owner snapshot and Pro live cross-check establish this technical review baseline; Jimson is not a design approver or a required Admin source. Retire old workflows only after separate Founder-approved coverage handoff.

#### Domain workflow handoff map

| Domain | Current workflow/check | Acceptance work that must stay covered | Convergence constraint |
|---|---|---|---|
| Education | `education-page-validation.yml::education` | V5 typecheck/lint/build; landing and assessment tests; education client/UI contracts; education, knowledge, readiness and free-assessment browser suites | `canonical-0035-premerge.yml::education-client-regression` also runs the shared education client/UI suites. Preserve those required checks until the duplicate coverage and unique browser suites are compared by exact test list and source SHA. |
| Identity | `identity-page-validation.yml::identity` | V5 typecheck/lint/build; landing unit tests; bilingual responsive browser suite | Keep the browser suite and its evidence artifacts as a distinct Identity acceptance job in the candidate mapping. |
| Health | `health-compass-validation.yml::health` | V5 typecheck/lint/test; Python Health browser checks; Health landing states and family/geo/APEC suites | This workflow also runs Wealth HTTP, main-route and browser checks today, so it cannot be retired as a Health-only workflow until Wealth coverage is split and mapped. |
| Wealth | Health workflow's `health` job plus `canonical-0035-premerge.yml::wealth-compass-regression` | Wealth bilingual routes, HTTP/main regression and browser checks, plus the Canonical Wealth regression | Keep both check sources through handoff; require an explicit Wealth-owned candidate check before removing either source. |

The router's current domain assignments are Education → `education_compass`/`education_backend`/`website_v5`, Identity → `identity`/`website_v5`, Health → `health`/`website_v5`, and Wealth → `wealth`/`website_v5`; the Health check additionally covers the Wealth job currently embedded in its workflow. The next safe convergence experiment is to split Health and Wealth into separately named candidate jobs while the original workflows still run, then compare exact command/test inventories and artifacts. Education's shared client/UI commands are a separate deduplication candidate, but its page, knowledge, readiness and assessment browser suites remain unique. No existing workflow is retired by this map.

#### Proposed formal Gate delta (not applied)

After T2/T3 Hosted acceptance and Founder approval of an exact configuration change, the proposed first enrollment is to **add `CI V2 aggregate gate` as a sixth required status check** while retaining the five current required contexts exactly. Preserve strict up-to-date checks, approval/Code Owner/last-push/stale-review/conversation-resolution rules, force-push and deletion restrictions, workflow permissions and environment settings unless the Founder separately approves a specific change. Admin enforcement is currently disabled and remains unchanged. Both accepted observations report no applicable Rulesets and no main merge queue; recheck current configuration before any future enrollment. Keep the global router in SHADOW until the Founder approves the exact transition; route selection activation and workflow retirement require separate measured equivalence. This proposal changes no GitHub setting by itself.

Current state before this remediation batch: Head `ee1d4145aa0a47e0207fd2ebb1221ea12dd267a9` completed 18/18 PR Workflows and 49/49 Jobs; the existing Canonical entry's aggregate Gate passed 48 mapped checks. The five formal Required Checks remained unchanged. This is the starting validation baseline, not evidence for changes in this batch. The Gate is not enrolled and does not cover `merge_group`; global routing remains SHADOW, and no formal setting changed.

## D. Equivalence and local validation

`equivalence.json` records the static workflow comparison and test receipts. The previous code checkpoint passed 63/63 contracts on Node **22.13.0** / npm **10.9.2**. After adding Website routing, the current expanded local suite was rerun on Node **24.22.3**:

- Router 23, evidence gate 27 and artifact 17 tests: **67/67 pass on Hosted CI** at candidate head `2a350524e6970bc362fbd16f8ff03550486660a9` (Canonical control run `46867017664`); the router and gate suites also pass **50/50 locally**. Zero skipped/cancelled, including outer-trigger coverage, Website matrix selection and stable aggregate contract.
- The Website workflow YAML parsed with all three jobs present. GitHub Hosted CI on pinned Node 22.13.0 passed at the candidate head; Website PR run `46862724976` is one of **18/18** workflows, with its route, three site jobs and stable aggregate successful.
- Existing Backend typecheck and build pass; existing unit suite **150/150 pass**.
- Real Backend payload round-trip into two independent clean worktrees: both restored consumers pass the same **150/150** suite. The second uses consumer attempt 2 with explicitly authorized producer attempt 1.
- Both restored `dist/index.js` hashes equal the original. Executable npm links remain functional.
- The corrected compatibility policy was also exercised against a freshly installed/built real payload at local checkpoint `f13793694da99306948023028bdfaafd7435c5da`: 3,358 entries restored into a separate clean worktree, consumer attempt 2 reused producer attempt 1 with deliberately different local ImageVersion fixtures, and the existing **150/150** tests passed. Actual OS/runtime and all source/digest constraints remained unchanged. This is local portability evidence, not a hosted runner benchmark.
- Actionlint **1.7.12** passed the previous 18-workflow snapshot (`shellcheck`/`pyflakes` integrations not run). The final aggregate candidate workflow parsed and ran successfully on GitHub Hosted CI; actionlint was unavailable on the local Windows host.
- All existing event triggers, permissions, job identities, PG matrices, runners, services and checkout source modes compare equal to the fixed main baseline. Formal migrations 0001–0037 have no changes.

The routing/gate fixtures cover documentation, independent sites, domain edits, CRM, Family OS, Service Project, Canonical, shared dependencies, CI changes, rename/delete, unknown paths, cross-system contracts, cancellation and failures. These are code/fixture validations. They do not claim that 17 different hosted PR scenarios or real PostgreSQL/browser acceptance runs have already passed.

### First hosted candidate and corrective validation

[PR #131](https://github.com/yvettfang-netizen/phoenix/pull/131), initial head `23d3bfea33e1026766433cd3f6b21a0e9b538f9e`, completed 14 workflows: 11 succeeded and 3 failed. All six producer jobs succeeded with 150 Backend tests each; the initial control suite passed 58 tests. Four of twelve PG consumers stopped at restore because their GitHub runner image revisions differed from the producer despite matching ImageOS. These jobs did not execute their later business acceptance commands. The other eight consumers passed. The strict refusal was preserved as a real failure and led to the explicit text-only compatibility policy and five added contract tests above. The corrected head `77e439af179c534297fd290236884bc47e08282f` later completed **14/14 workflows and 38/38 jobs** successfully. Its allocated runner jobs totaled **4,494 seconds**; six producer jobs plus twelve restore steps accounted for 4.80 minutes of that run. This validates that exact earlier HEAD, but is not a matched-input old/new comparison or a net-savings claim.

The static [Website workflow run](https://github.com/yvettfang-netizen/phoenix/actions/runs/46840204735) ran all three sites: V5 116 seconds, Phoenix East 49 seconds and Digital World 38 seconds, totaling 203 seconds. The real Hosted CI site-only dispatches at head `c48dc93de5f6eca64a95cfb0a134e30e430b42c5` included routing and aggregate overhead: [V5-only](https://github.com/yvettfang-netizen/phoenix/actions/runs/46860114744) 137 seconds (14 route + 120 V5 + 3 gate), [East-only](https://github.com/yvettfang-netizen/phoenix/actions/runs/46860126769) 54 seconds (16 + 34 + 4), and [Digital World-only](https://github.com/yvettfang-netizen/phoenix/actions/runs/46860136817) 55 seconds (15 + 37 + 3). Those are measured single-run durations including Router and Gate. The 609-second comparison is three times one 203-second static sample; therefore the 363-second difference is a **counterfactual gross opportunity, not a matched-input net saving**. Manual site-only dispatches do not prove PR path routing. An all-sites dynamic run at the 6aa baseline took 217 seconds versus 203 static (+14 seconds), so broad changes show no savings in that sample. A later V5 npm install took 182 seconds; timing varies materially.

### Cross-workflow aggregate Gate Hosted evidence (PR #131)

At PR head `268e49c0e97fd8773a36aeb08594f39fc7d14fe1`, the `.github/**` fan-out completed **18/18 workflow runs and 49/49 jobs**. The aggregate evaluator recorded **CI_PASS**, with **48/48 mapped checks passed**, zero failures, cancellations, missing evidence or collector problems; the Canonical contract suite passed **73/73 tests**. The read-only aggregate job waited **395,052 ms (6m35s)** for the broad routed run set and completed in about **6m51s**. The five existing required contexts remained unchanged.

The Website-only savings above include the Router and Website's own stable aggregate, but predate this cross-workflow aggregate job. Do not subtract the broad `.github/**` wait from a site-only sample as if it were a matched input: the affected workflow set differs. The actual all-workflow CI net saving is **not established** until a matched baseline and routed run for each change category includes the aggregate job's allocated time. The 6m35s broad-scope Gate wait is a real cost and blocks claiming `CI_V2_RELEASE_READY` on efficiency grounds alone.

At the historical PR head `35d5b60581054ed79e5a6c5e824f053488e01db0`, the [Hosted run](https://github.com/yvettfang-netizen/phoenix/actions/runs/46888452359) completed **18/18 workflow runs and 49/49 jobs**. The read-only aggregate Gate returned **CI_PASS: 48 passed, 0 failed, 0 cancelled, 0 not-applicable, 0 missing evidence**, with zero collector problems; its wait was **414,390 ms (6m54s)**. The Canonical routing/artifact/Gate contract job passed **75/75 tests**. This is historical evidence; the current baseline is `ee1d414` and new changes require fresh Head validation.

At current baseline Head `ee1d4145aa0a47e0207fd2ebb1221ea12dd267a9`, Hosted CI completed **18/18 Workflows and 49/49 Jobs** and the existing aggregate Gate passed its **48 mapped checks**. This baseline does not validate the T1–T3 remediation diff.

This run also verified partial-retry evidence after a real failed-job-only rerun exposed that GitHub's latest-attempt job listing relabels retained successful jobs with the run's new attempt and omits their original checkout annotation. The collector now reads each attempt's job graph and selects the actual execution by its start time relative to that attempt's `run_started_at`; the Gate accepts the untouched success only with its independently identified original job attempt and same-run SHA provenance. A job actually rerun is evaluated from the newer attempt. The latest broad Hosted run therefore proves zero missing evidence after partial retries while preserving failed-job blocking.

Two earlier Hosted Gate attempts failed closed while the implementation was being validated: one hit a denied Actions-variables API call, and one exposed unmapped Website route/aggregate evidence. The candidate now reads the repository variable from the workflow `vars` context and binds the Website wrapper to the same-run annotated route checkout; the successful run above verifies those corrections.

## E. Efficiency acceptance

For a successfully reached six-workflow matrix, the backend preparation sequence changes from two identical copies to one. Three workflows also execute their identical source guards/secret scan once before building. The 1,333 successful historical Backend step pairs represent 274.97–334.43 minutes for one observed copy (about 1.16–1.41% of the baseline). This is only the Backend component; source/secret scan savings are counted separately, and new producer startup and transport cost have not been deducted.

The real local archive was **46,028,800 bytes / 3,358 entries**; a level-6 deflate sample was about **7.16 MB**. Local packaging, hashing and two restores were validated, but local timings are not GitHub runner measurements. Count upload/compression/download/verification/extra-job startup costs in the hosted comparison. **Do not promote shared preparation if net job execution minutes or feedback latency regress without a justified quality benefit.** In that case retain the independently useful caches, cancellation and control-plane tests, and revise artifact granularity in this same implementation PR.

After a separately approved merge, compare an initial 7-day and full 28-day cohort against the baseline. Normalize by distinct PR heads and change category; separately report cold/warm cache, failures, cancellations, retries, p50/p95 feedback time, build counts, tests actually executed and elapsed job minutes. A lower change volume alone is not an efficiency result. Savings from cancelling superseded jobs must not also be counted as removed full builds. Billing and price require their own usage evidence.

### Data-led priority

1. **Cancel superseded validation and batch related commits.** The six previously ungrouped workflows generated 2,083 runs. In 660 older runs, 886 allocated jobs continued after a later different-head run was created. Instant cancellation at that creation instant would cap removable overlap at **2,097.10 minutes (8.83%)**. Actual scheduler/cancellation behavior and work that must complete reduce this theoretical bound. The per-workflow estimate is in `overlap-summary.json`; it is not observed savings.
2. **Narrow unrelated website/module work after the formal gate review.** Health, Education, Identity and Website together consumed 7,465.12 minutes. Their shared V5 path coverage is a priority for source-and-dependency-aware equivalence experiments. The entire amount is not removable: browser/security/business checks have distinct semantics.
3. **Measure the shared-prepare experiment before enabling it broadly.** Repeated Backend preparation contributes the observed 274.97–334.43 minute interval; repeated source/secret guards add 80.03–104.30 minutes. Subtract every new producer/transport cost. Do not add these intervals to the cancellation bound because the underlying executions can overlap.
4. **Retirement requires evidence.** Eleven additional historical/candidate workflow paths account for only 172 runs (3.24% of this cohort), and some remain actively used in open PRs. They contain distinct Identity/Enterprise/teaching/staging authorization tests. No retirement is authorized by this audit.

## F. Founder / Jimson decision sheet

| Owner | Concrete evidence or decision needed | What it blocks |
|---|---|---|
| Founder / accepted evidence | Owner-side gate snapshot plus Pro live cross-check; permission observations differ (`read` then `write`) and the cause is unknown | Technical review baseline; does not authorize configuration changes |
| Codex / Engineering | Gate/Router design, exact Hosted CI positive/negative evidence, business acceptance preservation and cost accounting | Safe equivalence, actual scheduling coverage and net-savings claims |
| Founder | Approval before any formal branch-protection/required-check modification, plus review of the candidate evidence | Formal gate changes or main merge |
| Founder | Coverage/consumer/required-check handoff for any future retirement | Deleting or disabling historical workflows |
| Engineering + Founder | Separate product/human/release acceptance | RELEASE_READY or production approval |

Jimson's requested evidence is factual configuration only; CI design and trade-offs are owned by Codex. Read-only commands, when available under Jimson's current account, are:

```bash
gh api repos/yvettfang-netizen/phoenix/branches/main/protection
gh api 'repos/yvettfang-netizen/phoenix/rulesets?includes_parents=true'
gh api repos/yvettfang-netizen/phoenix/actions/permissions
gh api repos/yvettfang-netizen/phoenix/actions/permissions/workflow
gh api repos/yvettfang-netizen/phoenix/environments
```

No secret values are needed. If merge queue is enabled, its required `merge_group` coverage must be designed before enrollment. Status may become `READY_FOR_FOUNDER_REVIEW` only when the candidate's validation evidence is complete, and `CI_V2_RELEASE_READY` only after approved cutover validation. CI_PASS alone is insufficient.

## G. Rollback and reproduction

This PR contains a multi-commit CI change set. If the candidate regresses before merge, restore the complete `.github` and CI-policy diff to the recorded pre-change base in a reviewed follow-up commit; do not revert only the last documentation commit, reset or force-push the branch. After an authorized merge, revert the actual merge/squash commit or the complete implementation range through normal review, preserving audit evidence and the original five Required Checks. This rollback does not change formal migrations, production secrets or environments and needs no database rollback. Keep the original base SHA and full PR diff attached to the rollback review.

Reproduce local contracts with the pinned CI toolchain:

```bash
node --test .github/scripts/ci-v2-router.test.mjs .github/scripts/ci-v2-gate.test.mjs .github/scripts/ci-v2-aggregate-gate.test.mjs \
  'Phoenix Compass/education compass/server/.ci/artifact.test.mjs'
npm --prefix 'Phoenix Compass/education compass/server' ci --ignore-scripts --no-audit --no-fund
npm --prefix 'Phoenix Compass/education compass/server' run typecheck
npm --prefix 'Phoenix Compass/education compass/server' run build
npm --prefix 'Phoenix Compass/education compass/server' test
node .github/scripts/ci-v2-router.mjs --base BASE_SHA --head HEAD_SHA --expected CHECKOUT_SHA --output route.json
```

Source behavior references: [required checks and skipped jobs](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks), [workflow-run pagination limit](https://docs.github.com/en/rest/actions/workflow-runs), [artifact verification](https://docs.github.com/en/actions/tutorials/store-and-share-data). GitHub's artifact digest mismatch warning is supplemented here by mandatory local digest verification that fails the job.


### Website matrix candidate (PR #131)

The Website workflow evaluates the exact PR base/head diff and executes only the routed site matrix. Independent Phoenix East or Digital World source changes select one site; shared V5 runtime, security/authentication, CI-policy, unknown or unreliable changes select all three. The V5 vulnerability audit remains mandatory whenever V5 is selected. The stable aggregate is an ordinary candidate check; it is not enrolled in branch protection. This matrix does not switch off other domain workflows or replace any existing required context. The three real site-only Hosted CI runs and their single-run net comparison are recorded above; matched-input and long-window savings remain unproven.

## T1–T3 assurance remediation update (2026-12-02)

### T1 evidence calibration

- The owner permission snapshot and Pro live cross-check remain distinct observations at different times (`read` at 10:47:08Z; `write` at 11:53:52Z). The evidence does not establish why they differ, and does not support describing Jimson Admin access as an engineering blocker or inferring a permission change.
- The 38 successful carried-forward Job records across 19 runs are retained in the API-record total but removed from actual execution accounting: 3,954 seconds / 65.90 minutes is a measurement correction, not CI savings. The calibrated cohort is 13,279 Job records, 12,380 executions and 23,689.52 execution minutes.
- Website's 363-second single-site comparison is a counterfactual gross opportunity (three times one 203-second sample), not a matched-input net saving. The observed three-site run at the 6aa baseline took 217 seconds; router and aggregate overhead remain part of any net comparison.
- Rollback covers the complete PR change range from the recorded base, not only a documentation commit. No history rewrite or formal gate change is authorized.

### Exact-Head Hosted result and retry evidence

On implementation Head `b1ff79aa1453efbff206d3bea8a3ee616cfe40b3` (Base `51eccfdf5d19c2d75204b97f280c3a50f921726e`), PR #131's 18 workflows completed. After targeted failed-job retries, the latest workflow attempts contained **49/49 successful Jobs**. Canonical run `46912075859`, attempt 3, Gate job `143584575241`, evaluated the actual merge checkout `099a03ea17825f2c653356d4914f16b897c2ea7a` and returned `CI_PASS`: **48 PASSED, 0 FAILED, 0 CANCELLED, 0 NOT_APPLICABLE, 0 MISSING_EVIDENCE, 0 collector problems**. The gate waited 32,420 ms on that final attempt. Product acceptance remains `NOT_EVALUATED`, the human gate remains pending, and no release is approved.

The first Gate attempt correctly failed closed when Academy PG17 job `143569940052` failed during browser-dependency installation: npm received `ETIMEDOUT` reading `https://registry.npmjs.org/playwright`. This was an infrastructure/network failure before the Academy HTTP and authorization suites; PG16's corresponding business checks passed. Only the failed PG17 job was rerun in the same workflow run as job `143583219585` (attempt 2), and it completed the install and Academy regressions successfully. The later Gate attempt selected the same `run_id` with `expected_run_attempt: 2`; untouched successful evidence remained accepted. This is real Hosted evidence for fail-closed failure detection, exact same-run retry, success carry-forward and recovery to a passing Gate; it does not establish arbitrary wrong-SHA or fabricated-attempt rejection on Hosted runners.

### G-01–G-06 closure ledger

| Finding | State after the recorded Hosted result | Evidence / remaining condition |
|---|---|---|
| G-01 Aggregate Gate evidence mapping | **Closed for current PR event** | Exact-Head Gate returned 48/48 PASSED, including mapped Website route and wrapper records; structured failure receipt was preserved on the failed attempt. |
| G-02 Website outer trigger | **Closed on `d5727df`** | The PR path filter is removed. The unfiltered Router entry and stable Website aggregate completed on the full-configuration PR run; a separate docs-only N/A exercise remains useful but is not needed to prove the entry starts. |
| G-03 Outer trigger to actual scheduling | **Partially closed; release blocker** | Migration, `verification/migrate.sh` and `v0038/cluster.mjs` direct-consumer paths are covered and contract-tested. An unknown path still produces a `FULL_FALLBACK` route record without dispatching all business workflows. |
| G-04 Run and evidence identity | **Closed for observed PR evidence; negative matrix local-only** | Collector checks workflow ID/path, PR event, repository/head repository, branch, immutable head SHA, run ID, attempt, check-run SHA/result and GitHub Actions App identity. It no longer uses `run.pull_requests` as sole identity. Wrong-run/SHA/old-attempt rejection is covered locally, not by mutating Hosted records. |
| G-05 CODEOWNERS coverage | **Implemented; review effectiveness pending** | `/.github/` and CI governance policy paths are covered. The current PR has not established that the required owners have reviewed the final diff. |
| G-06 Website source, legal N/A and retry semantics | **Partially closed** | Same-run Route annotation supplies the no-checkout summary source; legal N/A is constrained and applicable skip/failure/cancel/missing evidence fail closed in local contracts. Same-run failed-job retry plus carry-forward is Hosted-verified. A Hosted docs-only N/A scenario remains outstanding. |

The local router/Gate/aggregate contract suite passes **61/61** after the trigger follow-up. The `b1ff79a` retry scenario establishes fail-closed and same-run Attempt handling; the `d5727df` run validates the unfiltered Website entry and current full route. T2/T3 remain **VALIDATION HOLD** because G-03 unknown-path changes still produce only a route record rather than scheduling the full required checks. The global Router remains SHADOW; all five existing Canonical Required Checks and business/security/database tests remain authoritative. No main merge, production deployment, Ruleset/Required Check edit, formal migration edit or historical Workflow retirement occurred.

The G-02 follow-up was validated at exact Head `d5727dfb17e247c663820871010578236a568526`: **18/18 Workflows, 49/49 Jobs, and the aggregate Gate's 48/48 checks passed** (Canonical run `46917509471`, Gate job `143590475729`; 0 failed, cancelled, N/A or missing checks). The Website Router and all three site jobs ran successfully. This run includes the `.github/**` policy change, so it proves the unfiltered entry and current full-route behavior; it does not claim the empty docs-only route has been exercised on Hosted CI. Since `d5727df` added the entry and its local assertion, the current unfiltered Website PR run is the first Hosted acceptance of G-02.


### 2026-12-03 convergence resume: local repair, Hosted acceptance blocked

At 2026-12-03 02:53 Asia/Shanghai, PR #131 remains open/draft at remote Head `0ea1a80f004fc85c5f4db885f6d202674fb150b8`, based on `main@51eccfdf5d19c2d75204b97f280c3a50f921726e`. The four probe add/remove commits after `4e81fdc` leave the same final source tree; the exact remote Head has no observed pull_request Workflow Runs. Earlier green Head results do not validate this Head.

The previous [Canonical run 46930924647](https://github.com/yvettfang-netizen/phoenix/actions/runs/46930924647) at `4e81fdcff6c0bd1cdda586204dbdc48ff0092f60` is **failed**: 44 job records, 34 success and 10 failure. It actually invoked 16 fallback business workflows. Nine called consumers failed and the aggregate Gate failed closed. [Consumer job 143640564947](https://github.com/yvettfang-netizen/phoenix/actions/runs/46930924647/job/143640564947) could not download its prerequisite artifact ID even though the producer had uploaded it; the run contains six artifacts with the identical name `ci-v2-backend-46930924647-1`. This exposes an artifact namespace defect in a shared caller run. The Gate observed no matching current workflows after the PR Head changed while it was running and reported 48 MISSING_EVIDENCE checks. Neither failure is a passing G-03 scenario.

This local follow-up makes five bounded repairs:

- Every retained business workflow, including Website, is callable from the existing Canonical full-fallback DAG. The same-run Website summary derives source only from its annotated Route job, and a mismatched called-workflow annotation blocks the Gate.
- Backend artifact names and manifest provenance include the consuming workflow. Two reusable workflows in the same run cannot collide or accept each other's payloads. Source SHA, run, explicit producer attempt, digests and environment checks remain strict.
- When a shared configuration path already triggers every retained independent workflow, an additional unknown path no longer schedules a duplicate full fallback. Unknown-only, deletion-only, rename-only and unavailable-diff cases still require full fallback.
- Academy direct triggers also cover localized Academy/Learning pages, the existing Academy and Family Learning components, lesson templates, learning APIs, browser regression scripts and the canonical learning catalog. These paths already route to Nova Hall but previously could be filtered out before the teaching workflow started.
- The 18 workflow files and all existing business run commands are preserved. Static comparison confirms the five original Required Check contexts' underlying scan and four PostgreSQL commands/matrices remain identical to main. No formal migration or rule configuration changed.

Local validation on Node 24.22.3: **89/89 contracts pass**, including a complete 48-check same-run fallback with no independent Website run, missing Website evidence, wrong/missing router source, wrong reusable consumer, artifact namespace isolation and cross-consumer restore refusal. YAML parsing and dependency-target validation pass for all 18 workflows. These are local results, not Hosted acceptance on the workflow-pinned Node 22.13.0 runner.

Normal Git push is blocked in this environment because no GitHub username/credential is available. No alternate Git Data write was used, no PR base was changed, and the remote Head remains unchanged. G-03 and G-06 remain **VALIDATION HOLD** until an authenticated operator pushes the reviewed commit to the existing #131 branch and records actual unknown-only, docs-only N/A and normal full-configuration Hosted results at their exact Head/Base/merge SHA. Independent Website and called Website may both run in an unknown-only scenario; that conservative duplicate is not claimed as a cost saving. Matched-input net build savings remain unproven. CODE_MERGED, PRODUCT_ACCEPTED, RELEASE_READY and PRODUCTION_VERIFIED have not been established by this repair.
