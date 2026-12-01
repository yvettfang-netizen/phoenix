# Founder Visual Decision Checklist — PR #76 / #84

**Snapshot:** 2026-12-01 Asia/Shanghai  
**Purpose:** A concise visual review packet. No item below is approved for production by this document. Review the original source and the cited screenshots, then record the Founder decision here or in the linked PR review. Keep #76/#84 open until the visual archive and decision are complete.

## Evidence boundary

- **#76 source:** `78f3716f31403907b6ab254a86cf6df888e5ebfe`, branch `codex/enterprise-v3-audit-company-os-20261120`. Its 18 paths include the Corporate preview TSX/CSS, navigation routes, planner and architecture/permission documents. The PR has **no screenshot attachment**, and its own evidence says desktop/mobile visual acceptance is unverified. The planner is `PLAN_ONLY_NOT_CONNECTED`; there is no live organization login or permission scope.
- **#84 source:** `0fad7c44b3e1df61518864bd926226e38a65c78d`, branch `codex/academic-studio-v21-six-page-preview-20261120`. It changes one synthetic standalone HTML file with six switchable screens. The PR has **no screenshot attachment**; browser interaction, site build, accessibility and deployed preview remain unverified.
- **Related visuals from #83, not #76/#84:** The #83 current source SHA `3582c468823ede68b093aaab46ea352febac38df` contains 12 synthetic desktop/mobile screenshots and a browser results record. The audit describes these as static screenshots; they are useful comparison evidence, but must not be relabeled as #84 captures or real business UAT.

## Adopted direction versus visual approval

- **Product split already recorded:** student learning center belongs in the student view; Parent/Family OS is an explicit family view; Teacher/Admin use a controlled workspace. See the [#83 Founder decision record](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/FOUNDER_DECISIONS.md).
- **Visual treatment not approved by these PRs:** the existence of a Corporate OS route, a particular logo/wordmark, palette, card layout or six-screen design is not proof of visual approval.
- **Still only a concept:** #76 lifecycle planner and organization operations are not connected runtime behavior.
- **Not a live product:** #84 is synthetic HTML only; no login, API, database, payment or release connection is present.

## Screenshot inventory for Founder comparison

These are the #83 artifacts at its exact source SHA. Open each link to inspect; all images use synthetic content.

| View | Desktop | Mobile |
|---|---|---|
| Student Learning Center | [student-center-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/student-center-desktop.png) | [student-center-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/student-center-mobile.png) |
| Student Course Detail | [course-detail-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/course-detail-desktop.png) | [course-detail-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/course-detail-mobile.png) |
| Student Timetable & Booking | [student-timetable-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/student-timetable-desktop.png) | [student-timetable-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/student-timetable-mobile.png) |
| Parent Growth Report | [parent-growth-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/parent-growth-desktop.png) | [parent-growth-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/parent-growth-mobile.png) |
| Teacher Workspace | [teacher-workbench-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/teacher-workbench-desktop.png) | [teacher-workbench-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/teacher-workbench-mobile.png) |
| Teaching Administrator Workspace | [admin-workbench-desktop.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/admin-workbench-desktop.png) | [admin-workbench-mobile.png](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/admin-workbench-mobile.png) |

The #83 source also includes [preview-browser-results.json](https://github.com/yvettfang-netizen/phoenix/blob/3582c468823ede68b093aaab46ea352febac38df/docs/architecture/academic-studio-v21-p0-20261120/evidence/preview-browser-results.json) and six HTML preview files. The browser record is limited to the preview fixture.

## Founder decision checklist

Please record one choice per row; until then the PR remains open as visual evidence.

| Decision | Founder choice |
|---|---|
| Keep #76 Corporate OS planning preview as an internal reference, or archive without further visual work? | **PENDING** |
| Keep #84 six-screen HTML as an internal reference, or archive without adopting its visual treatment? | **PENDING** |
| Which #83 screens, if any, remain useful as layout references for the current Nova Hall implementation? | **PENDING** |
| Does any current official logo, palette or typography need a separate approved asset reference? | **PENDING** |
| Visual scope to compare: desktop/mobile layout, contrast/readability, brand, empty/error/loading states and role boundary visibility. | **PENDING** |

**Closure rule:** Do not close #76 or #84 until the original source and screenshot evidence are indexed, the Founder choice is recorded, and the historical branches remain available. A visual decision is not business UAT, identity/security approval, migration approval or deployment approval.
