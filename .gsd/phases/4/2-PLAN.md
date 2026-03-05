---
phase: 4
plan: 2
wave: 2
depends_on: ["1"]
files_modified: ["apps/web/src/app/api/simulate/route.ts", "apps/web/src/hooks/useSimulation.ts", "apps/web/src/app/page.tsx"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "Next.js can securely forward GeoJSON to the FastAPI Engine"
    - "The frontend can poll the FastAPI worker status until completion"
  artifacts:
    - "apps/web/src/hooks/useSimulation.ts exists"
---

# Plan 4.2: Frontend-Backend Integration

<objective>
Connect the Next.js `Map` component's GeoJSON output to the Python engine. Implement an API route proxy and a React Hook that handles the async polling structure (queuing -> polling -> success/error).

Purpose: Enable full end-to-end communication from the user's browser to the MCMC PyTorch engine.
Output: A custom hook that returns `status`, `results`, and `triggerSimulation(polygon)`.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/engine/src/schemas.py (for payload structure expectations)
- apps/web/src/components/Map.tsx
- apps/engine/src/main.py (for FastAPI route structures)
</context>

<tasks>

<task type="auto">
  <name>Create Next.js API Proxy Routes</name>
  <files>apps/web/src/app/api/simulate/route.ts, apps/web/src/app/api/simulate/[job_id]/route.ts</files>
  <action>
    Create a `POST` handler in `src/app/api/simulate/route.ts` that acts as a secure proxy, forwarding the GeoJSON to `http://127.0.0.1:8000/api/v1/projects/simulate`.
    Create a `GET` handler in `src/app/api/simulate/[job_id]/route.ts` that proxies the status check to the FastAPI endpoint.
    AVOID: Hitting FastAPI directly from the browser (CORS). Route it through Next.js server actions or API routes.
  </action>
  <verify>A curl to `localhost:3000/api/simulate` forwards successfully to port 8000.</verify>
  <done>Next.js can talk to FastAPI safely.</done>
</task>

<task type="auto">
  <name>Create useSimulation Hook</name>
  <files>apps/web/src/hooks/useSimulation.ts</files>
  <action>
    Create `src/hooks/useSimulation.ts`.
    Implement state management for `status` (idle, loading, polling, success, error) and `result`.
    Implement `triggerSimulation(geojson)`:
    1. POST to `/api/simulate`
    2. Get `job_id`
    3. Start a `setInterval` or recursive timeout to GET `/api/simulate/[job_id]` every 2 seconds.
    4. Upon 'complete', set the final `result` state to the AAA-C rating payload.
  </action>
  <verify>No syntax errors in hook compilation.</verify>
  <done>Frontend has a robust async state machine for the 10-minute ML jobs.</done>
</task>

<task type="auto">
  <name>Wire Hook into Page</name>
  <files>apps/web/src/app/page.tsx</files>
  <action>
    Update `page.tsx` to handle the `onPolygonComplete` from the Map.
    Pass the polygon into `triggerSimulation`.
    Render a temporary loading state or raw JSON dump of the result to verify end-to-end success.
  </action>
  <verify>User draws a polygon, waits 5 seconds, and sees the AAA-C rating appear on the screen.</verify>
  <done>Full stack is connected.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Drawing a polygon on localhost:3000 actually triggers a job in the ARQ terminal.
- [ ] The Next.js UI updates when the ARQ job finishes.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
