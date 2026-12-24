# Babylon.js + WebGPU additive rendering layer

## Objective

Develop an optional Babylon.js rendering layer, preferring WebGPU and retaining Babylon's WebGL backend as a compatibility fallback. The current project continues to ship and run through its existing Three.js renderer. Babylon is an additive preview path until its visual quality, performance and lifecycle are validated and a separate production-switch decision is made.

This is not a wholesale replacement in the current migration stage. Preserve STRADA's simulation, driving, race, traffic, damage, audio, save data, user interface, assets, world streaming and private-drive behaviour.

## Protected starting point

- Base branch: `main`
- Base commit: `49c6e860c5370dbeac152e8b1a59f57cb88c219a`
- Migration branch: `babylon-webgpu-migration`
- Starting package versions: Three.js `0.180.0`, Vite `7.3.8`
- Verification scripts: `npm test`, `npm run build`, `npm run verify:route`, `npm run verify:portable`, `npm run verify:shaders`

The migration branch is isolated from `main`. Three.js remains a required dependency for the current application path.

## Runtime contract to preserve

The application currently constructs `Renderer(canvas, report)` in `src/main.js` and awaits `prepare(quality, redraw)`. The game loop relies on:

- `prepare`, `draw`, `refine`, `resize`, `setFidelity`, and `changeCar`
- `scene`, `camera`, `canvas`, `car`, `reflector`, and `rig`
- `r.getContext()` for GPU timing and device-facing helpers
- `images`, `trails`, `crashes`, `cockpit`, `leaves`, and the world streaming subsystems

The Babylon preview must not fake these Three.js objects or alter their source behaviour. It consumes explicit source-state packets and produces its own Babylon-native scene, camera, resources and lifecycle.

## Staged preview sequence

1. Establish this branch and automated baseline checks.
2. Introduce Babylon's engine bootstrap: WebGPU first, WebGL fallback, scene, camera, resize and device-loss lifecycle. Keep it opt-in.
3. Convert streamed road/terrain CPU packets to Babylon meshes without changing route generation.
4. Add a vehicle visual proxy synchronized from the existing vehicle; leave physics, controls and original assets intact.
5. Mirror lighting, shadows, reflections, weather and crash effects into the preview scene.
6. Port post-processing one pass at a time: color grading, bloom, glare, motion blur, depth of field and temporal reconstruction.
7. Compare the preview against the still-active Three.js renderer on real WebGPU and WebGL devices; profile performance and fix visual differences.
8. Only after the preview passes the acceptance gates and the owner explicitly approves a separate production migration should an application-entry-point switch be planned.

## Architectural boundaries

- Keep `src/drive.js`, race timing, traffic simulation, persistence, input, audio and network/private-drive logic renderer-independent.
- Keep `src/landscape.js` worker scheduling and CPU-side route/scatter generation; convert its output only at the Babylon geometry-upload boundary.
- Do not replace Three.js geometry, materials, textures, render targets, cube cameras, layers, shader uniforms or matrix/vector types in the active renderer during this preview stage.
- GLSL ES 3 shaders are not assumed to be WebGPU-compatible. Port each shader deliberately to Babylon-supported material pipelines or WGSL.
- Preserve existing binary vehicle and world assets.
- Do not combine this renderer work with Electron packaging.

## Acceptance gates

- Existing simulation and gameplay tests continue to pass.
- Production build, route verification and portable build checks pass.
- Optional Babylon preview boots through WebGPU on a supported browser/device and falls back to Babylon WebGL when WebGPU is unavailable.
- Route streaming, vehicles, camera modes, traffic, races, damage, weather, photo mode, saves and private-drive flows are checked in the preview.
- Shadows, reflections and every post-process are visually compared against the active Three.js reference.
- Performance and resource use are measured on target hardware; WebGPU is not assumed to be automatically faster.
- The active Three.js renderer and `main` branch remain intact until a separately approved production migration is fully validated.
