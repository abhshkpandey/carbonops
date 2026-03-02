---
phase: 1
plan: 3
wave: 3
depends_on: ["2"]
files_modified: ["apps/engine/pyproject.toml", "apps/engine/src/worker.py"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "An async worker system exists to handle long-running Earth Engine/PyTorch tasks"
  artifacts:
    - "apps/engine/src/worker.py exists"
---

# Plan 1.3: Async Compute Configuration

<objective>
Initialize Redis and the ARQ framework (or Celery) within the FastAPI backend to support the 4D Data Cube generation and 10k MCMC iterations.

Purpose: Prevent HTTP timeouts during 10-minute ML inference tasks.
Output: A working background task queue system.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/pyproject.toml
</context>

<tasks>

<task type="auto">
  <name>Set up ARQ and Redis</name>
  <files>apps/engine/pyproject.toml, apps/engine/src/worker.py</files>
  <action>
    Install `arq` and `redis` via `uv add arq redis`. (ARQ is preferred over Celery for async FastAPI due to better asyncio native support).
    Create `src/worker.py` configuring an ARQ `Worker` instance pointing to a local Redis instance (which comes bundled with `npx supabase start`).
    Create a dummy task `async def simulate_risk(ctx, polygon: str) -> dict:` that sleeps for 5 seconds and returns a dummy result.
    AVOID: Using Celery if ARQ is available, as Celery is heavier and less native to asyncio.
  </action>
  <verify>Run the ARQ worker process `uv run arq src.worker.WorkerSettings` successfully.</verify>
  <done>Async worker boots and can connect to Redis.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] A background task can be queued and executed by ARQ.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
