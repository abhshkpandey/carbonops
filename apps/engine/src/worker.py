import asyncio
from arq import create_pool
from arq.connections import RedisSettings

async def simulate_risk(ctx, polygon: str) -> dict:
    """
    Dummy 5-second task to simulate heavy MCMC generation or inference.
    """
    print(f"Starting risk simulation for polygon: {polygon}")
    await asyncio.sleep(5)
    print("Simulation complete.")
    return {"status": "success", "rating": "AAA", "polygon_processed": polygon}

class WorkerSettings:
    functions = [simulate_risk]
    redis_settings = RedisSettings(host='localhost', port=6379)
