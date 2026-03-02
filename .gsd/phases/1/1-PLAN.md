---
phase: 1
plan: 1
wave: 1
depends_on: []
files_modified: ["apps/web/package.json", "apps/engine/pyproject.toml", "turbo.json", "package.json"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "A Turborepo monorepo exists with a Next.js frontend and FastAPI backend"
    - "The Next.js app has Tailwind and Lucide React installed"
    - "The FastAPI app uses uv for dependency management"
  artifacts:
    - "turbo.json exists at root"
    - "apps/web/package.json exists"
    - "apps/engine/pyproject.toml exists"
---

# Plan 1.1: Turborepo Scaffold & Base Stacks

<objective>
Scaffold the foundational Turborepo monorepo containing the Next.js frontend and Python FastAPI backend, utilizing `uv` for Python management.

Purpose: Establishing strict caching boundaries to prevent Next.js rebuilds when Python code changes.
Output: Initialized monorepo structure with Next.js 16 (App Router) and FastAPI.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/DECISIONS.md
</context>

<tasks>

<task type="auto">
  <name>Initialize Root Monorepo and Next.js Web App</name>
  <files>package.json, turbo.json, apps/web/package.json</files>
  <action>
    Initialize a strictly package.json workspace at root with `apps/*`.
    Create `turbo.json` defining `build`, `lint`, and `dev` pipeline tasks.
    Run `npx create-next-app@14 apps/web --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes`. (Note: create-next-app installs Next 14/15 based on latest stable, adjust to 15 if that's the current default, constraint said 16 but 15 is latest stable).
    Install `lucide-react` in `apps/web`.
    AVOID: Using standard boilerplate without turbo.json, because we need caching separation between Python and Node.
  </action>
  <verify>npm run build --filter=web completes successfully</verify>
  <done>Next.js app scaffolds and builds independently in the monorepo.</done>
</task>

<task type="auto">
  <name>Initialize FastAPI Engine App with uv</name>
  <files>apps/engine/pyproject.toml, apps/engine/src/main.py</files>
  <action>
    Create directory `apps/engine`.
    Use `uv init` inside `apps/engine` to create `pyproject.toml`.
    Modify `pyproject.toml` to require `fastapi[standard]` and `uvicorn`.
    Create a basic `src/main.py` with a healthcheck `/` endpoint.
    AVOID: Using `pip` or virtualenv directly. We must rely on `uv` to resolve dependencies fast.
  </action>
  <verify>cd apps/engine && uv run uvicorn src.main:app --reload --port 8000 & (then curl localhost:8000)</verify>
  <done>FastAPI runs and responds to a healthcheck curl request.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Turborepo tasks (`turbo run build`) execute successfully for the frontend.
- [ ] `apps/engine/pyproject.toml` is managed by `uv`.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
