# DECISIONS.md

## Architectural Decision Records (ADR)

*Logs major technical decisions.*

## Phase 1 Decisions

**Date:** 2026-03-02

### Scope
- **Monorepo:** Use Turborepo for strict boundary caching separating Next.js builds from Python backend changes.
- **Database:** Initialize Supabase PostGIS column using the `supabase-mcp-server` during the Infrastructure phase. We will use a Local Supabase instance via Docker for the MVP to avoid production ID constraints.

### Approach
- **Python Management:** Chose `uv` (Astral) instead of pip/Poetry.
- **Reason:** `uv` is much faster and handles complex binary dependency conflicts (e.g., GDAL, PyTorch, GeoPandas) vastly better than older tools.

### Constraints & Conflict Strategy
- Strategic Pinning: We must install `torch` first, followed by geospatial libraries, ensuring compatible `numpy` and wheel versions using `uv` to avoid the "dependency hell" typical of ML+GIS projects.
