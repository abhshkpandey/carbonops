import numpy as np
import logging
from typing import Dict, Any

logger = logging.getLogger(__name__)

class RiskSimulator:
    def __init__(self, iterations: int = 10000, years: int = 100):
        self.iterations = iterations
        self.years = years
        
        # Base annual transition probabilities
        self.p_fire_annual = 0.02
        self.p_encroach_annual = 0.05
        # Degradation implies a fractional loss per year rather than total destruction
        self.p_degradation_fraction_annual = 0.01

    def simulate(self, baseline_biomass: float) -> Dict[str, Any]:
        """
        Runs a Monte Carlo simulation across `iterations` over `years` to forecast
        risk-adjusted biomass and assign a Carbon Credit Rating.
        """
        logger.info(f"Starting MCMC simulation: {self.iterations} iterations over {self.years} years for baseline {baseline_biomass} t/ha.")
        
        # 1. Simulate Fire and Encroachment (Bernoulli Trials)
        # Vectorized: Simulate whether a destructive event happens in each year for each iteration
        # P(Destruction per year) = 1 - ( (1-P_fire) * (1-P_encroach) )
        p_destruction_annual = 1 - ((1 - self.p_fire_annual) * (1 - self.p_encroach_annual))
        
        # Shape: (iterations, years), Values: 1 if destroyed, 0 if survives
        destruction_events = np.random.binomial(n=1, p=p_destruction_annual, size=(self.iterations, self.years))
        
        # Find the year of first destruction for each iteration (if any)
        # argmax returns the first index of the max value (1). If max is 0, it returns 0.
        first_destruction_year = np.argmax(destruction_events, axis=1)
        # Check if it actually ever got destroyed
        was_destroyed = np.any(destruction_events, axis=1)
        
        # 2. Simulate Degradation (Fractional Loss)
        # Assuming degradation compounds annually: remaining_fraction = (1 - p_deg)^years_survived
        years_survived = np.where(was_destroyed, first_destruction_year, self.years)
        
        # Vectorized calculation of remaining biomass for each iteration
        final_biomasses = np.zeros(self.iterations)
        
        # If survived, it keeps biomass minus compounded degradation
        survived_mask = ~was_destroyed
        final_biomasses[survived_mask] = baseline_biomass * ((1 - self.p_degradation_fraction_annual) ** self.years)
        
        # If destroyed, we assume total loss for this MVP implementation
        final_biomasses[was_destroyed] = 0.0
        
        # 3. Calculate Risk Metrics
        expected_risk_adjusted_biomass = float(np.mean(final_biomasses))
        survival_probability = float(np.mean(survived_mask))
        
        # 4. Map to Rating
        rating = "C"
        if survival_probability > 0.90:
            rating = "AAA"
        elif survival_probability > 0.80:
            rating = "AA"
        elif survival_probability > 0.70:
            rating = "A"
        elif survival_probability > 0.50:
            rating = "B"
            
        logger.info(f"Simulation complete. Rating: {rating}, Risk-Adjusted Biomass: {expected_risk_adjusted_biomass:.2f} t/ha")
        
        return {
            "baseline_biomass_t_ha": round(baseline_biomass, 2),
            "risk_adjusted_biomass_t_ha": round(expected_risk_adjusted_biomass, 2),
            "carbon_credit_rating": rating,
            "metrics": {
                "survival_probability": round(survival_probability, 4),
                "iterations": self.iterations,
                "years_simulated": self.years
            }
        }
