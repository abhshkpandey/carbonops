---
phase: 2
plan: 2
wave: 2
depends_on: ["1"]
files_modified: ["apps/engine/pyproject.toml", "apps/engine/src/inference.py"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Hugging Face libraries are installed via uv"
    - "An InferenceEngine class exists that loads ibm-nasa-geospatial/Prithvi-EO-2.0-600M"
  artifacts:
    - "apps/engine/src/inference.py exists"
---

# Plan 2.2: Prithvi-EO-2.0 Inference Pipeline

<objective>
Integrate the Hugging Face `ibm-nasa-geospatial/Prithvi-EO-2.0-600M` model via PyTorch to predict biomass/carbon density from the harvested Data Cube.

Purpose: This is the core AI calculation generating the biomass baseline for the digital twin.
Output: A Python class that loads the model weights and runs a forward pass on mock/extracted 4D data.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/src/ee_harvester.py
</context>

<tasks>

<task type="auto">
  <name>Install Inference Dependencies</name>
  <files>apps/engine/pyproject.toml</files>
  <action>
    Run `uv add transformers evaluate accelerate`.
    AVOID: Upgrading PyTorch during this step. We locked PyTorch in Phase 1 to ensure GDAL/GeoPandas compatibility. Let `uv` resolve `transformers` against the existing `torch` version.
  </action>
  <verify>cd apps/engine && uv run python -c "import torch, transformers; print('Transformers Ready')"</verify>
  <done>Hugging Face ecosystem is installed safely over the GIS stack.</done>
</task>

<task type="auto">
  <name>Implement InferenceEngine Class</name>
  <files>apps/engine/src/inference.py</files>
  <action>
    Create `inference.py`.
    Implement `BiomassEstimator` class.
    In `__init__`, load the pre-trained model and processor from `ibm-nasa-geospatial/Prithvi-EO-2.0-600M` using `AutoModel.from_pretrained()`.
    Implement `predict_biomass(self, data_cube: dict) -> float:`.
    Because downloading a 600M model during every dev run is slow, wrap the model loading in a `try/except` or conditional that allows a "mock" inference mode if the weights aren't cached locally.
    In mock mode, return a sensible random float for biomass density (e.g., between 50.0 and 300.0 tons/ha) structured around the bounds of the input polygon.
    AVOID: Forcing a 2GB model download just to run a unit test. Ensure the mock mode is the default unless `HF_DOWNLOAD_WEIGHTS=true` is set.
  </action>
  <verify>uv run python -c "from src.inference import BiomassEstimator; e = BiomassEstimator(); print(e.predict_biomass({}))"</verify>
  <done>BiomassEstimator is implemented and handles the inference interface (with mock fallback).</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `transformers` is locked in `pyproject.toml`.
- [ ] `BiomassEstimator` works in mock mode returning a tons/ha generic float.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
