# Education V7.1 route and hierarchy register

Updated 2026-12-05. This is the route-level companion for the existing PR #121 and refers to the consolidation evidence in [PR #126](https://github.com/yvettfang-netizen/phoenix/pull/126). Routes are bilingual under `/{locale}` (`zh` or `en`). The whole candidate remains `noindex`; a route returning 200 does not mean it is approved for production indexing.

## Resource navigation

| Route | Status | Evidence / boundary |
| --- | --- | --- |
| `/education` | Implemented and carrying forward #38/#121; V7.1 layout | Four categories: Hong Kong universities, Macao higher education, Hong Kong schools, overseas universities. Includes a read-only GET school search. Does not show service prices. |
| `/education/hong-kong-universities` | Implemented; eight official-source profiles linked | UGC-funded institution list and bilingual independent profiles. Other Hong Kong institutions are not described as UGC-funded; the directory is not yet complete. |
| `/education/universities/{hku,cuhk,hkust,polyu,cityuhk,hkbu,lu,eduhk}` | Implemented / carried forward from #38 | Stable institution entity IDs, bilingual names, official homepage/admissions links, source/verified/unknown field metadata, breadcrumbs and JSON-LD. Faculty, programme and cycle facts remain unverified unless a profile says otherwise. |
| `/education/schools` | Implemented; candidate records only | #38 search over the recorded EDB dataset: 3,496 source rows / 3,481 unique school-code/session keys. Supports keyword, stage, district, funding, operation, legal, curriculum, sort and bounded pagination in URL parameters. Candidate records remain non-public and noindex. |
| `/education/macao-universities` | Implemented as a verified official-source handoff; local profiles pending | Links to the Macao Education and Youth Development Bureau's Study in Macao directory in the selected language. Source inspected 2026-12-05. This site does not replicate the directory or infer programme, fee, eligibility or cycle facts. |
| `/education/overseas-universities` | Implemented as an explicit pending state | No locally curated overseas institution catalogue is published. The page gives an honest pending state and links to the existing admissions-planning route. No rankings or unverified schools are presented. |

The EDB data source and field mapping are recorded in `EDUCATION_PR38_SOURCE_RECHECK_20261104.md`. That recheck was on 2026-11-04; this redesign did not claim a new upstream fetch. The EDB source supports school name, district, stage, funding, gender, and safe official homepage. Curriculum, language, fees, legal/non-profit status and admission cycles are not inferred from that dataset.

## Education stages and services

| Bilingual route | Status | Notes |
| --- | --- | --- |
| `/education/kindergarten` | Implemented / carried forward #38 | Guidance page; school-specific requirements and cycles remain official-source dependent. |
| `/education/primary-schools` | Implemented / carried forward #38 | Guidance page; no invented ranking or universal application rules. |
| `/education/secondary-schools` | Implemented / carried forward #38 | Guidance page; curriculum labels are not inferred from school names. |
| `/education/subdegrees` | Implemented / carried forward #38 | Guidance page; articulation is not presented as automatic admission. |
| `/education/hong-kong-universities` | Implemented / carried forward #38 | Official UGC list and profile links; not a complete faculty or programme catalogue. |
| `/education/postgraduate` | Implemented service detail | Approved master's package detail remains here, not on the home page. Every published amount is governed by `EDUCATION_SERVICE_PRICING_FOUNDER_REVIEW_20261128.md`. |
| `/education/undergraduate` | Implemented service detail | Existing approved undergraduate package detail is retained. Institution eligibility is assessed individually; no admissions guarantee. |
| `/education/global` | Implemented / carried forward #38 | Global pathway guidance; country coverage is not a partner list or a claim of complete university data. |
| `/education/academic-support` | Implemented service detail | Academic development packages and qualification notes remain on this service route. |
| `/education/hk-admissions` | Implemented service and package detail | #121 school-entry, undergraduate, master's, doctoral and bespoke service content is retained. |
| `/education/overseas-admissions` | Implemented service detail | Existing US/UK/Australia/Canada planning remains; partner identities are not claimed without verification. |
| `/education/research-collaboration` | Implemented service detail | International research collaboration content remains; professor, topic, fee and delivery must be confirmed before contracting. |
| `/education/signature` | Implemented service detail | Bespoke admissions and approved fees retained; eligibility and written scope controls remain. |
| `/education/doctoral` | Implemented service detail | Doctoral/advanced planning remains; programme-specific requirements are not inferred. |
| `/education/application-fees` | Implemented service detail | Application journey and service-fee content remains. |
| `/education/academy` | Implemented public product entry; runtime blocked for real role sign-in verification | Uses the existing Phoenix Core login URL generator. The external Core origin may be absent; teacher/student workspaces are feature-gated to a local development pilot. Do not call it a production-open workspace. |
| `/education/free-assessment` | Implemented preview-gated route | Hidden by default; no student/customer record creation is claimed. |

## Askwise Island product entries

| Entry | Public display | Route / status | Scope boundary |
| --- | --- | --- | --- |
| Student Application Hub | 启明塔 · NOVA BEACON; planning, profile, applications, progression | Reuses `/zh/family-center/student-application` and `/en/family-center/student-application` from PR #122. PR #122 is still open/Draft and not in `main`; this PR #121 candidate shows a disabled “开启升学之旅 →” action with a pending label. | The link appears only when `STUDENT_APPLICATION_HUB_ENTRY_ENABLED`, `STUDENT_APPLICATION_HUB_ENABLED`, `STUDENT_HUB_PRIVATE_WEB_ENABLED`, the existing Canonical/Family flags, a private worker binding and a valid HTTPS runtime origin all pass. Page/API authorization and data handling stay in #122; no copy of its profile, file upload, review, history or report code is added here. |
| Nova Hall | 启明堂 · NOVA HALL; courses, mentors, teaching, growth | Existing `novaHallLoginHref()` Core URL generation; current candidate has no configured live role runtime, so the button remains closed unless the existing official Core link is configured. | Existing session and teacher/student authorization stay in Core. |
| ASKWISE Gate | 问思门 · ASKWISE; ask, think, reflect, explore | No authenticated ASKWISE route is connected in this candidate; “开启问思之旅 →” is disabled and labeled pending. | No second account or permission system. |

All three entries use custom champagne-gold inline SVG architecture icons and share the same responsive three-card layout. The supplied official Askwise Island / Four Seas and Eight Wilds map is included without cropping or repainting at `public/images/education-v3/askwise-island-official-map.png` (SHA-256 `CA7ED13FB2BB0D475B17E16E73CE018C48082050A48162EF67F587C2B85B0681`). The lighthouse on the map is named Nova Beacon in the page copy; the original art's composition and Aoyu are unchanged. No fourth building, account system, database or API is introduced by #121.

## Institution-to-cycle hierarchy

The preserved #38 university records and profile pages currently cover the **University** node for eight Hong Kong UGC-funded institutions. V7.1 adds typed `EducationFaculty` / `EducationDepartment` nodes and their stable parent entity IDs to the in-memory schema. No faculty or department rows are seeded. `EducationProgramme` supports institution, optional faculty and department parent IDs; `AdmissionCycle` aliases the existing source-backed `ProgrammeCycle` contract.

| Level | Status | Route / data boundary |
| --- | --- | --- |
| University | Implemented for eight HK UGC institutions | `/education/universities/{slug}`; official identity and admissions links, with unknown fields explicitly recorded. |
| Faculty / School | Schema supported; records and pages pending | No verified faculty/School dataset is seeded. |
| Department | Schema supported; records and pages pending | No verified department dataset is seeded. |
| Programme | Model supported; catalog intentionally hidden | `/education/programmes` returns 404 because no programme has field-level verified source data. `EDUCATION_PROGRAMMES` is empty. |
| AdmissionCycle | Type supported; records and pages pending | No cycle is seeded; opening dates, deadlines and current availability cannot be inferred. |

Consequently, Faculty, Department, Programme and AdmissionCycle are **not represented as opened routes**. The hierarchy is prepared in the model, while all empty/unverified levels stay absent from navigation, SEO and sitemap.

## Other public and runtime routes

| Route | Status |
| --- | --- |
| `/education/programmes` | Intentionally hidden / 404 until a source-verified programme exists. |
| `/education/schools/{slug}` | Not implemented; do not link as an open route. |
| `/education/universities/{slug}/faculties/{faculty}` | Not implemented; parent hierarchy and route wait for verified faculty data. |
| `/academy/{teacher,student}` | Implemented development-only pilot surfaces; no production user-role verification. |
| `/api/academy/{operation}` | Implemented, fail-closed and feature-gated; real provider and Core session checks remain externally blocked. |
| `/api/free-education-assessment` | Preview-only; not a production submission/CRM flow. |

The real Core origin/provider and live teacher, student, no-permission, expired and revoked accounts were not available for browser verification in this candidate environment. These identity cases remain `RUNTIME_BLOCKED`; the visible product copy must not claim otherwise. No database migration is introduced by the hierarchy schema change.
