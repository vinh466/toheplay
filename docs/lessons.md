# Lessons learned

Append-only. Each lesson: date, what happened, the lesson, and a link to its evidence (a plan log, an incident, an
ADR). Do not rewrite an old lesson; add a new one that refers to it.

v1's lessons are in [v1 PRD §21](../archive/v1/tohe-PRD.md#21-lessons-learned). Read them before redesigning the same
area; they are not copied here.

## Rebuild

- **2026-12-07. Drift is designed out, not audited out.** v1's specs carried status tags and a status table that
  contradicted the ADRs (v1 PRD §22.8), and an owner decision on UAT never reached the spec (§22.3). The rebuild keeps
  status only in `plans/`, records owner decisions in the change that acts on them, and checks IDs and links in CI.
  Evidence: ADR-0001.
