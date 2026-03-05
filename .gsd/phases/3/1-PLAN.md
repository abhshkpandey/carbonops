---
phase: 3
plan: 1
wave: 1
depends_on: ["2"]
files_modified: ["apps/engine/pyproject.toml", "apps/engine/src/risk_engine.py", "apps/engine/src/worker.py"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "NumPy and Pandas are available in the FastAPI environment"
    - "A RiskSimulator class can run 10,000 Monte Carlo iterations on initial biomass to forecast risk"
  artifacts:
    - "apps/engine/src/risk_engine.py exists"
---

# Plan 3.1: Probabilistic Risk Simulation (MCMC Engine)

<objective>
Develop the core `RiskSimulator` using NumPy to run 10,000 Monte Carlo iterations representing 100 years of forest growth/loss. The engine processes the baseline biomass (from Phase 2) against three Markov state-transition probabilities: Fire, Encroachment, and Degradation (Water Stress).

Purpose: Translate a static biomass proxy into a dynamic, derisked "Carbon Credit Rating".
Output: A Python module that takes a biomass float and returns a dictionary of risk-adjusted forecasts and a AAA-C rating.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/src/inference.py
- apps/engine/src/worker.py
</context>

<tasks>

<task type="auto">
  <name>Install Data Science Dependencies</name>
  <files>apps/engine/pyproject.toml</files>
  <action>
    Run `uv add numpy pandas scipy`.
    *(Note: NumPy is likely already installed via PyTorch or GeoPandas, but this ensures `pandas` and `scipy` are explicitly available for analysis/distributions).*
  </action>
  <verify>cd apps/engine && uv run python -c "import numpy, pandas, scipy; print('DS tools ready')"</verify>
  <done>NumPy, Pandas, and SciPy are locked and available.</done>
</task>

<task type="auto">
  <name>Implement RiskSimulator Class</name>
  <files>apps/engine/src/risk_engine.py</files>
  <action>
    Create `risk_engine.py`.
    Implement `RiskSimulator` class.
    Create `simulate(self, baseline_biomass: float, iterations: int = 10000) -> dict:`
    Inside `simulate`:
    1. Define base transition probabilities (e.g., P(Fire) = 0.02, P(Encroach) = 0.05).
    2. Use `numpy.random.choice` or `numpy.random.binomial` to simulate these events across `iterations` over a simulated 100-year project lifecycle.
    3. Calculate the Risk-Adjusted Biomass (baseline - expected losses).
    4. Map the survival probability to a rating: >90% = "AAA", >80% = "AA", >70% = "A", >50% = "B", <50% = "C".
    Return a summary payload containing: `baseline`, `risk_adjusted`, `rating`, `fire_risk_pct`, `encroachment_risk_pct`.
    AVOID: Complex nested Python `for` loops for the 10k iterations. Use vectorized NumPy operations for speed to ensure the ARQ job finishes in seconds, not minutes.
  </action>
  <verify>uv run python -c "from src.risk_engine import RiskSimulator; rs = RiskSimulator(); print(rs.simulate(150.0))"</verify>
  <done>RiskSimulator returns a rating (e.g., "AA") and a risk-adjusted biomass calculation.</done>
</task>

<task type="auto">
  <name>Integrate Simulation into ARQ Worker</name>
  <files>apps/engine/src/worker.py</files>
  <action>
    Update `src/worker.py`.
    Import `DataHarvester` (Phase 2), `BiomassEstimator` (Phase 2), and `RiskSimulator` (Phase 3).
    Refactor the dummy `simulate_risk` function to dynamically execute the real pipeline:
    1. `harvester.fetch_data_cube(...)`
    2. `estimator.predict_biomass(...)`
    3. `simulator.simulate(biomass)`
    Return the final combined result dictionary to the Redis queue.
  </action>
  <verify>uv run python -c "from src.worker import simulate_risk; print('Worker updated')"</verify>
  <done>The background task now executes the full AI/Risk pipeline end-to-end.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] `RiskSimulator` utilizes NumPy for vectorized simulation.
- [ ] `worker.py` stitches together Harvester -> Estimator -> Simulator.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
