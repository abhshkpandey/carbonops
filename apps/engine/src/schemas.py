from pydantic import BaseModel, Field
from typing import Dict, Any, Optional
from uuid import UUID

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
    start_date:  str           = Field("2020-01-01", description="Start date for Earth Engine data collection")
    end_date:    str           = Field("2023-12-31", description="End date for Earth Engine data collection")
    # Billing / audit context — optional for local dev without auth
    project_id:  Optional[UUID] = Field(None, description="Carbon project UUID")
    org_id:      Optional[UUID] = Field(None, description="Organization UUID")
    user_id:     Optional[UUID] = Field(None, description="Authenticated user UUID")
    firms_alert: bool           = Field(False, description="Whether an active NASA FIRMS fire alert was detected in the project boundary.")

class BatchSimulationRequest(BaseModel):
    """
    Request model for a batch simulation of multiple polygons (e.g., from a KML file).
    """
    feature_collection: Dict[str, Any] = Field(
        ...,
        description="GeoJSON FeatureCollection.",
    )
    start_date:  str           = Field("2020-01-01", description="Start date")
    end_date:    str           = Field("2023-12-31", description="End date")
    project_id:  Optional[UUID] = Field(None)
    org_id:      Optional[UUID] = Field(None)
    user_id:     Optional[UUID] = Field(None)
    firms_alert: bool           = Field(False, description="Whether an active NASA FIRMS fire alert was detected in the project boundary.")

class JobResponse(BaseModel):
    """
    Response model when a job is successfully queued or is being polled.
    """
    job_id: str
    status: str
    result: Optional[Dict[str, Any]] = None
