#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the registries, the gates, and the task tree"
"""
Audits the repository invariants no other gate covers, as the
`repo:audit` task the `🦈 Audit` row runs, through the checks `Audit` in
`tidemark.tooling.repo` lists. Each finding prints as an annotation, and the
task exits nonzero where any is an error.
"""

from tidemark.tooling.repo.audit import Audit

if __name__ == "__main__":

    findings = Audit().findings
    for finding in findings:
        print(finding.annotation)
    raise SystemExit(any(finding.level == "error" for finding in findings))
