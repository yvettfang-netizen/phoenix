# CI V2 G06 Docs-only Event Probe

Temporary, non-runtime documentation-only acceptance probe.

This file intentionally uses the candidate policy's allowlisted `docs/handoff/` prefix. It contains no application source, workflow, repository configuration, database migration, or runtime change.

Expected candidate Router result:
- Classification: `DOCS_ONLY`
- Selected modules: empty
- Fallback workflows: empty
- Workflow fallback required: `false`
- Applicable Gate checks: the six always-required Canonical control and legacy checks
- Remaining 42 catalog checks: `NOT_APPLICABLE` when the evidence and policy support that result

This probe is for G06 real pull-request event validation only. Do not merge this probe into the CI V2 candidate branch. Close the probe pull request after collecting the real event and Gate evidence.
