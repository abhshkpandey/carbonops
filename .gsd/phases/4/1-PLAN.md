---
phase: 4
plan: 1
wave: 1
depends_on: ["3"]
files_modified: ["apps/web/package.json", "apps/web/src/app/page.tsx", "apps/web/src/components/Map.tsx"]
autonomous: true
user_setup:
  - service: "Mapbox"
    why: "Required for rendering the 3D terrain and satellite map"
    env_vars:
      - name: "NEXT_PUBLIC_MAPBOX_TOKEN"
        source: "Mapbox Account -> Tokens"

must_haves:
  truths:
    - "Next.js app is configured with Tailwind UI and Mapbox GL JS"
    - "A user can view a 3D terrain map and use drawing tools to create a GeoJSON polygon"
  artifacts:
    - "apps/web/src/components/Map.tsx exists"
---

# Plan 4.1: Mapbox UI & Polygon Drawing

<objective>
Configure the Next.js frontend with Tailwind CSS, Lucide React, and Mapbox GL JS. Implement an interactive map component that allows the user (Project Developer) to draw a target forest polygon.

Purpose: Provide the foundational UX for the CarbonOps platform, enabling geospatial input.
Output: A working Next.js page rendering a 3D Mapbox instance with `@mapbox/mapbox-gl-draw` capabilities.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/web/package.json
</context>

<tasks>

<task type="auto">
  <name>Install Frontend Dependencies</name>
  <files>apps/web/package.json</files>
  <action>
    Run `npm install mapbox-gl @mapbox/mapbox-gl-draw lucide-react axios recharts` in `apps/web`.
    Run `npm install -D @types/mapbox-gl @types/mapbox__mapbox-gl-draw`.
  </action>
  <verify>Check package.json for installed dependencies.</verify>
  <done>Frontend libraries for mapping, drawing, icons, fetching, and charting are installed.</done>
</task>

<task type="auto">
  <name>Implement Map Component</name>
  <files>apps/web/src/components/Map.tsx, apps/web/src/app/page.tsx</files>
  <action>
    Create `src/components/Map.tsx`.
    Initialize `mapboxgl.Map` with a dark satellite style (`mapbox://styles/mapbox/satellite-v9`) and 3D terrain enabled.
    Integrate `MapboxDraw` to allow polygon creation.
    Expose an `onPolygonComplete(geojson)` callback prop.
    Wire the `Map` component into `src/app/page.tsx`.
    AVOID: Complex state management right now. Just console.log the GeoJSON output when the user finishes drawing.
  </action>
  <verify>Run `npm run dev` in `apps/web` and verify map renders (requires MAPBOX_TOKEN).</verify>
  <done>The user can see the world in 3D and draw a boundary.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] Mapbox GL JS renders without errors in the browser console.
- [ ] Drawing a polygon successfully fires a callback with valid GeoJSON.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
