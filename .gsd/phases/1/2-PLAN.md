---
phase: 1
plan: 2
wave: 2
depends_on: ["1"]
files_modified: ["supabase/migrations/20260302_init_postgis.sql", "apps/engine/pyproject.toml", "apps/engine/src/database.py"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "PostGIS extension is enabled on the Supabase database"
    - "A carbon_projects table exists with GEOGRAPHY(POLYGON, 4326) and JSONB columns"
    - "FastAPI backend has geospatial dependencies installed via uv in the correct order"
  artifacts:
    - "supabase/migrations/*_init_postgis.sql exists"
    - "apps/engine/src/database.py exists"
---

# Plan 1.2: PostGIS DB & Backend Integration

<objective>
Configure the Supabase database with the required PostGIS structures and set up the FastAPI backend to securely connect and interact with it.

Purpose: Enable spatial queries and risk data storage for the CarbonOps engine.
Output: Supabase migrations applied and SQLModel/SQLAlchemy connection established in FastAPI.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- .gsd/DECISIONS.md
</context>

<tasks>

<task type="auto">
  <name>Initialize Supabase and PostGIS Migration</name>
  <files>supabase/config.toml, supabase/migrations/20260302_init_postgis.sql</files>
  <action>
    Run `npx supabase init` at the workspace root to create local docker configuration.
    Create a new migration file.
    Define SQL to: 1) Enable `postgis` extension. 2) Create `carbon_projects` table (Columns: id uuid, name text, geom geometry(POLYGON, 4326), risk_results jsonb, created_at timestamptz).
    Start local supabase `npx supabase start`.
    AVOID: Doing this manually via the UI; we need the schema locally version-controlled.
  </action>
  <verify>npx supabase status shows running containers and migration applied.</verify>
  <done>Local Supabase instance is running with the PostGIS table available.</done>
</task>

<task type="auto">
  <name>Install Geospatial Python Dependencies via uv</name>
  <files>apps/engine/pyproject.toml</files>
  <action>
    Using `uv add`, install Dependencies in THIS STRATEGIC ORDER (as per DECISIONS.md):
    1. `uv add torch` (to lock numpy/binary versions first)
    2. `uv add geopandas rasterio shapely`
    3. `uv add sqlalchemy geoalchemy2 psycopg2-binary`
    AVOID: Installing everything in one command, which can cause GDAL/Numpy binary clashes.
  </action>
  <verify>cd apps/engine && uv run python -c "import torch, geopandas, rasterio; print('Success')"</verify>
  <done>All heavy ML and GIS dependencies coexist peacefully.</done>
</task>

<task type="auto">
  <name>Set up FastAPI Database Connection</name>
  <files>apps/engine/src/database.py</files>
  <action>
    Create a SQLAlchemy async engine connection in `database.py` that points to the local Supabase PostgreSQL database URL.
    Define the `geoalchemy2` models corresponding to the `carbon_projects` table.
    AVOID: Synchronous database calls; use `asyncpg` or `psycopg` async drivers.
  </action>
  <verify>Run the FastAPI app and test that it boots without connection errors to DB.</verify>
  <done>FastAPI can speak PostGIS to Supabase.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Supabase local contains the `carbon_projects` table with a `geom` column.
- [ ] PyTorch and GeoPandas load without DLL/binary errors.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
