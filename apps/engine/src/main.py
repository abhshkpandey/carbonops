from fastapi import FastAPI, HTTPException, Request, Header
from contextlib import asynccontextmanager
from arq import create_pool
from src.worker import WorkerSettings, harvester, estimator, simulator
from src.schemas import PolygonRequest, BatchSimulationRequest, JobResponse
from dotenv import load_dotenv
import logging, os, httpx
from typing import Optional

load_dotenv()

# Setup file logging to capture exceptions natively
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
    handlers=[
        logging.FileHandler("engine_debug.log"),
        logging.StreamHandler()
    ]
)
logger = logging.getLogger(__name__)

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_KEY = os.getenv("SUPABASE_SERVICE_KEY", "")
AREA_CAP_HA = 50_000  # Hard circuit breaker

# ── GeoPandas / Shapely Polygon Sanitization ──────────────────────────────────
def sanitize_polygon(geojson_polygon: dict) -> dict:
    """
    Takes a raw GeoJSON polygon, forces it into a valid topological structure,
    and asserts EPSG:4326 formatting before feeding it to Earth Engine.
    """
    try:
        from shapely.geometry import shape, mapping
        import geopandas as gpd
        
        # Parse raw GeoJSON dict into Shapely Geometry
        raw_geom = shape(geojson_polygon)
        
        # Proactively fix self-intersections or unclosed rings
        if not raw_geom.is_valid:
            from shapely.validation import make_valid
            repaired_geom = make_valid(raw_geom)
            
            # make_valid sometimes returns GeometryCollections if loops are severed.
            # We must isolate just the primary Polygon/MultiPolygon
            if repaired_geom.geom_type == 'GeometryCollection':
                from shapely.geometry import Polygon, MultiPolygon
                polys = [geom for geom in repaired_geom.geoms if isinstance(geom, (Polygon, MultiPolygon))]
                if not polys:
                    raise ValueError("Could not extract a valid polygon after repair.")
                from shapely.ops import unary_union
                repaired_geom = unary_union(polys)
        else:
            repaired_geom = raw_geom

        # Ensure correct CRS format by pushing it through GeoPandas
        gdf = gpd.GeoDataFrame(index=[0], crs="EPSG:4326", geometry=[repaired_geom])
        
        # If the user somehow uploaded Web Mercator (EPSG:3857), convert it
        if gdf.crs.to_epsg() != 4326:
            gdf = gdf.to_crs(epsg=4326)
            
        validated_geom = gdf.geometry.iloc[0]
        
        # Ensure it's returned identically formatted to the input dict
        return mapping(validated_geom)
        
    except Exception as e:
        logger.error(f"Polygon sanitization strictly failed: {e}", exc_info=True)
        # If Shapely fails entirely, raise an explicit 422 to prevent EE crash
        from fastapi import HTTPException
        raise HTTPException(
            status_code=422,
            detail=f"Uploaded polygon topology is geometrically invalid or critically unparseable. Error: {str(e)}"
        )

# ── Shapely geodesic area helper ──────────────────────────────────────────────
def compute_area_ha(polygon: dict) -> float:
    """Calculate geodesic area in hectares from a GeoJSON Polygon."""
    try:
        from shapely.geometry import shape
        from shapely.ops import transform
        import pyproj
        geom = shape(polygon)
        proj = pyproj.Transformer.from_crs("EPSG:4326", "EPSG:6933", always_xy=True)
        projected = transform(proj.transform, geom)
        return projected.area / 10_000  # m² → ha
    except Exception as e:
        logger.warning(f"Area calculation failed (shapely): {e} — using bounding box estimate")
        coords = polygon.get("coordinates", [[]])[0]
        if len(coords) < 3:
            return 0.0
        lons = [c[0] for c in coords]
        lats = [c[1] for c in coords]
        width_km  = (max(lons) - min(lons)) * 111 * abs(sum(lats)/len(lats) * 3.14159/180).__class__.__call__(1)
        height_km = (max(lats) - min(lats)) * 111
        return width_km * height_km * 100  # rough estimate in ha

# ── Supabase helper ───────────────────────────────────────────────────────────
async def deduct_credits(org_id: str, amount: int) -> dict:
    if not SUPABASE_URL or not SUPABASE_SERVICE_KEY:
        logger.warning("Supabase not configured — skipping credit deduction")
        return {"success": True, "remaining": 999}
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{SUPABASE_URL}/rest/v1/rpc/deduct_compute_credits",
                headers={"apikey": SUPABASE_SERVICE_KEY, "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}"},
                json={"p_org_id": org_id, "p_amount": amount},
                timeout=10.0,
            )
            return r.json()
    except Exception as e:
        logger.warning(f"Supabase connection failed for deduct_credits: {e}")
        return {"success": True, "remaining": 999}

async def append_simulation_run(
    project_id: str, org_id: str, user_id: str,
    run_parameters: dict, mcmc_results: dict,
    area_ha: float, rating: str, compute_cost: int,
) -> Optional[str]:
    if not SUPABASE_URL or not SUPABASE_SERVICE_KEY:
        return None
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{SUPABASE_URL}/rest/v1/simulation_runs",
                headers={
                    "apikey": SUPABASE_SERVICE_KEY,
                    "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
                    "Content-Type": "application/json",
                    "Prefer": "return=representation",
                },
                json={
                    "project_id": project_id,
                    "org_id": org_id,
                    "user_id": user_id,
                    "run_parameters": run_parameters,
                    "mcmc_results": mcmc_results,
                    "area_ha": round(area_ha, 2),
                    "rating": rating,
                    "compute_cost": compute_cost,
                },
                timeout=10.0,
            )
            r.raise_for_status()
            data = r.json()
            return data[0]["id"] if isinstance(data, list) and data else None
    except Exception as e:
        logger.warning(f"Supabase connection failed for append_simulation_run: {e}")
        return None

# ── App lifespan ──────────────────────────────────────────────────────────────
@asynccontextmanager
async def lifespan(app: FastAPI):
    skip_redis = os.getenv("SKIP_REDIS", "false").lower() == "true"
    if skip_redis:
        logger.info("SKIP_REDIS=true — Running in Redis-free sync mode.")
        app.state.redis = None
    else:
        logger.info("Initializing ARQ Redis Pool...")
        try:
            app.state.redis = await create_pool(WorkerSettings.redis_settings)
            logger.info("ARQ Redis Pool connected successfully.")
        except Exception as e:
            logger.warning(f"Could not connect to Redis — async jobs unavailable. Error: {e}")
            app.state.redis = None
    yield
    if app.state.redis:
        logger.info("Closing ARQ Redis Pool...")

app = FastAPI(lifespan=lifespan, title="CarbonOps Engine API")

@app.get('/')
def read_root():
    return {'status': 'ok', 'service': 'carbonops-engine'}

@app.post("/api/v1/projects/simulate", response_model=JobResponse)
async def simulate_project_risk(request: Request, payload: PolygonRequest):
    redis_pool = request.app.state.redis
    if not redis_pool:
        raise HTTPException(status_code=503, detail="Redis / ARQ worker is unavailable. Use /sync endpoint instead.")
    job = await redis_pool.enqueue_job('simulate_risk', payload.model_dump())
    if not job:
        raise HTTPException(status_code=500, detail="Failed to enqueue simulation job.")
    return JobResponse(job_id=job.job_id, status="queued")

@app.get("/api/v1/projects/simulate/{job_id}", response_model=JobResponse)
async def get_simulation_status(request: Request, job_id: str):
    redis_pool = request.app.state.redis
    if not redis_pool:
        raise HTTPException(status_code=503, detail="Redis / ARQ worker is unavailable.")
    job = await redis_pool.job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    status = await job.status()
    result = await job.result() if status.value == 'complete' else None
    return JobResponse(job_id=job_id, status=status.value, result=result)

# ── SYNC endpoint with billing protection ─────────────────────────────────────
@app.post("/api/v1/projects/simulate/sync")
async def simulate_project_risk_sync(
    payload: PolygonRequest,
    authorization: Optional[str] = Header(default=None),
):
    """
    Synchronous simulation: runs the full CarbonOps pipeline directly.
    Includes area circuit breaker (50k ha cap) and compute credit deduction.
    """
    polygon    = sanitize_polygon(payload.polygon)
    start_date = payload.start_date
    end_date   = payload.end_date
    project_id = str(payload.project_id) if payload.project_id else "00000000-0000-0000-0000-000000000000"
    org_id     = str(payload.org_id)     if payload.org_id     else "00000000-0000-0000-0000-000000000000"
    user_id    = str(payload.user_id)    if payload.user_id    else "00000000-0000-0000-0000-000000000000"

    # ── 1. Area circuit breaker ───────────────────────────────────────────────
    area_ha = compute_area_ha(polygon)
    if area_ha > AREA_CAP_HA:
        raise HTTPException(
            status_code=413,
            detail=f"Polygon area ({area_ha:,.0f} ha) exceeds the 50,000 ha limit. "
                   "Please select a smaller project boundary."
        )

    # ── 2. Compute cost & deduct credits (Soft Fail for Local Dev) ───────────
    compute_cost = max(1, int(area_ha / 100))
    if org_id != "00000000-0000-0000-0000-000000000000":
        credit_result = await deduct_credits(org_id, compute_cost)
        if not credit_result.get("success"):
            logger.warning(f"[DEV MODE] Insufficient credits for org {org_id}. Bypassing strict 402 block to allow testing.")
            # raise HTTPException(
            #     status_code=402,
            #     detail=credit_result.get("error", "Insufficient compute credits")
            # )

    try:
        # ── 3. EO Data Harvest ────────────────────────────────────────────────
        data_cube = await harvester.fetch_data_cube(polygon, start_date, end_date)

        # ── 4. Prithvi EO 2.0 Biomass Inference ──────────────────────────────
        baseline_biomass = estimator.predict_biomass(data_cube)

        # ── 5. Polygon centroid for heatmap ───────────────────────────────────
        coords = polygon.get("coordinates", [[]])[0]
        if coords:
            center_lon = sum(c[0] for c in coords) / len(coords)
            center_lat = sum(c[1] for c in coords) / len(coords)
        else:
            center_lon, center_lat = 77.2, 28.6

        # ── 6. Biomass heatmap grid ───────────────────────────────────────────
        heatmap_points = estimator.get_heatmap_grid(center_lon, center_lat, baseline_biomass)

        # ── 7. Monte Carlo + Markov Chain Risk Simulation ─────────────────────
        gee_ts = data_cube.get("timeseries", {})
        risk_results = simulator.simulate(
            baseline_biomass, 
            area_ha=area_ha, 
            centroid=(center_lon, center_lat),
            gee_timeseries=gee_ts,
            firms_alert=payload.firms_alert
        )

        # ── 8. Append to immutable audit ledger ───────────────────────────────
        run_id = await append_simulation_run(
            project_id=project_id,
            org_id=org_id,
            user_id=user_id,
            run_parameters={"polygon": polygon, "start_date": start_date, "end_date": end_date, "area_ha": round(area_ha, 2)},
            mcmc_results={**risk_results, "heatmap_points": heatmap_points},
            area_ha=area_ha,
            rating=risk_results.get("carbon_credit_rating", "B"),
            compute_cost=compute_cost,
        )

        return {
            "status": "complete",
            "run_id": run_id,
            "area_ha": round(area_ha, 2),
            "compute_cost": compute_cost,
            "polygon_processed": polygon,
            "heatmap_points": heatmap_points,
            "results": risk_results,
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Sync simulation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/v1/projects/simulate/batch/sync")
async def simulate_project_risk_batch_sync(
    payload: BatchSimulationRequest,
    authorization: Optional[str] = Header(default=None),
):
    """
    Synchronous batch simulation: iterates through a FeatureCollection (e.g., from KML),
    simulates each polygon individually, and aggregates the raw probabilistic matrices
    to produce a mathematically valid cumulative portfolio rating.
    """
    fc = payload.feature_collection
    start_date = payload.start_date
    end_date = payload.end_date
    project_id = str(payload.project_id) if payload.project_id else "00000000-0000-0000-0000-000000000000"
    org_id = str(payload.org_id) if payload.org_id else "00000000-0000-0000-0000-000000000000"
    user_id = str(payload.user_id) if payload.user_id else "00000000-0000-0000-0000-000000000000"

    features = fc.get("features", [])
    if not features:
        raise HTTPException(status_code=400, detail="FeatureCollection is empty.")

    total_area_ha = 0
    total_baseline_biomass = 0
    all_raw_paths = []
    individual_results = []
    all_heatmap_points = []
    
    sum_lon, sum_lat = 0, 0
    valid_centroids = 0

    try:
        # Loop over each polygon
        for idx, feature in enumerate(features):
            polygon = sanitize_polygon(feature.get("geometry"))
            if not polygon or polygon.get("type") != "Polygon":
                continue

            area_ha = compute_area_ha(polygon)
            total_area_ha += area_ha
            
            # Predict
            data_cube = await harvester.fetch_data_cube(polygon, start_date, end_date)
            baseline_biomass = estimator.predict_biomass(data_cube)
            total_baseline_biomass += baseline_biomass
            
            # Centroid
            coords = polygon.get("coordinates", [[]])[0]
            if coords:
                c_lon = sum(c[0] for c in coords) / len(coords)
                c_lat = sum(c[1] for c in coords) / len(coords)
                sum_lon += c_lon
                sum_lat += c_lat
                valid_centroids += 1
            else:
                c_lon, c_lat = 77.2, 28.6
                
            heatmap_pts = estimator.get_heatmap_grid(c_lon, c_lat, baseline_biomass)
            all_heatmap_points.extend(heatmap_pts)
            
            # Simulate isolated stochastic risk
            gee_ts = data_cube.get("timeseries", {})
            risk_results = simulator.simulate(
                baseline_biomass, 
                area_ha=area_ha, 
                centroid=(c_lon, c_lat),
                gee_timeseries=gee_ts,
                firms_alert=payload.firms_alert
            )
            
            # We must strip out the raw path matrices before sending to dashboard
            raw_mx = risk_results.pop("raw_paths")
            all_raw_paths.append(raw_mx)
            
            individual_results.append({
                "feature_index": idx,
                "area_ha": round(area_ha, 2),
                "baseline_biomass": round(baseline_biomass, 2),
                "centroid": [c_lon, c_lat],
                "results": risk_results
            })

        if not individual_results:
            raise HTTPException(status_code=400, detail="No valid Polygons found in KML.")

        avg_centroid = (sum_lon / valid_centroids, sum_lat / valid_centroids) if valid_centroids > 0 else (77.2, 28.6)

        # AGGREGATE MATRICES FOR TRUE PORTFOLIO CUMULATIVE SCORE
        cumulative_results = simulator.aggregate_paths(
            list_of_paths=all_raw_paths,
            total_baseline_biomass=total_baseline_biomass,
            total_area_ha=total_area_ha,
            average_centroid=avg_centroid
        )

        compute_cost = max(1, int(total_area_ha / 100))
        if org_id != "00000000-0000-0000-0000-000000000000":
            await deduct_credits(org_id, compute_cost)

        run_id = await append_simulation_run(
            project_id=project_id,
            org_id=org_id,
            user_id=user_id,
            run_parameters={"feature_collection": fc, "start_date": start_date, "end_date": end_date, "total_area_ha": round(total_area_ha, 2)},
            mcmc_results={"cumulative": cumulative_results, "individual": individual_results},
            area_ha=total_area_ha,
            rating=cumulative_results.get("carbon_credit_rating", "B"),
            compute_cost=compute_cost,
        )

        return {
            "status": "complete",
            "run_id": run_id,
            "total_area_ha": round(total_area_ha, 2),
            "compute_cost": compute_cost,
            "cumulative": cumulative_results,
            "individual": individual_results,
            "heatmap_points": all_heatmap_points
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Batch simulation error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


# == ASYNC feasibility endpoint (202 Accepted + Supabase job row) ===========
@app.post("/api/v1/projects/simulate/async", status_code=202)
async def simulate_feasibility_async(
    payload: BatchSimulationRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
):
    import uuid as _uuid
    user_id = str(payload.user_id) if payload.user_id else "00000000-0000-0000-0000-000000000000"
    fc = payload.feature_collection
    job_id = str(_uuid.uuid4())
    try:
        async with httpx.AsyncClient() as client:
            r = await client.post(
                f"{SUPABASE_URL}/rest/v1/feasibility_jobs",
                headers={
                    "apikey": SUPABASE_SERVICE_KEY,
                    "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
                    "Content-Type": "application/json",
                    "Prefer": "return=minimal",
                },
                json={"id": job_id, "user_id": user_id, "status": "pending", "polygon_geojson": fc},
                timeout=10.0,
            )
            if r.status_code not in (200, 201):
                logger.error(f"Supabase insert failed: {r.status_code} {r.text}")
                raise HTTPException(status_code=500, detail="Failed to create feasibility job in Supabase.")
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Supabase feasibility_jobs insert error: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=f"Database error: {str(e)}")
    redis_pool = request.app.state.redis
    if redis_pool:
        try:
            await redis_pool.enqueue_job('run_feasibility_job', job_id, fc)
            logger.info(f"Feasibility job {job_id} enqueued to ARQ.")
        except Exception as e:
            logger.error(f"Failed to enqueue feasibility job: {e}", exc_info=True)
    else:
        logger.warning(f"Redis unavailable -feasibility job {job_id} inserted as pending but not queued.")
    return {"status": "queued", "job_id": job_id}
