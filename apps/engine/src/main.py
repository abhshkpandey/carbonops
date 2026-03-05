from fastapi import FastAPI, HTTPException, Request
from contextlib import asynccontextmanager
from arq import create_pool
from src.worker import WorkerSettings
from src.schemas import PolygonRequest, JobResponse
import logging

logger = logging.getLogger(__name__)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: Connect to Redis for ARQ
    logger.info("Initializing ARQ Redis Pool...")
    app.state.redis = await create_pool(WorkerSettings.redis_settings)
    yield
    # Shutdown: Close Redis
    logger.info("Closing ARQ Redis Pool...")
    # await app.state.redis.close()

app = FastAPI(lifespan=lifespan, title="CarbonOps Engine API")

@app.get('/')
def read_root():
    return {'status': 'ok', 'service': 'carbonops-engine'}

@app.post("/api/v1/projects/simulate", response_model=JobResponse)
async def simulate_project_risk(request: Request, payload: PolygonRequest):
    """
    Accepts a GeoJSON polygon and queues a background DataHarvester/Inference/MCMC job.
    """
    redis_pool = request.app.state.redis
    
    # Enqueue the job we defined in worker.py
    job = await redis_pool.enqueue_job(
        'simulate_risk', 
        payload.model_dump()
    )
    
    if not job:
        raise HTTPException(status_code=500, detail="Failed to enqueue simulation job.")
        
    return JobResponse(job_id=job.job_id, status="queued")

@app.get("/api/v1/projects/simulate/{job_id}", response_model=JobResponse)
async def get_simulation_status(request: Request, job_id: str):
    """
    Polls the status of the simulation job.
    """
    redis_pool = request.app.state.redis
    
    job = await redis_pool.job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    status = await job.status()
    # status is an enum, convert to string
    status_str = status.value
    
    result = None
    if status_str == 'complete':
        result = await job.result()
        
    return JobResponse(job_id=job_id, status=status_str, result=result)
