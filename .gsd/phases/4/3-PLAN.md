---
phase: 4
plan: 3
wave: 3
depends_on: ["1", "2"]
files_modified: ["apps/web/src/components/ConfidenceRibbon.tsx", "apps/web/src/app/page.tsx"]
autonomous: true
user_setup: []

must_haves:
  truths:
    - "A Recharts-based 'Confidence Ribbon' chart is rendered when the simulation finishes"
    - "The chart visualizes the distribution of the 10,000 MCMC iterations in a user-friendly way"
  artifacts:
    - "apps/web/src/components/ConfidenceRibbon.tsx exists"
---

# Plan 4.3: Confidence Ribbon & Result Visualization

<objective>
Visualize the probabilistic output of the MCMC risk engine using Recharts. Build the "Confidence Ribbon", a compelling UI component that displays the AAA-C Carbon Credit Rating, the expected biomass survival, and the distribution of simulated outcomes.

Purpose: Deliver the core value-add of CarbonOps to the Project Developer: clear, defensible risk assessment.
Output: A polished dashboard component that appears when the background ARQ job finishes successfully.
</objective>

<context>
Load for context:
- .gsd/SPEC.md
- apps/web/src/hooks/useSimulation.ts
- apps/engine/src/risk_engine.py (to understand the return payload)
</context>

<tasks>

<task type="auto">
  <name>Build ConfidenceRibbon Component</name>
  <files>apps/web/src/components/ConfidenceRibbon.tsx</files>
  <action>
    Create `src/components/ConfidenceRibbon.tsx`.
    Implement a component that accepts the `results` payload from the Python engine.
    It should display:
    1. A large badge showing the `carbon_credit_rating` (e.g., "AAA").
    2. A visual breakdown showing `baseline_biomass_t_ha` vs `risk_adjusted_biomass_t_ha`.
    3. Use `recharts` to render a simple BarChart or ComposedChart visualizing the gap between Baseline and Risk-Adjusted expected value.
    Style it using Tailwind CSS to look premium and "Command Center" aesthetic (dark mode, Lucide React icons, neon accents).
    AVOID: Simple unstyled `JSON.stringify` dumps. This is the main money-maker screen.
  </action>
  <verify>Import and render the component in `page.tsx` with dummy data.</verify>
  <done>The application has a beautiful, convincing result dashboard.</done>
</task>

<task type="auto">
  <name>Final Polish of Main Dashboard Layout</name>
  <files>apps/web/src/app/page.tsx, apps/web/src/app/globals.css</files>
  <action>
    Update `page.tsx` structure.
    Implement a split-screen or overlay layout: Map on the left (or full screen), and a floating configuration/results panel on the right.
    Ensure loading states (spinner) exist while the hook's `status === "polling"`.
    When `status === "success"`, transition the panel to show the `ConfidenceRibbon`.
    Ensure the `html` and `body` in `layout.tsx`/`globals.css` default to dark mode by default (`bg-neutral-900 text-white`).
  </action>
  <verify>Run the Next.js dev server and draw a polygon. The UX should flow smoothly from drawing -> loading -> rendering the chart.</verify>
  <done>Next.js frontend MVP is complete and polished.</done>
</task>

</tasks>

<verification>
After all tasks, verify:
- [ ] End-to-end user flow: Open browser -> Draw Polygon -> See Spinner -> See Rating & Ribbon chart.
</verification>

<success_criteria>
- [ ] All tasks verified
- [ ] Must-haves confirmed
</success_criteria>
