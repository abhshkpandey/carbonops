'use client';

import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { Activity, Loader2 } from 'lucide-react';
import { useSimulation } from '@/hooks/useSimulation';
import ConfidenceRibbon from '@/components/ConfidenceRibbon';

// Dynamically import the Map to avoid SSR issues with Mapbox window object
const MapComponent = dynamic(() => import('@/components/Map'), {
  ssr: false,
  loading: () => <div className="w-full h-screen bg-neutral-900 flex items-center justify-center text-white"><Loader2 className="w-8 h-8 animate-spin text-emerald-500" /></div>
});

export default function Dashboard() {
  const [polygon, setPolygon] = useState<any | null>(null);
  const { status, error, result, triggerSimulation } = useSimulation();

  const handlePolygonComplete = (geojson: any) => {
    console.log("Polygon Drawn:", geojson);
    setPolygon(geojson);
    triggerSimulation(geojson);
  };

  return (
    <main className="relative w-full h-screen overflow-hidden bg-neutral-900 text-white font-sans">

      {/* 3D Terrian Map Background */}
      <div className="absolute inset-0 z-0">
        <MapComponent onPolygonComplete={handlePolygonComplete} />
      </div>

      {/* Floating UI Panel */}
      <div className="absolute top-4 left-4 z-10 w-96 bg-neutral-900/90 backdrop-blur-md border border-neutral-700 rounded-xl shadow-2xl p-6 flex flex-col gap-4">
        <div className="flex items-center gap-3 border-b border-neutral-700 pb-4">
          <div className="p-2 bg-emerald-500/20 rounded-lg">
            <Activity className="w-6 h-6 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">CarbonOps</h1>
            <p className="text-xs text-neutral-400 uppercase tracking-widest">Risk Command Center</p>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-neutral-800/50 rounded-lg p-4 border border-neutral-700/50">
            <h3 className="text-sm font-medium text-neutral-300 mb-2">Step 1: Define Target Area</h3>
            <p className="text-sm text-neutral-400">
              Use the polygon tool on the map to draw the boundary of the forest project.
            </p>
          </div>

          {(status === "loading" || status === "polling") && (
            <div className="bg-emerald-900/20 border border-emerald-800/50 rounded-lg p-4 flex items-center gap-4">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-400" />
              <div>
                <h3 className="text-sm font-medium text-emerald-400">Running AI Engines</h3>
                <p className="text-xs text-neutral-400">Harvesting data & simulating MCMC risk...</p>
              </div>
            </div>
          )}

          {status === "error" && (
            <div className="bg-red-900/20 border border-red-800/50 rounded-lg p-4">
              <h3 className="text-sm font-medium text-red-500 mb-2">Simulation Failed</h3>
              <p className="text-xs text-neutral-400">{error || "Unknown error occurred"}</p>
            </div>
          )}

          {status === "complete" && result && result.result && (
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
              <ConfidenceRibbon
                rating={result.result.results.carbon_credit_rating}
                baseline={result.result.results.baseline_biomass_t_ha}
                riskAdjusted={result.result.results.risk_adjusted_biomass_t_ha}
                survivalProb={result.result.results.metrics.survival_probability}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
