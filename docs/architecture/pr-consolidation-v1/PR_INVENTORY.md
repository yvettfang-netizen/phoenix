# Historical PR inventory

Snapshot collected 2026-12-01 from GitHub PR metadata and changed-file APIs. This branch is based on PR #74 HEAD `aabf55a200c53d36b4928eef3f933c0f2273849d`; this is documentation only and is not a new product candidate.

| PR | State | Base | Head | Mergeability | Scope / evidence |
|---|---|---|---|---|---|
| #57 | OPEN, Draft | codex/canonical-combined-bff-20261105 | `fb2f49cdc55ba57ec43e5c08ab561ee7bbe0f683` | mergeable | Family Center V2 UI and fixtures; 14 paths |
| #58 | OPEN, Draft | #57 head | `a0123c7f39292274962b72b73c06828b85770599` | mergeable | R01–R14 drills; 4 PASS in synthetic scope, 10 HOLD; 14 paths |
| #60 | OPEN, Draft | P0 #59 head | `f37db4e39d2b5018a45098f440ed27dbd6c694f7` | not mergeable | Family OS service dashboard P1; 23 paths; real activation HOLD |
| #74 | OPEN, Draft | main | `aabf55a200c53d36b4928eef3f933c0f2273849d` | mergeable | Education & CRM candidate; 161 paths; prior review says HOLD pending deployment-isolation and final CI evidence |
| #113 | OPEN, Draft | #102 head `89a64630ac8a40dcbe72dedfd4bb8650304c2a04` | `177e64ca2026a881b95f2076b835ecdc47c8616b` | not mergeable | Three consultation email-visibility files |
| #114 | OPEN, Draft | main | `58a3e750cff7a24195852f32c0e35c799c532073` | mergeable | Legal/consultation pages; 15 paths; Founder/legal/production controls HOLD |
| #118 | OPEN, Draft | main | `8e691bc50d4d8a413f2b5150164e25270cc6d7a1` | mergeable | About/Contact split; 8 paths; exact-head CI and visual review HOLD |
| #122 | OPEN, Draft | #74 head at `aabf55a200c53d36b4928eef3f933c0f2273849d` | `ec3eb247f4d864e947ff5f215ef6371f9d0f109b` | mergeable | Family OS V3.0; 157 paths; current release gates remain HOLD |
| #125 | OPEN, Draft | main | `68e620fc0d27072264ec96dedbdef34feba11c9e` | mergeable | Academy × ASKWISE candidate; out of scope for branch edits |

## Exact-head CI snapshot

See `CI_EVIDENCE.json` for per-SHA workflow runs. Snapshot: #57 8/8 success; #58 8/8; #60 10/10; #74 13/13; #113 6/6; #114 10/11 (one failure); #118 7/11 (four failures); #122 14/14; #125 15/15. #126 documentation check was pending when recorded. These are Actions results only, not retirement or release approval.

## Dependency observations

- #57 is an ancestor of #58; #58 stacks on #57. #60 is a later independent P1 with its own #59 dependency.
- Comparing #122 HEAD to #60 HEAD reports divergence: #60 is ahead by 1 commit and behind by 233. This is not an equivalence proof.
- #113 is not included in #74’s documented current scope. Its queue/API/workbench change remains a separate candidate.
- #74 currently has dynamic `/privacy` behavior; the #114 static legal routes must not replace it without a single-source policy decision. #74 has no `/terms` route at the captured HEAD.
- #118 routes and About/Contact split are absent from the captured #74 files. Its Footer files overlap #114.
- No historical PR was closed or merged in this consolidation pass. All listed candidates remain Draft/open pending their stated gates.
