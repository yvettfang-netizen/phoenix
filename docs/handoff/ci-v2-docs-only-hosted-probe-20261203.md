# CI V2 docs-only hosted probe

This file is non-runtime documentation used to verify PR #131 routing against
an isolated comparison base with the same CI implementation tree. The probe
does not change a workflow, dependency, test, migration, or product runtime.

Acceptance depends on a real `pull_request` run and its exact Head/Base SHA,
not on this note or a local Router result.

The second documentation commit creates the synchronize event after PR #131
has been retargeted to the candidate comparison base.

The follow-up acceptance pass compares against candidate `4ac7618`, which
includes per-workflow fallback selection. This documentation update leaves
that candidate implementation unchanged.

The synchronized PR event on this comparison base is the acceptance probe.

The final comparison includes the empty Website matrix placeholder fix.

This synchronize event verifies the fixed candidate against a docs-only diff.
