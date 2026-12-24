# STRADA Babylon/WebGPU migration status

Branch: `babylon-webgpu-migration`

## Scope and safety

This branch develops an optional Babylon.js/WebGPU preview renderer alongside the existing Three.js game renderer. It is additive: Three.js remains the shipped renderer and the source of truth for simulation, driving, route generation, assets, world streaming, weather and gameplay. The `main` branch has not been changed.

The Babylon bridge is opt-in. Normal startup does not enable it and no gameplay system has been silently replaced.

## Implemented preview systems

- WebGPU-first Babylon runtime with Babylon WebGL fallback and device/context lifecycle hooks.
- Road-corridor conversion from existing CPU route packets.
- Vehicle visual proxy synchronized from the source vehicle; physics and source vehicle remain untouched.
- Babylon lighting mapped from the live source sun, key, bounce and mist values.
- Bounded directional shadow frustum, 2K default shadow map, exponential blur and streamed caster lifecycle.
- Vehicle-following environment reflection probe with shared reflection strength.
- Bounded rain, smoke and spark effect mirrors.
- Optional bridge synchronization and cleanup.
- Automated tests for runtime, road, vehicle, lighting, effects and all post-processing stages.
- Playwright browser smoke test covering both Babylon WebGPU and WebGL backends.

## Isolated post-processing passes

The original Three.js `Optics` system remains intact. Babylon ports are separate preview passes rather than a monolithic rewrite:

1. **Color grading** — contrast, saturation, dusk warmth, cool shadow toe, vignette, highlight shoulder and subtle grain.
2. **Bloom** — dedicated Babylon bloom stage; unrelated default-pipeline effects remain disabled.
3. **Glare** — thresholded radial screen-space scattering toward the projected source sun.
4. **Motion blur** — restrained radial screen-space blur driven by the source motion flag and vehicle speed. It is an approximation, not the original depth-aware per-pixel blur.
5. **Depth of field** — depth-aware neighbourhood blur, driven by the source photo-lens aperture and focus. It is an approximation of the original multi-view iris integration.
6. **Temporal AA/reconstruction candidate** — Babylon TAA initialized first in the camera chain, with history clamping. WebGL2 enables velocity-prepass reprojection. Babylon 9.40.0's WebGPU engine does not expose the MRT allocation required by this PrePassRenderer path, so WebGPU uses the safe stationary-camera TAA fallback instead of attempting unsupported reprojection.

A combined post-stack test verifies that all six optional stages can coexist on one preview camera.

## Browser smoke-test results

The latest Playwright run exercised the actual Babylon runtime and rendered eight frames per backend in headless Chromium using SwiftShader:

- **WebGPU:** backend selected successfully; all six stages rendered; depth texture available; no browser console errors. Velocity prepass is unavailable, so temporal reprojection is intentionally disabled and the safe TAA fallback is active.
- **WebGL2:** backend selected successfully; all six stages rendered; depth texture and velocity prepass available; temporal reprojection enabled; no browser console errors.

This validates backend startup, shader execution and resource cleanup in a software-rendered browser environment. It does not establish performance or visual parity on a physical GPU.

## Visual parity still outstanding

The current Babylon lighting/reflection and post-processing work is a first functional approximation, not pixel parity. STRADA's original renderer still contains custom systems that have not been fully reproduced:

- snapped temporal shadow atlas and its per-material integration;
- scheduled multi-face environment capture and the planar road mirror;
- original volumetric light shafts and multi-resolution glare extraction;
- depth-aware, per-pixel motion reprojection and moving-object handling on WebGPU;
- the complete depth-aware temporal history/reconstruction path;
- full photo iris integration and original film response.

These remain reference systems in Three.js and must not be removed until a browser/GPU comparison demonstrates acceptable quality and performance.

## Automated verification

Latest full CI run: [`51682519902`](https://github.com/Alexandervari/Strada/actions/runs/51682519902)

The run completed successfully for dependency installation, the full Node test suite, the WebGPU and WebGL browser smoke tests, production build, route-data verification, portable build and portable-build verification.

No physical-GPU visual comparison or local user-run test is claimed here.

## Next acceptance gates

1. Compare identical scenes and camera states against the active Three.js renderer on the target GPU: road materials, vehicle paint/glass, shadows, reflections, glare, motion blur, photo DOF and temporal stability.
2. Profile GPU/CPU frame time, memory and long-session resource cleanup on WebGPU and WebGL.
3. Decide whether to implement a custom WebGPU velocity/MRT path or keep the safe temporal fallback.
4. Fix visual and lifecycle differences before considering any production handoff.

Do not switch normal startup, delete Three.js, or modify `main` as part of this preview-stage work.
