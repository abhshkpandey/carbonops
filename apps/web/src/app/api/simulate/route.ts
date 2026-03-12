import { NextRequest, NextResponse } from "next/server";

const ENGINE_URL = process.env.NEXT_PUBLIC_ENGINE_API_URL || "http://127.0.0.1:8001";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();

        const response = await fetch(`${ENGINE_URL}/api/v1/projects/simulate/batch/sync`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });

        const rawText = await response.text();
        let data;
        try {
            data = JSON.parse(rawText);
        } catch (e: any) {
            console.error("Failed to parse Python engine response as JSON. RAW TEXT preview:", rawText.slice(0, 500));
            return NextResponse.json({ error: "Invalid JSON from engine", details: rawText.slice(0, 500) }, { status: 500 });
        }

        if (!response.ok) {
            return NextResponse.json({ error: data.detail || "Error communicating with Engine" }, { status: response.status });
        }

        return NextResponse.json(data);
    } catch (error: any) {
        console.error("Simulation API Error Details Object:", error);
        console.error("Simulation API Error Message:", error.message);
        
        const details = error.message.includes("fetch failed") || error.message.includes("ECONNREFUSED")
            ? "Cannot connect to the Python Engine on port 8001. Please make sure the backend is running."
            : error.message;

        return NextResponse.json({ error: "Internal Server Error", details }, { status: 500 });
    }
}
