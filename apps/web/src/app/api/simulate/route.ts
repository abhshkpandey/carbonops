import { NextRequest, NextResponse } from "next/server";

const ENGINE_URL = process.env.NEXT_PUBLIC_ENGINE_API_URL || "http://127.0.0.1:8000";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();

        const response = await fetch(`${ENGINE_URL}/api/v1/projects/simulate`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify(body),
        });

        const data = await response.json();

        if (!response.ok) {
            return NextResponse.json({ error: data.detail || "Error communicating with Engine" }, { status: response.status });
        }

        return NextResponse.json(data);
    } catch (error: any) {
        return NextResponse.json({ error: "Internal Server Error", details: error.message }, { status: 500 });
    }
}
