---
phase: 2
plan: 3
wave: 3
depends_on: ["1", "2"]
files_modified: ["apps/engine/src/main.py", "apps/engine/src/schemas.py"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "FastAPI exposes endpoints to accept GeoJSON polygons"
    - "ARQ workers are integrated into the FastAPI routing to handle async risk simulations"
  artifacts:
    - "apps/engine/src/schemas.py exists"
---

# Plan 2.3: FastAPI Integration & Engine Endpoints

<objective>
Expose the Data Harvester and Inference engines via FastAPI. Create the necessary Pydantic schemas to validate incoming GeoJSON polygons and trigger the async ARQ worker.

Purpose: Connect the Next.js frontend to the Python processing core.
Output: API routes that accept boundaries, queue background jobs, and return job IDs for polling.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/src/main.py
- apps/engine/src/worker.py
- apps/engine/src/ee_harvester.py
- apps/engine/src/inference.py
</context>

<tasks>

<task type="auto">
  <name>Create Pydantic Schemas</name>
  <files>apps/engine/src/schemas.py</files>
  <action>
    Create `schemas.py`.
    Define a `PolygonRequest` Pydantic model that expects a valid GeoJSON polygon dict or a WKT string.
    Define a `JobResponse` model returning `{ "job_id": "string", "status": "queued" }`.
    AVOID: Complex geospatial validation at the Pydantic level; just ensure it's a well-formed dict/string and let Shapely/PostGIS handle the strict validation later.
  </action>
  <verify>uv run python -c "from src.schemas import PolygonRequest; print('Schemas valid')"</verify>
  <done>Pydantic models are ready for route validation.</done>
</task>

<task type="auto">
  <name>Wire FastAPI Endpoints to ARQ Worker</name>
  <files>apps/engine/src/main.py</files>
  <action>
    Update `src/main.py`.
    Import the ARQ redis connection pool logic (initialize it on FastAPI `lifespan` startup event).
    Create `POST /api/v1/projects/simulate`. It should accept `PolygonRequest`.
    Inside the route, enqueue the `simulate_risk` job (from Plan 1.3) passing the polygon data.
    Create `GET /api/v1/projects/simulate/{job_id}` to poll the ARQ job status and return the result if finished.
    AVOID: Running the `DataHarvester` or `BiomassEstimator` synchronously in the route! They MUST run inside the `simulate_risk` ARQ worker task.
  </action>
  <verify>uv run uvicorn src.main:app & (curl localhost:8000/api/v1/projects/simulate with a test payload)</verify>
  <done>FastAPI can accept a polygon and queue it for async background inference.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] A POST request returns a `job_id`.
- [ ] A GET request to the job endpoint returns the queued/completed status.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
