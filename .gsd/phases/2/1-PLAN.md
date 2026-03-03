---
phase: 2
plan: 1
wave: 1
depends_on: []
files_modified: ["apps/engine/src/ee_harvester.py", "apps/engine/pyproject.toml"]
autonomous: true
user_setup:
  - service: "Google Earth Engine"
    why: "Required for downloading satellite imagery (Sentinel-1, Sentinel-2, NASA GEDI)"
    env_vars:
      - name: "EE_PROJECT_ID"
        source: "Google Cloud Console -> IAM & Admin -> Settings"
      - name: "EE_PRIVATE_KEY_JSON"
        source: "Google Cloud Console -> IAM & Admin -> Service Accounts -> Create Key (JSON). The raw string or path."

must_haves:
  truths:
    - "The earthengine-api python package is installed via uv"
    - "A DataHarvester class can authenticate with EE and fetch a 4D Data Cube"
  artifacts:
    - "apps/engine/src/ee_harvester.py exists"
---

# Plan 2.1: Earth Engine Data Harvester

<objective>
Implement the `DataHarvester` class in Python to authenticate with Google Earth Engine (EE) and fuse Sentinel-1 (SAR), Sentinel-2 (Optical), and NASA GEDI (LiDAR) data into a structured 4D Data Cube (NumPy/Xarray).

Purpose: This is the critical data ingestion pipeline that feeds the AI inference engine.
Output: A Python module capable of taking a GeoJSON polygon and returning a multi-band data cube.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/pyproject.toml
</context>

<tasks>

<task type="auto">
  <name>Install Earth Engine API</name>
  <files>apps/engine/pyproject.toml</files>
  <action>
    Run `uv add earthengine-api xarray` in `apps/engine`.
    AVOID: Using pip directly; maintain the `uv` lockfile to prevent GDAL/GeoPandas binary clashes.
  </action>
  <verify>cd apps/engine && uv run python -c "import ee, xarray; print('EE imported')"</verify>
  <done>Earth Engine API and Xarray are available in the engine environment.</done>
</task>

<task type="auto">
  <name>Implement DataHarvester Class</name>
  <files>apps/engine/src/ee_harvester.py</files>
  <action>
    Create `ee_harvester.py`. 
    Implement a `DataHarvester` class with an `__init__` that authenticates via `ee.Initialize(project=os.getenv('EE_PROJECT_ID'))`.
    Implement an async or sync method `fetch_data_cube(self, geojson_polygon: dict, start_date: str, end_date: str) -> dict:`
    Inside `fetch_data_cube`, query:
    1. 'COPERNICUS/S2_SR_HARMONIZED' (Optical)
    2. 'COPERNICUS/S1_GRD' (SAR)
    3. 'LARSE/GEDI/GEDI02_A_002_MONTHLY' (Proxy for Canopy/Biomass)
    Because actual EE to NumPy extraction can timeout, implement a dummy Xarray/Dict response containing synthetic metadata representing the fused 4D cube for the MVP, with commented-out actual EE `getRegion` or `geemap` extraction logic.
    AVOID: Blocking the main thread with heavy EE downloads in the MVP; mock the final NumPy array byte return but keep the EE API query structure intact for structural validation.
  </action>
  <verify>uv run python -c "from src.ee_harvester import DataHarvester; h = DataHarvester(); print(h)" (requires EE env vars to fully test init)</verify>
  <done>DataHarvester is implemented and logically sound for fetching the three satellite sources.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `earthengine-api` is locked in `pyproject.toml`.
- [ ] `DataHarvester` exposes the `fetch_data_cube` method.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
