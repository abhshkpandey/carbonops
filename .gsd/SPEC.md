# SPEC.md — Project Specification

> **Status**: `FINALIZED`

## Vision
To build the MVP for "CarbonOps," a forest digital twin and risk-rating engine that serves as a high-performance, B2B SaaS + Consulting hybrid platform. It will act as a Technical Command Center for industrial decarbonization, empowering Project Developers (particularly with India-specific compliance in mind) to assess and derisk carbon projects.

## Goals
1. **Infrastructure & Architecture**: Establish a monorepo setup with a Next.js 16 (App Router) frontend and a Python FastAPI backend microservice.
2. **Geospatial Processing**: Implement an Earth Engine data pipeline to fuse Sentinel-1, Sentinel-2, and NASA GEDI data into 4D Data Cubes.
3. **AI Inference**: Integrate the `ibm-nasa-geospatial/Prithvi-EO-2.0-600M` model via PyTorch to predict biomass.
4. **Probabilistic Risk Engine**: Create a NumPy-based MCMC engine (10,000 iterations) to evaluate Markov state-transition probabilities for land-use change risks, generating a "Carbon Credit Rating" (AAA to C).
5. **Interactive Dashboard**: Construct a 3D Mapbox GL JS UI allowing users to draw polygons, trigger async webhook simulations, and visualize results via a "Confidence Ribbon" chart.
6. **Data Collection & PDF Reporting**: Collect extensive company/consultant metadata, track specific lat/long via geocoder, and generate branded Alethe Consulting PDF reports from an Admin history panel.

## Non-Goals (Out of Scope)
- Full production deployment with redundant global load balancing (MVP scope).
- Integration of other foundation models beyond Prithvi-EO-2.0 for the MVP.
- Complex user authentication, billing, or multi-tenant SSO setup in this initial iteration.
- Real-time live satellite feeds (relying on point-in-time snapshots).

## Users
- **Primary Persona**: Carbon Project Developers.
- **Value Proposition**: A strong moat centered around local India-specific compliance and deep technical assurance for carbon credit quality.

## Constraints
- **Technical**: Supabase with PostGIS for the database, FastAPI with Celery/ARQ + Redis for async tasks.
- **Risks Modeled**: Encroachment (Roads), Fire (Climate), and Degradation (Water Stress).

## Success Criteria
- [ ] Scaffolded Next.js and FastAPI monorepo structure.
- [ ] Supabase `carbon_projects` table initialized with PostGIS geometries.
- [ ] Working DataHarvester class authenticating and pulling EE data for a test polygon.
- [ ] Prithvi-EO-2.0 inference pipeline successfully running on a harvested data cube.
- [ ] MCMC simulation producing a risk-adjusted rating (AAA to C) based on input probabilities.
- [ ] Frontend successfully sending a polygon to the backend, tracking async task status, and rendering the Confidence Ribbon chart.
- [ ] User Registration captures extended company and representative metadata.
- [ ] Map includes UI to center on address/coordinates automatically.
- [ ] Pre-simulation form captures project name, consultant, client, and turnover.
- [ ] Admin panel lists all past simulations for the company.
- [ ] PDF generation synthesizes all data, charts, and map with Alethe Consulting branding.
