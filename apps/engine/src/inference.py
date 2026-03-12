import os
import random
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

# Only actually import torch/transformers if we are truly doing inference
# to keep memory low during MVP quick-runs.
HF_DOWNLOAD_WEIGHTS = os.getenv("HF_DOWNLOAD_WEIGHTS", "false").lower() == "true"

if HF_DOWNLOAD_WEIGHTS:
    try:
        import torch
        from transformers import AutoModel
        logger.info("PyTorch and Transformers loaded for real inference.")
    except ImportError:
        logger.error("Failed to load torch or transformers.")
        HF_DOWNLOAD_WEIGHTS = False

class BiomassEstimator:
    def __init__(self):
        self.is_mock = not HF_DOWNLOAD_WEIGHTS
        self.model = None
        self.processor = None
        
        if not self.is_mock:
            logger.info("Loading ibm-nasa-geospatial/Prithvi-EO-2.0-600M weights from Hugging Face...")
            try:
                # MVP Comment: In production, we would also load the processor/tokenizer 
                # mapped specifically for Prithvi-EO. We just verify the model loads here.
                # self.model = AutoModel.from_pretrained("ibm-nasa-geospatial/Prithvi-EO-2.0-600M")
                # self.model.eval()
                
                # For safety during the MVP build so we don't accidentally timeout downloading 2GB:
                logger.info("Model download skipped in MVP initialization to save bandwidth.")
                self.is_mock = True 
            except Exception as e:
                logger.error(f"Failed to load HF Model: {e}")
                self.is_mock = True
        else:
            logger.info("Starting BiomassEstimator in MOCK mode (No HF weights downloaded).")

    def predict_biomass(self, data_cube: Dict[str, Any]) -> float:
        """
        Takes the fused 4D data cube from DataHarvester and runs inference to predict
        the baseline Above Ground Biomass (AGB) in tons per hectare.
        """
        logger.info(f"Running inference on data cube. Mock mode: {self.is_mock}")
        
        if not self.is_mock and self.model:
            pass
            
        # Return a simulated biomass density between 120 and 350 tons/ha
        mock_density = round(random.uniform(120.0, 350.2), 2)
        logger.info(f"Predicted baseline biomass: {mock_density} t/ha")
        return mock_density

    def get_heatmap_grid(self, center_lon: float, center_lat: float, baseline_biomass: float) -> list:
        """
        Returns a list of GeoJSON points with carbon density values for the Mapbox heatmap overlay.
        Simulates a realistic 15x15 grid with spatial variation around the polygon centroid.
        In production, this would be derived from Prithvi EO 2.0 output tensors.
        """
        import math
        import numpy as np

        grid_size = 15
        # ~0.004 degrees per grid cell ≈ ~450m at equator
        cell_deg = 0.004
        offset = (grid_size // 2) * cell_deg

        # Simulate biomass heatmap with realistic spatial variation:
        # Dense core (high carbon), tapering toward edges with hotspots
        points = []
        for row in range(grid_size):
            for col in range(grid_size):
                lon = center_lon - offset + col * cell_deg
                lat = center_lat - offset + row * cell_deg

                # Distance from center as a fraction [0..1]
                dist = math.sqrt(((col - grid_size // 2) / (grid_size / 2)) ** 2 +
                                  ((row - grid_size // 2) / (grid_size / 2)) ** 2)
                dist = min(dist, 1.0)

                # High carbon at center, lower at edges, with noise
                carbon = baseline_biomass * (1 - 0.6 * dist) + random.gauss(0, 15)
                carbon = max(50.0, min(400.0, carbon))

                points.append({
                    "lon": round(lon, 6),
                    "lat": round(lat, 6),
                    "value": round(carbon, 1)
                })
        return points
