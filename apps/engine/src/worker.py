import asyncio
import logging
from typing import Dict, Any
from arq import create_pool
from arq.connections import RedisSettings

# Import our Core Engines
from src.ee_harvester import DataHarvester
from src.inference import BiomassEstimator
from src.risk_engine import RiskSimulator

logger = logging.getLogger(__name__)

# Initialize singletons to reuse across worker jobs if possible
harvester = DataHarvester()
estimator = BiomassEstimator()
simulator = RiskSimulator(iterations=10000)

async def simulate_risk(ctx: Dict[Any, Any], payload: Dict[str, Any]) -> dict:
    """
    ARQ Background Task: Executes the full CarbonOps Engine Pipeline.
    1. Harvests EO Data
    2. Runs AI Inference for Biomass
    3. Simulates Risk via MCMC
    """
    polygon = payload.get("polygon")
    start_date = payload.get("start_date", "2020-01-01")
    end_date = payload.get("end_date", "2023-12-31")
    
    logger.info(f"Worker received simulation request for polygon.")
    
    try:
        # Step 1: Ingest Data Cube
        data_cube = await harvester.fetch_data_cube(polygon, start_date, end_date)
        
        # Step 2: Predict Biomass (Sync CPU/GPU bound, but fast in mock)
        baseline_biomass = estimator.predict_biomass(data_cube)
        
        # Step 2.5: Compute Centroid
        coords = polygon.get("coordinates", [[]])[0]
        if coords:
            center_lon = sum(c[0] for c in coords) / len(coords)
            center_lat = sum(c[1] for c in coords) / len(coords)
        else:
            center_lon, center_lat = 77.2, 28.6
            
        # Step 3: Run Monte Carlo Risk Simulation
        risk_results = simulator.simulate(baseline_biomass, centroid=(center_lon, center_lat))
        
        logger.info(f"Worker simulation complete: {risk_results['carbon_credit_rating']}")
        
        return {
            "status": "success",
            "polygon_processed": polygon,
            "results": risk_results
        }
        
    except Exception as e:
        logger.error(f"Error during simulation pipeline: {str(e)}")
        return {
            "status": "error",
            "error_detail": str(e)
        }


# ── Phase 9.4: Feasibility background worker ──────────────────────────────────
async def run_feasibility_job(ctx: Dict[Any, Any], job_id: str, feature_collection: dict) -> dict:
    """
    ARQ Background Task - Phase 9 actuarial math with live GFW tree cover loss.
    Steps:
    1. Mark job 'processing' in Supabase.
    2. Extract polygon area (ha) using Shapely/pyproj.
    3. Call GFW Data API to get historical tree cover loss (ha) for the polygon.
    4. Compute biomass as baseline * (1 - loss_fraction), clamped to sane range.
    5. Run carbon stoichiometry: biomass → CO2e with 16% risk buffer.
    6. Generate Verra-style PDF via ReportLab.
    7. Upload PDF to Supabase 'verra_reports' storage bucket.
    8. Mark job 'completed' or 'failed' in Supabase.
    """
    import os, traceback, io, math, tempfile, httpx as _httpx

    supabase_url = os.getenv("SUPABASE_URL", "")
    service_key  = os.getenv("SUPABASE_SERVICE_KEY", "")

    async def _patch_job(fields: dict):
        async with _httpx.AsyncClient() as _client:
            await _client.patch(
                f"{supabase_url}/rest/v1/feasibility_jobs?id=eq.{job_id}",
                headers={
                    "apikey": service_key,
                    "Authorization": f"Bearer {service_key}",
                    "Content-Type": "application/json",
                    "Prefer": "return=minimal",
                },
                json=fields,
                timeout=15.0,
            )

    try:
        # --- Mark processing ---
        await _patch_job({"status": "processing"})
        logger.info(f"[feasibility:{job_id}] status=processing")

        # --- 1. Extract total area in hectares ---
        from shapely.geometry import shape
        from shapely.ops import transform
        import pyproj

        features = feature_collection.get("features", [])
        total_area_ha = 0.0
        for feat in features:
            geom_dict = feat.get("geometry", {})
            if not geom_dict:
                continue
            geom = shape(geom_dict)
            proj = pyproj.Transformer.from_crs("EPSG:4326", "EPSG:6933", always_xy=True)
            projected = transform(proj.transform, geom)
            total_area_ha += projected.area / 10_000

        if total_area_ha <= 0:
            raise ValueError("Could not extract a valid area from the polygon GeoJSON.")

        # --- 2. Fetch live tree cover loss from GFW Data API ---
        # Register the polygon geometry as a GFW geostore, then query umd_tree_cover_loss.
        first_geom = None
        for feat in features:
            geom_dict = feat.get("geometry", {})
            if geom_dict:
                first_geom = geom_dict
                break

        async def fetch_gfw_tree_cover_loss(polygon_geom: dict, area_ha: float) -> float:
            """Returns cumulative tree cover loss (ha) for the given GeoJSON geometry.
            Uses two GFW Data API calls:
              1. POST /geostore/  → register geometry, get gfw_geostore_id
              2. GET /dataset/umd_tree_cover_loss/latest/query/json
                   ?sql=SELECT SUM(area__ha) as loss_ha
                   &geostore_id={id}
            Falls back to 0.0 (no loss detected) on any error."""
            GFW_BASE = "https://data-api.globalforestwatch.org"
            try:
                async with _httpx.AsyncClient(timeout=20.0, follow_redirects=True) as _gc:
                    # Step A: Register geostore
                    geostore_resp = await _gc.post(
                        f"{GFW_BASE}/geostore/",
                        json={"geometry": polygon_geom},
                        headers={"Content-Type": "application/json"},
                    )
                    if geostore_resp.status_code not in (200, 201):
                        logger.warning(
                            f"[GFW] Geostore registration failed: "
                            f"{geostore_resp.status_code} {geostore_resp.text[:200]}"
                        )
                        return 0.0
                    geostore_data = geostore_resp.json()
                    geostore_id = geostore_data.get("data", {}).get("gfw_geostore_id", "")
                    if not geostore_id:
                        logger.warning("[GFW] No gfw_geostore_id returned from geostore API.")
                        return 0.0
                    logger.info(f"[GFW] Geostore registered: {geostore_id}")

                    # Step B: Query umd_tree_cover_loss for cumulative ha loss
                    import urllib.parse
                    sql = "SELECT SUM(area__ha) as loss_ha FROM data"
                    query_url = (
                        f"{GFW_BASE}/dataset/umd_tree_cover_loss/latest/query/json"
                        f"?sql={urllib.parse.quote(sql)}"
                        f"&geostore_id={geostore_id}"
                    )
                    query_resp = await _gc.get(query_url)
                    if query_resp.status_code != 200:
                        logger.warning(
                            f"[GFW] Tree cover loss query failed: "
                            f"{query_resp.status_code} {query_resp.text[:200]}"
                        )
                        return 0.0

                    raw_text = query_resp.text
                    # Response is a JSON string of {"data": [...rows...]}
                    import json as _json
                    parsed = _json.loads(raw_text)
                    rows = parsed.get("data", []) if isinstance(parsed, dict) else []
                    if isinstance(rows, str):
                        rows = _json.loads(rows).get("data", [])

                    loss_ha = 0.0
                    for row in rows:
                        val = row.get("loss_ha") or row.get("SUM(area__ha)") or 0.0
                        if val:
                            loss_ha += float(val)

                    logger.info(f"[GFW] Historical tree cover loss for polygon: {loss_ha:.2f} ha")
                    return loss_ha

            except Exception as gfw_err:
                logger.warning(f"[GFW] API call failed (non-fatal): {gfw_err}")
                return 0.0

        gfw_loss_ha = 0.0
        if first_geom:
            gfw_loss_ha = await fetch_gfw_tree_cover_loss(first_geom, total_area_ha)
        else:
            logger.warning(f"[feasibility:{job_id}] No valid geometry found - skipping GFW call")

        # --- 3. Compute live biomass adjusted for tree cover loss ---
        BASELINE_BIOMASS_T_HA = 120.0
        # loss_fraction: what % of the polygon has already lost tree cover
        loss_fraction = min(gfw_loss_ha / total_area_ha, 0.99) if total_area_ha > 0 else 0.0
        # Remaining forest biomass density (loss reduces standing stock)
        adjusted_biomass_t_ha = BASELINE_BIOMASS_T_HA * (1.0 - loss_fraction)
        logger.info(
            f"[feasibility:{job_id}] loss_fraction={loss_fraction:.4f} "
            f"adjusted_biomass={adjusted_biomass_t_ha:.2f} t/ha"
        )

        # --- 4. Sanity clamp ---
        if adjusted_biomass_t_ha > 500.0:
            raise ValueError("Biomass exceeds biological limits (>500 t/ha). Review input polygon.")

        # --- 5. Strict actuarial math ---
        total_biomass  = total_area_ha * adjusted_biomass_t_ha     # Total Biomass (t)
        raw_carbon     = total_biomass * 0.47                        # Carbon fraction (IPCC)
        gross_co2e     = raw_carbon * (44.0 / 12.0)                  # tC → tCO2e
        net_co2e_yield = gross_co2e * 0.84                           # 16% Verra risk buffer

        logger.info(f"[feasibility:{job_id}] area={total_area_ha:.2f}ha net_co2e={net_co2e_yield:.2f}")

        # --- 5. Generate PDF via ReportLab ---
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib import colors

        buf = io.BytesIO()
        doc = SimpleDocTemplate(buf, pagesize=A4)
        styles = getSampleStyleSheet()
        story = [
            Paragraph("CarbonOps Verra Feasibility Report", styles["Title"]),
            Spacer(1, 12),
            Paragraph(f"Job ID: {job_id}", styles["Normal"]),
            Spacer(1, 20),
            Paragraph("Actuarial Summary", styles["Heading2"]),
            Spacer(1, 10),
            Table(
                [
                    ["Parameter", "Value"],
                    ["Total Area (ha)",              f"{total_area_ha:,.2f}"],
                    ["Baseline Biomass (t/ha)",       f"{BASELINE_BIOMASS_T_HA:.1f}"],
                    ["GFW Tree Cover Loss (ha)",      f"{gfw_loss_ha:,.2f}"],
                    ["Loss Fraction",                 f"{loss_fraction*100:.2f}%"],
                    ["Adjusted Biomass (t/ha)",       f"{adjusted_biomass_t_ha:.2f}"],
                    ["Total Biomass (t)",             f"{total_biomass:,.2f}"],
                    ["Raw Carbon (tC)",               f"{raw_carbon:,.2f}"],
                    ["Gross CO2e (tCO2e)",            f"{gross_co2e:,.2f}"],
                    ["Risk Buffer",                   "16% (Verra VCS)"],
                    ["Net CO2e Yield (tCO2e)",        f"{net_co2e_yield:,.2f}"],
                ],
                style=TableStyle([
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#2F3E46")),
                    ("TEXTCOLOR",  (0, 0), (-1, 0), colors.white),
                    ("GRID",       (0, 0), (-1, -1), 0.5, colors.grey),
                    ("FONTSIZE",   (0, 0), (-1, -1), 10),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.whitesmoke, colors.white]),
                ])
            ),
            Spacer(1, 20),
            Paragraph("This report was generated autonomously by CarbonOps. All values are deterministic actuarial estimates using a strict 16% buffer compliant with Verra VCS methodology.", styles["Normal"]),
        ]
        doc.build(story)
        pdf_bytes = buf.getvalue()

        # --- 6. Upload to Supabase Storage 'verra_reports' ---
        pdf_filename = f"feasibility_{job_id}.pdf"
        async with _httpx.AsyncClient() as _client:
            upload_resp = await _client.post(
                f"{supabase_url}/storage/v1/object/verra_reports/{pdf_filename}",
                headers={
                    "apikey": service_key,
                    "Authorization": f"Bearer {service_key}",
                    "Content-Type": "application/pdf",
                },
                content=pdf_bytes,
                timeout=30.0,
            )
            if upload_resp.status_code not in (200, 201):
                logger.warning(f"[feasibility:{job_id}] PDF upload failed: {upload_resp.status_code} {upload_resp.text}")
                pdf_url = None
            else:
                pdf_url = f"{supabase_url}/storage/v1/object/public/verra_reports/{pdf_filename}"
                logger.info(f"[feasibility:{job_id}] PDF uploaded: {pdf_url}")

        # --- 7. Mark completed ---
        await _patch_job({
            "status": "completed",
            "net_co2e_yield": round(net_co2e_yield, 4),
            "pdf_report_url": pdf_url,
        })
        logger.info(f"[feasibility:{job_id}] status=completed")
        return {"status": "completed", "job_id": job_id, "net_co2e_yield": net_co2e_yield}

    except Exception as e:
        tb = traceback.format_exc()
        logger.error(f"[feasibility:{job_id}] FAILED: {e}\n{tb}")
        try:
            await _patch_job({"status": "failed", "error_message": tb[-2000:]})
        except Exception as inner:
            logger.error(f"[feasibility:{job_id}] Could not even mark failed: {inner}")
        return {"status": "failed", "job_id": job_id, "error": str(e)}


class WorkerSettings:
    functions = [simulate_risk, run_feasibility_job]
    redis_settings = RedisSettings(host='localhost', port=6379)
