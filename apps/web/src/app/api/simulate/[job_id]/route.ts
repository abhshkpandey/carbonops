import { NextRequest, NextResponse } from "next/server";

const ENGINE_URL = process.env.NEXT_PUBLIC_ENGINE_API_URL || "http://127.0.0.1:8002";

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ job_id: string }> }
) {
    try {
        const { job_id } = await params;

        // Pass the GET request to FastAPI
        const response = await fetch(`${ENGINE_URL}/api/v1/projects/simulate/${job_id}`, {
            method: "GET",
            // Add no-cache explicitly since Next.js fetches are aggressively cached by default
            cache: "no-store",
        });

        const data = await response.json();

        if (!response.ok) {
            return NextResponse.json({ error: data.detail || "Error polling Engine" }, { status: response.status });
        }

        return NextResponse.json(data);
    } catch (error: any) {
        return NextResponse.json({ error: "Internal Server Error", details: error.message }, { status: 500 });
    }
}
