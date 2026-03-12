import { useState, useCallback, useRef, useEffect } from "react";
import { getSupabase } from "@/lib/supabase";

type SimulationStatus = "idle" | "loading" | "complete" | "error";

export interface AsyncJobResult {
    id: string;
    status: 'pending' | 'processing' | 'completed' | 'failed';
    net_co2e_yield?: number | null;
    pdf_report_url?: string | null;
    error_message?: string | null;
}

interface BillingContext {
    org_id?: string | null;
    project_id?: string | null;
    user_id?: string | null;
}

export function useSimulation() {
    const [status, setStatus] = useState<SimulationStatus>("idle");
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<AsyncJobResult | null>(null);
    const pollInterval = useRef<NodeJS.Timeout | null>(null);

    // Clean up polling on unmount
    useEffect(() => {
        return () => {
            if (pollInterval.current) clearInterval(pollInterval.current);
        };
    }, []);

    const triggerSimulation = useCallback(async (polygon: any, billing?: BillingContext) => {
        setStatus("loading");
        setError(null);
        setResult(null);
        if (pollInterval.current) clearInterval(pollInterval.current);

        try {
            const payload: Record<string, any> = {
                feature_collection: polygon,
                start_date: "2020-01-01",
                end_date: "2023-12-31",
            };
            if (billing?.org_id) payload.org_id = billing.org_id;
            if (billing?.project_id) payload.project_id = billing.project_id;
            if (billing?.user_id) payload.user_id = billing.user_id;

            // 1) Handoff to Next.js API
            const res = await fetch("/api/feasibility/start", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            if (!res.ok) {
                const text = await res.text();
                throw new Error("Failed to start job: " + text.slice(0, 100));
            }

            const data = await res.json();
            const jobId = data.job_id;
            
            if (!jobId) throw new Error("No job_id returned from gateway");

            // 2) Start polling Supabase
            const supabase = getSupabase();
            
            pollInterval.current = setInterval(async () => {
                const { data: job, error: dbError } = await supabase
                    .from('feasibility_jobs')
                    .select('*')
                    .eq('id', jobId)
                    .single();

                if (dbError) {
                    console.error("Poll error:", dbError);
                    return; // keep polling, might be transient
                }

                if (job) {
                    if (job.status === 'completed') {
                        clearInterval(pollInterval.current!);
                        setResult(job);
                        setStatus("complete");
                    } else if (job.status === 'failed') {
                        clearInterval(pollInterval.current!);
                        setError(job.error_message || "Async background job failed.");
                        setStatus("error");
                    } else {
                        // Keep loading for pending/processing
                        setResult(job); // Update partial state if needed
                    }
                }
            }, 5000);

        } catch (err: any) {
            setError(err.message);
            setStatus("error");
        }
    }, []);

    return { status, error, result, triggerSimulation };
}
