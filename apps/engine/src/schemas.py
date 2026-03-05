from pydantic import BaseModel, Field
from typing import Dict, Any, Optional

class PolygonRequest(BaseModel):
    """
    Request model for initiating a carbon risk simulation.
    Accepts a standard GeoJSON Polygon geometry.
    """
    polygon: Dict[str, Any] = Field(
        ..., 
        description="GeoJSON Polygon dictionary.",
        example={
            "type": "Polygon",
            "coordinates": [
                [
                    [100.0, 0.0],
                    [101.0, 0.0],
                    [101.0, 1.0],
                    [100.0, 1.0],
                    [100.0, 0.0]
                ]
            ]
        }
    )
    start_date: str = Field("2020-01-01", description="Start date for Earth Engine data collection")
    end_date: str = Field("2023-12-31", description="End date for Earth Engine data collection")

class JobResponse(BaseModel):
    """
    Response model when a job is successfully queued or is being polled.
    """
    job_id: str
    status: str
    result: Optional[Dict[str, Any]] = None
