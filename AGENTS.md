# AGENTS.md instructions for C:\Users\garya\OneDrive\Documents\StoryLineOS\VMF-APP\dev-v1\VMF-v-1-client

## Operating Principles (Non-Negotiable)

1. Don't assume. Don't hide confusion. Surface tradeoffs.
2. Minimum code that solves the problem. Nothing speculative.
3. Touch only what you must. Clean up only your own mess.
4. Define success criteria. Loop until verified.

## Mandatory release hygiene review

Apply this to every code review and handover, including uncommitted work. Report each check as PASS, FAIL or UNVERIFIED with evidence. An unresolved material finding blocks release clearance. Never infer clearance from a green test suite.

1. Reconcile both repositories against HEAD, including staged, unstaged, untracked, renamed and deleted files. Inspect ignored inputs, public directories, build scripts, deployment configuration and copy rules. Classify temporary tools, logs, local data, generated files, backups and unexplained names. Require functional names and a maintained caller. Identify inherited items separately. Never delete by filename alone.
2. Inspect new and changed code, Help, configuration and fixtures for credentials, personal paths or names, emails, endpoints, tenant or revision identifiers, fixed dates, environment labels, provider identifiers, prices, budgets and limits. Redact sensitive results. Distinguish contractual constants from deployment settings. Require a named authoritative configuration source, validation and safe failure for changeable values.
3. Verify the actual deliverable in isolation. For client changes inspect the production asset graph and bundled content with mock opt-in set and an adverse inherited NODE_ENV, including fixture identifiers and private text. For API changes reconcile image or host inputs against intended runtime files, including hidden and ignored paths. State which checks used a built artifact and which used only source rules. Keep diagnostics and raw evidence outside repositories. Never deploy to prove cleanliness.
4. Add repeatable negative tests for discovered gaps. Record commands, reviewed source identity, artifact inventory, unresolved exceptions and owners. Independently recheck after corrections. Include a distinct release hygiene verdict and limitations in the review and Human Comprehension Plan.

## Repository Housekeeping

- Keep raw server/test/build captures and temporary diagnostic tools outside this repository, under C:\Dev\StoryLineOS\VMF-Evidence in a dated workstream folder. Do not redirect output into root log files. Generated analysis caches may be recreated by their tools.
- Keep source/tests in src/, assets in public/, maintained scripts/, dependencies node_modules/, Git metadata and existing environment/build/test/lint/tooling settings. The retired copy_paste.sh refuses direct copies. Approved release commands require STORYLINE_RELEASE_ROOT and use scripts/build-release.mjs. Housekeeping never authorizes a release.
- docs/help/ contains application-imported articles, images and publication metadata. It is a required build input, including ignored files. Retain dist/ for existing preview and release-copy commands. Canonical project planning/reference documentation remains in ../docs/.
- Historical logs, caches and local verification evidence were preserved in the [6 November 2026 client cleanup record](C:/Dev/StoryLineOS/VMF-Evidence/workspace-cleanup/2026-11-06-client-cleanup/README.md).

## Super Admin Page Standard

- Super Admin management and catalogue pages must follow `docs/design-system/super-admin-management-page-standard.md`.
- Use `src/pages/SuperAdminCustomers/` as the reference implementation for layout, interaction, component decomposition, modal workflows, table behavior, responsive behavior, and regression scope unless a documented exception is explicitly approved.
- Prefer adapting that standard over creating a new page-specific pattern.

## New Sprint Thread Preflight (Mandatory)

- Every sprint agent must follow the [workspace HCP standard](../AGENTS.md#human-comprehension-plan-for-every-sprint-mandatory) and [shared template](../docs/references/templates/human-comprehension-plan-template.md) in the parent VMF workspace. Update the sprint’s single numbered plan after each change, verification and review. For each file, trace the user or system event through the handler or component to the visible result, state or API effects, failure behaviour and evidence.

- Every new frontend sprint thread starts with the root [Sprint Engineering Preflight Standard](../docs/references/sprint-engineering-preflight-standard.md), not with code edits.
- Complete the preflight template under `../docs/generated/harness-runs/<workstream>/<date>-<slug>/` before implementation. A prior thread, prior summary, or passing build does not replace this step.
- The frontend preflight must audit route peers, shared components, design tokens, state/query patterns, accessibility primitives, responsive behavior, tests, direct-route guards, and the authenticated browser surface.
- Do not add new UI structure, CSS scales, terminology, navigation, or abstractions until the audit records the existing anchor and the pre-edit evaluator returns `PASS`.
- Use the closeout template to separate local tests, lint/build, browser, deployment, production, and Product acceptance evidence.

## Runtime Control Contract Quality Gate

- For Runtime Control governance, audit, lifecycle, activation, validation, dependency-lock, seed, or mock/API work, apply `../docs/references/runtime-control/runtime-control-contract-quality-gate.md` before coding and again before handoff.
- Load `front-end-developer`, `frontend-api-integration` for API/mock work, `ui-ux` for visual/layout changes, `vmf-client-test-coverage` for tests, and the client `pr-reviewer` before signoff.
- Build a short contract map before implementation: page/component state, client constants, RTK Query endpoint shape, mock behavior, cache invalidation, backend registry/fixture source, tests, and manual QA route.
- UI hiding is never enough. Direct routes, payload builders, and mock mutations must reject invalid lifecycle/governance operations with the same class of error as the live API.
- Audit/registry/filter constants must align with the API and seed guard. Do not add client-only audit actions, resource types, event keys, categories, severities, or lifecycle statuses.
- Final client handoff must state the focused Vitest/build commands, `git diff --check`, browser/manual QA status when relevant, and which quality-gate surfaces were checked.

## Current governed cross-layer intake — 2026-08-14

- SS-012's pure backend `composition-lineage-and-fixture-hardening` slice is now verified in exactly two API files: focused composition tests 12/12, adjacent API regression 248/248, syntax/diff checks, and independent evaluator PASS at `0.99`. The later live-bridge identity/governance slice passed at `0.97`, and the Markdown duplicate-content slice passed at `0.96` with bridge `37/37` and focused nine-suite regression `328/328`. No client slice is authorized by those backend results; structured YAML/JSON alias strictness and real persistence remain separate backend gates.
- Do not add readiness copy, response-shape, RTK Query, mock/live parity, or customer UI for SS-012 until a separate provider/GRR/API contract authorizes it and the backend persistence gate is verified.
- No client-only projection may substitute for server-owned fact admission, attribution, claim-permission, provider safety, or manifest enforcement. If SS-012 later changes the API shape, map constants, endpoint shape, mock/live parity, cache/refetch behavior, direct-route guards, error states, accessibility, and authenticated manual route after the backend contract is accepted.

## SS-013 seed-import closeout — 2026-08-20

- The client-side Audit Logs parity update for VMF v3.1.2 is included in the completed SS-013 change set. The focused client parity test passed, and the owner has confirmed the committed application builds.
- Canonical evidence is `../docs/generated/harness-runs/ss-013/2026-08-20-vmf-v3-1-2-import/`; this sprint did not claim browser rendering, deployment, production, Help, or customer-visible behavior.
- Do not add client-only audit actions or reinterpret the persisted seed result; the API-owned audit registry remains authoritative.

## SS-013 amended section-generation seed compatibility — 2026-08-21

- No client code or client seed constants were changed. The API importer guard confirmed the amended workflow execution contexts and UI action records are already represented by the existing client Framework Package editor contract.
- The authorized API-side in-place replacement is now complete; the amended package has 28 workflow bindings and the canonical UI Contract has 10 actions, including `GENERATE_SECTION` and `REGENERATE_SECTION`. The amended-pack evidence and the remaining no-browser/no-deployment boundary are recorded in `../docs/generated/harness-runs/ss-013/2026-08-21-section-generation-seed-amendment/`.
- No client behavior claim is made beyond the existing contract surface; browser rendering, deployment, production, Help, and Product acceptance remain separate evidence classes.

## Skills
A skill is a set of local instructions to follow that is stored in a `SKILL.md` file. Below is the list of skills that can be used. Each entry includes a name, description, and file path so you can open the source for full instructions when using a specific skill.

### Available skills
- skill-creator: Guide for creating effective skills. Use when users want to create or update a skill that extends Codex capabilities. (file: C:/Users/garya/.codex/skills/.system/skill-creator/SKILL.md)
- skill-installer: Install Codex skills into `$CODEX_HOME/skills` from curated or GitHub sources. Use when users ask to list/install skills. (file: C:/Users/garya/.codex/skills/.system/skill-installer/SKILL.md)
- frontend-design: Design and build production-grade React components/pages using the VMF design system, token architecture, and component library. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/front-end-designer/SKILL.md)
- front-end-developer: Review and implement enterprise-quality frontend code with React/JS/CSS, Redux Toolkit, RTK Query, testing, and accessibility best practices. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/front-end-developer/SKILL.md)
- frontend-api-integration: Build and maintain frontend API integration layers, auth/session handling, contract alignment, and API testing patterns. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/frontend-api-integration/SKILL.md)
- pr-reviewer: Review pull request diffs with structured feedback on behavior, quality, security, tests, and maintainability. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/pr-reviewer/SKILL.md)
- prd: Generate product requirements documents (PRDs), including discovery questions and structured requirement output. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/prd-writer/SKILL.md)
- technical-writer: Convert PRDs into implementation-ready technical specifications with architecture, API, testing, rollout, and traceability. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/technical-writer/SKILL.md)
- ui-ux-expert: Review UI/UX design and implementation quality against VMF token system, theming, component reuse, and accessibility standards. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/ui-ux/SKILL.md)
- api-contract-openapi-engineer: Engineer backend API contracts from requirements into OpenAPI specs and implementation plans. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/api-contract-openapi-engineer/SKILL.md)
- auth-security-engineer: Implement and review API authentication, authorization, and security controls in Node/Express services. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/auth-security-engineer/SKILL.md)
- backend-developer: Build and maintain backend Node/Express features, architecture, and service-layer integrations. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/backend-developer/SKILL.md)
- lang-chain-graph-expert: Design and implement LangChain/LangGraph agent workflows, orchestration, and evaluation patterns. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/lang-chain-graph-expert/SKILL.md)
- mongo-db-developer: Design MongoDB schemas, indexes, and query patterns for scalable backend data access. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/mongo-db-developer/SKILL.md)
- pr-reviewer (api): Review API/backend pull requests for correctness, regressions, security, and test coverage. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/pr-reviewer/SKILL.md)
- prd-writer (api): Produce backend-oriented PRDs with technical scope, requirements, and acceptance criteria. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/prd-writer/SKILL.md)
- technical-writer (api): Convert backend PRDs into implementation-ready technical specs with architecture and rollout detail. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/technical-writer/SKILL.md)
- test-engineer-node: Create and maintain Node.js backend test suites, fixtures, and quality gates. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/test-engineer-node/SKILL.md)
- vmf-api-test-coverage: Comprehensive VMF API/backend regression coverage for Jest/Supertest route tests, Mongoose persistence, Runtime Control lifecycle contracts, audit assertions, unique-index race tests, and mock/API parity fixtures. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-api/.git/skills/vmf-api-test-coverage/SKILL.md)
- vmf-client-test-coverage: Comprehensive VMF client/frontend regression coverage for Vitest, Testing Library, RTK Query mocks, Runtime Control lifecycle matrices, editor action states, cache invalidation, and mock/live parity. (file: C:/Users/garya/OneDrive/Documents/StoryLineOS/VMF-APP/dev-v1/VMF-v-1-client/.git/skills/vmf-client-test-coverage/SKILL.md)

### How to use skills
- Discovery: The list above is the skills available in this session (name + description + file path). Skill bodies live on disk at the listed paths.
- Trigger rules: If the user names a skill (with `$SkillName` or plain text) OR the task clearly matches a skill's description shown above, you must use that skill for that turn. Multiple mentions mean use them all. Do not carry skills across turns unless re-mentioned.
- Missing/blocked: If a named skill is not in the list or the path cannot be read, say so briefly and continue with the best fallback.
- How to use a skill (progressive disclosure):
  1) After deciding to use a skill, open its `SKILL.md`. Read only enough to follow the workflow.
  2) When `SKILL.md` references relative paths (for example `scripts/foo.py`), resolve them relative to the skill directory listed above first, and only consider other paths if needed.
  3) If `SKILL.md` points to extra folders such as `references/`, load only the specific files needed for the request; do not bulk-load everything.
  4) If `scripts/` exist, prefer running or patching them instead of retyping large code blocks.
  5) If `assets/` or templates exist, reuse them instead of recreating from scratch.
- Coordination and sequencing:
  - If multiple skills apply, choose the minimal set that covers the request and state the order used.
  - Announce which skill(s) are being used and why (one short line). If skipping an obvious skill, state why.
- Context hygiene:
  - Keep context small: summarize long sections instead of pasting them; only load extra files when needed.
  - Avoid deep reference-chasing: prefer opening only files directly linked from `SKILL.md` unless blocked.
  - When variants exist (frameworks, providers, domains), pick only relevant reference files and note that choice.
- Safety and fallback: If a skill cannot be applied cleanly (missing files, unclear instructions), state the issue, choose the next-best approach, and continue.
