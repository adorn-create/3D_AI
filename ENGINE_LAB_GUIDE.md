# TITAN Engine Lab (prototype)

## What this adds

- Prompt-based V8 and X24 mechanical demo assemblies.
- Play/Pause controls and adjustable simulated RPM.
- Animated crankshaft, pistons, connecting rods and flywheel.
- Selectable fault scenarios: overheating, low oil pressure, cylinder misfire, knock and coolant leak.
- A diagnosis panel with illustrative symptoms, possible causes, and investigation/repair ideas.
- GLB/OBJ export through the existing exporters. Export captures the current static pose; runtime animation is not baked into the exported GLB.

## Try it

In the prompt box, enter either:

- `V8 four-stroke petrol engine with intake manifold, cylinder heads, exhaust headers and flywheel`
- `X24 engine with four cylinder banks and a central crankshaft`

Click **Generate engine + simulation**, then **Play engine** in the viewport toolbar. Change RPM with the slider. Choose a fault in **Simulate a fault** to see the symptom, likely causes and ideas to investigate.

## Important limits

This is a procedural mechanical visualization and a fault-scenario teaching aid. It is not a dimensionally accurate CAD engine, thermodynamic/combustion solver, ECU simulator, or safety-certified diagnostic system. The selected fault is injected by the user; the current build does not infer a real failure from physical sensors. The suggested checks are general troubleshooting ideas and should be verified against the specific engine's service manual by a qualified technician.

The X24 layout is an illustrative four-bank, 24-cylinder arrangement. It is not a claim that the generated geometry matches a particular production engine.

## Files

- `src/engineLab.ts`: engine geometry, animation and fault-scenario explanations.
- `src/App.tsx`: generation routing, simulation controls and inspector UI.
- `src/style.css`: Engine Lab UI styling.

## Verification

The changed TypeScript/TSX files passed a TypeScript transpilation syntax check. A complete `npm run build` was not available in the build environment because the installed dependency tree was incomplete and dependency installation did not finish. Run `npm install` and `npm run build` on the Windows development PC before treating this prototype as production-ready.
