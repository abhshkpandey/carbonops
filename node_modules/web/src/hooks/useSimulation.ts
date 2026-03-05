import { useState, useCallback, useRef } from "react";

type SimulationStatus = "idle" | "loading" | "polling" | "complete" | "error";

interface SimulationResult {
    job_id: string;
    status: string;
    result?: {
        status: string;
        polygon_processed: any;
        results: {
            baseline_biomass_t_ha: number;
            risk_adjusted_biomass_t_ha: number;
            carbon_credit_rating: string;
            metrics: any;
        };
    };
}

export function useSimulation() {
    const [status, setStatus] = useState<SimulationStatus>("idle");
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<SimulationResult | null>(null);

    const pollIntervalRef = useRef<NodeJS.Timeout | null>(null);

    const clearTimer = () => {
        if (pollIntervalRef.current) {
            clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
        }
    };

    const pollStatus = async (jobId: string) => {
        try {
            const res = await fetch(`/api/simulate/${jobId}`);
            if (!res.ok) {
                throw new Error("Failed to poll status");
            }
            const data: SimulationResult = await res.json();

            console.log(`Polling status for ${jobId}: ${data.status}`);

            if (data.status === "complete") {
                clearTimer();
                setResult(data);
                setStatus("complete");
            }
        } catch (err: any) {
            clearTimer();
            setError(err.message);
            setStatus("error");
        }
    };

    const triggerSimulation = useCallback(async (polygon: any) => {
        setStatus("loading");
        setError(null);
        setResult(null);
        clearTimer();

        try {
            const payload = {
                polygon: polygon,
                start_date: "2020-01-01",
                end_date: "2023-12-31"
            };

            const res = await fetch("/api/simulate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const errData = await res.json();
                throw new Error(errData.error || "Failed to start simulation");
            }

            const data = await res.json();
            const jobId = data.job_id;

            setStatus("polling");

            // Start polling every 2 seconds
            pollIntervalRef.current = setInterval(() => pollStatus(jobId), 2000);

        } catch (err: any) {
            setError(err.message);
            setStatus("error");
        }
    }, []);

    return { status, error, result, triggerSimulation };
}
