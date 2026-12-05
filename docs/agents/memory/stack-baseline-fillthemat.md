---
name: stack-baseline-fillthemat
description: "User's preferred stack/style comes from ~/Code/fillthemat — Bun, TS strict, Postgres, Zod 4, Vitest, thin routes, hyphenated files"
metadata:
  node_type: memory
  type: user
  originSessionId: 3d504ff6-39bb-4bd8-8df4-dd455f02f420
  modified: 2026-12-05T15:56:52.359Z
---

The user's comfortable stack and style baseline is their repo `~/Code/fillthemat` (CODING_STANDARDS.md there is the reference): Bun + TypeScript strict, Postgres (Supabase in that repo), Zod 4, Vitest (`*.test.ts` / `*.integration.test.ts`), `bun fmt`/`bun lint` configured in bunfig.toml, lowercase-hyphenated filenames, thin HTTP routes that never import db code, race-prone writes in one transaction or a plpgsql function, typed `{ok:false, code}` failures, and one-line JSON error logs.

**How to apply:** Default to this stack for new projects unless told otherwise. For gatehouse, see [[hackathon-eod-submission]].
