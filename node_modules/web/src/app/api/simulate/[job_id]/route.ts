import { NextRequest, NextResponse } from "next/server";

export async function GET(
    req: NextRequest,
    { params }: { params: { job_id: string } }
) {
    try {
        const { job_id } = await params;

        // Pass the GET request to FastAPI
        const response = await fetch(`http://127.0.0.1:8000/api/v1/projects/simulate/${job_id}`, {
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
