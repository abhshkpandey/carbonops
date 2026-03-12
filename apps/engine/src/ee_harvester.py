import os
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO)

class DataHarvester:
    def __init__(self):
        project_id = os.getenv("EE_PROJECT_ID")
        
        self.is_mock = not bool(project_id)
        
        if not self.is_mock:
            try:
                import ee
                ee.Initialize(project=project_id)
                logger.info(f"Earth Engine initialized successfully for project: {project_id}.")
            except Exception as e:
                logger.error(f"Failed to initialize Earth Engine (is earthengine-api installed?): {e}")
                self.is_mock = True
        else:
            logger.info("Starting DataHarvester in MOCK mode (No EE_PROJECT_ID found).")

    async def fetch_data_cube(self, geojson_polygon: Dict[str, Any], start_date: str, end_date: str) -> Dict[str, Any]:
        """
        Fetches Sentinel-1, Sentinel-2, and NASA GEDI data for the given polygon and timeframe.
        Returns a mock 4D data cube representation for the MVP to prevent long EE download timeouts.
        """

        if self.is_mock:
            logger.info("MOCK MODE: Returning fake timeseries arrays.")
            # Mock historical time-series arrays representing 10 years of data
            return {
                "status": "success",
                "metadata": {"source": "MOCK", "start_date": start_date, "end_date": end_date},
                "timeseries": {
                    "ndvi": [0.85, 0.84, 0.82, 0.80, 0.81, 0.79, 0.75, 0.72, 0.68, 0.65], # Degradation
                    "evi":  [0.60, 0.58, 0.59, 0.55, 0.54, 0.52, 0.49, 0.45, 0.42, 0.40],
                    "vv":   [-8.5, -8.6, -8.5, -9.0, -9.5, -12.0, -12.5, -13.0, -13.5, -14.0], # Deforestation drop
                    "vh":   [-13.5,-13.7,-13.6,-14.2,-14.8,-18.0, -18.5, -19.0, -19.5, -20.0]
                }
            }
            
        import ee
        try:
            region = ee.Geometry.Polygon(geojson_polygon['coordinates'])
            
            # --- 1. OPTICAL (Vegetation Degradation) ---
            s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED') \
                    .filterBounds(region) \
                    .filterDate(start_date, end_date) \
                    .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
                    
            def calc_indices(image):
                ndvi = image.normalizedDifference(['B8', 'B4']).rename('NDVI')
                evi = image.expression(
                    '2.5 * ((NIR - RED) / (NIR + 6 * RED - 7.5 * BLUE + 1))', {
                    'NIR': image.select('B8').divide(10000),
                    'RED': image.select('B4').divide(10000),
                    'BLUE': image.select('B2').divide(10000)
                }).rename('EVI')
                return image.addBands([ndvi, evi])
                
            s2_indices = s2.map(calc_indices)
            
            # Extract Annual Means
            years = ee.List.sequence(int(start_date[:4]), int(end_date[:4]))
            def get_annual_optical(y):
                annual_col = s2_indices.filter(ee.Filter.calendarRange(y, y, 'year'))
                mean_img = annual_col.mean()
                stats = mean_img.reduceRegion(
                    reducer=ee.Reducer.mean(), geometry=region, scale=10, maxPixels=1e9
                )
                return ee.Feature(None, {'year': y, 'ndvi': stats.get('NDVI'), 'evi': stats.get('EVI')})
                
            optical_ts = ee.FeatureCollection(years.map(get_annual_optical)).getInfo()

            # --- 2. RADAR (Structural Deforestation) ---
            s1 = ee.ImageCollection('COPERNICUS/S1_GRD') \
                    .filterBounds(region) \
                    .filterDate(start_date, end_date) \
                    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VV')) \
                    .filter(ee.Filter.listContains('transmitterReceiverPolarisation', 'VH')) \
                    .filter(ee.Filter.eq('instrumentMode', 'IW'))

            def get_annual_radar(y):
                annual_col = s1.filter(ee.Filter.calendarRange(y, y, 'year'))
                mean_img = annual_col.mean()
                stats = mean_img.reduceRegion(
                    reducer=ee.Reducer.mean(), geometry=region, scale=10, maxPixels=1e9
                )
                return ee.Feature(None, {'year': y, 'vv': stats.get('VV'), 'vh': stats.get('VH')})
                
            radar_ts = ee.FeatureCollection(years.map(get_annual_radar)).getInfo()
            
            # --- 3. Format as clean arrays for math engine ---
            ndvi_arr = [f['properties'].get('ndvi') for f in optical_ts['features']]
            evi_arr  = [f['properties'].get('evi')  for f in optical_ts['features']]
            vv_arr   = [f['properties'].get('vv')   for f in radar_ts['features']]
            vh_arr   = [f['properties'].get('vh')   for f in radar_ts['features']]

            return {
                "status": "success",
                "metadata": {"source": "GEE", "start_date": start_date, "end_date": end_date},
                "timeseries": {
                    "ndvi": ndvi_arr,
                    "evi":  evi_arr,
                    "vv":   vv_arr,
                    "vh":   vh_arr
                }
            }
            
        except Exception as e:
            logger.error(f"GEE extraction failed: {e}", exc_info=True)
            raise ValueError(f"Earth Engine extraction failed: {str(e)}")
