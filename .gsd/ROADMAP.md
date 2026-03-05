# ROADMAP.md

> **Current Phase**: Phase 3 (Probabilistic Risk Simulation)
> **Milestone**: v1.0 MVP

## Must-Haves (from SPEC)
- [x] Next.js + FastAPI Monorepo
- [x] PostGIS database configured
- [x] EE DataHarvester
- [x] Prithvi-EO-2.0 Biomass Inference
- [ ] MCMC Risk Engine (Encroachment, Fire, Degradation)
- [ ] Mapbox 3D Drawing & Confidence Ribbon UI

## Phases

### Phase 1: Infrastructure & Database Foundation
**Status**: ✅ Complete
**Objective**: Scaffold the monorepo, set up FastAPI, Next.js, and configure Supabase with the `carbon_projects` PostGIS table. Initialize Redis for async tasks.
**Requirements**: REQ-01, REQ-02, REQ-09

### Phase 2: Engine Core (Data Harvesting & Inference)
**Status**: ✅ Complete
**Objective**: Build the Python backend pipelines. This involves Earth Engine auth/fetching for Sentinel & GEDI, parsing into a 4D Data Cube, and running the Hugging Face Prithvi-EO PyTorch model.
**Requirements**: REQ-03, REQ-04

### Phase 3: Probabilistic Risk Simulation
**Status**: ⬜ Not Started
**Objective**: Develop the NumPy MCMC engine running 10,000 Monte Carlo iterations. Calculate State-transition probabilities for Fire, Encroachment, and Water Stress to derive a Carbon Credit Rating (AAA to C).
**Requirements**: REQ-05

### Phase 4: Full-Stack Integration & UI
**Status**: ⬜ Not Started
**Objective**: Expose the backend engines via async FastAPI webhooks. Build the Mapbox GL JS frontend for polygon drawing, poll for task completion, and render the Confidence Ribbon visualizing the MCMC simulation output vs. predicted sequestration.
**Requirements**: REQ-06, REQ-07, REQ-08
