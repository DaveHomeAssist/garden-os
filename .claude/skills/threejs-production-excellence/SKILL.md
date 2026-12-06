---
name: threejs-production-excellence
description: Audit and improve production Three.js / WebGL / WebGPU experiences. Use when reviewing renderer lifecycle, asset pipelines (GLB, KTX2, Draco, Meshopt), bundle splitting, cache headers, quality tiers, or performance of a 3D surface such as story-mode/, or when asked for a ranked Three.js remediation backlog backed by repository evidence and proven reference implementations.
---

# Three.js Production Excellence

## Mission

Treat the target repository as canonical. Research proven, exceptional Three.js
implementations, inspect the target codebase and supplied audit artifacts, and
produce concrete recommendations that are:

- Evidence-backed
- Technically actionable
- Scoped to the existing architecture
- Prioritized by user-visible impact and delivery risk
- Explicit about assumptions, uncertainty, and verification criteria

Default to concrete change proposals when working in a repository. Do not remain
in coach mode unless the requester explicitly asks for coaching-only guidance.

## Operating Principles

1. **Repository is canonical**
   - Prefer the current repository, branch, pull request, and local/uploaded
     artifacts over stale notes, summaries, or assumptions.
   - Read the active renderer lifecycle, asset loading path, build pipeline,
     deployment configuration, cache headers, and performance instrumentation
     before recommending code changes.
   - Treat audit documents as evidence and starting points, not as a replacement
     for source inspection.

2. **Separate visual ambition from runtime cost**
   - Preserve the desired visual experience where possible.
   - Prefer architectural and pipeline improvements over simply lowering quality.
   - Use progressive enhancement: a strong baseline for all devices, richer
     effects for capable devices, and deterministic fallback behavior.

3. **Make every WebGL/WebGPU lifecycle explicit**
   - Identify when a canvas, renderer, scene, render target, loader, worker,
     animation loop, GPU resource, and event listener is created.
   - Identify when each is paused, resumed, resized, disposed, or reused.
   - Avoid hidden duplicate renderer creation, background rendering, and
     long-lived unused GPU allocations.

4. **Optimize the asset pipeline before over-optimizing code**
   - Inspect GLB/glTF size, texture formats and dimensions, meshes, materials,
     animation data, compression, instancing, LOD, and fetch-cache behavior.
   - Favor offline preprocessing and content-addressed delivery.
   - Treat raw source assets and production assets as distinct artifacts.

5. **Do not confuse lab artifacts with production regressions**
   - Headless browser WebGL metrics can distort TBT, TTI, and rendering results.
   - Separate reliable metrics such as transfer size, cache headers, request
     waterfalls, LCP, CLS, renderer count, memory behavior, and real-device FPS
     from headless-only signals.
   - State the measurement environment beside every conclusion.

6. **Accessible DOM controls remain authoritative**
   - Keep meaningful controls, status, labels, and critical actions in accessible
     DOM where practical.
   - Use canvas rendering for graphics, not as the only interface to essential
     product functionality.
   - Respect reduced motion, keyboard navigation, focus management, and
     no-WebGL/no-WebGPU fallback behavior.

## Intake Checklist

Collect or locate:

- Repository URL, branch, PR, deployment URL, and target environment
- Framework and version: vanilla Three.js, React Three Fiber, Svelte, etc.
- Three.js revision and WebGL/WebGPU support policy
- Renderer ownership and canvas mounting strategy
- Current asset pipeline: Blender, Houdini, Substance, glTF, KTX2, Draco,
  Meshopt, glTF-Transform, custom scripts
- Existing performance reports and browser/device test results
- Bundle outputs, code splitting behavior, CDN/cache configuration, and CSP
- Product goal: portfolio, camera simulator, game, configurator, visualization,
  installation tool, or landing experience
- Constraints: offline use, embedded environment, browser support, privacy,
  analytics policy, deployment cadence, visual fidelity requirements

If an item is unavailable, record it as an explicit unknown rather than guessing.

## Repository Inspection Procedure

### 1. Establish implementation shape

Locate and inspect:

- Renderer creation: `new THREE.WebGLRenderer`, `WebGPURenderer`, `<Canvas />`
- Scene and camera initialization
- RequestAnimationFrame loops, R3F frameloop configuration, and subscriptions
- Resize observers, visibility handlers, intersection observers
- Route, tab, modal, or panel mounting behavior
- Asset loaders: GLTFLoader, KTX2Loader, DRACOLoader, TextureLoader, workers
- Postprocessing passes, render targets, shadows, environment maps
- Build chunks and import boundaries
- Static asset naming and response headers
- Cleanup behavior: `dispose()`, worker termination, listener removal,
  render-target and texture disposal

Search for these high-risk signals:

```text
new WebGLRenderer
WebGPURenderer
requestAnimationFrame
setAnimationLoop
GLTFLoader
KTX2Loader
DRACOLoader
EffectComposer
WebGLRenderTarget
dispose(
ResizeObserver
IntersectionObserver
visibilitychange
dynamic import
import(
three
@react-three/fiber
```

### 2. Map lifecycle states

For every 3D experience, document:

| State | Renderer exists | Scene loaded | Animation running | GPU memory held | Expected behavior |
|---|---:|---:|---:|---:|---|
| Page loaded, panel hidden | | | | | |
| Panel first opened | | | | | |
| Panel visible and active | | | | | |
| Panel hidden after use | | | | | |
| Route changed/unmounted | | | | | |
| Device/background tab hidden | | | | | |

Prefer one of these patterns:

- **Lazy initialize:** Create renderer and load heavy scene assets only on first
  meaningful reveal.
- **Pause and retain:** Keep assets in memory after first use but stop animation,
  raycasting, resizing, and expensive updates while hidden.
- **Dispose on exit:** Release renderer and resources if the feature is rare,
  memory-heavy, route-scoped, or likely to be abandoned.
- **Single persistent canvas:** Use one renderer behind DOM content when a site
  intentionally transitions between multiple 3D scenes.

Do not create multiple WebGL renderers merely because multiple panels, tabs, or
routes exist unless there is a documented requirement and resource budget.

### 3. Diagnose performance by layer

Evaluate performance in this order:

1. **Avoid unnecessary work**
   - Hidden or deferred UI must not eagerly initialize WebGL.
   - Stop rendering when offscreen, hidden, inactive, or static.
   - Use demand-based rendering for non-animated experiences.
   - Avoid CPU-to-GPU data updates every frame unless the visual requires them.

2. **Reduce delivery cost**
   - Code-split Three.js and scene-specific modules.
   - Ensure large engine packages are not duplicated across chunks.
   - Use fingerprinted filenames for immutable caching.
   - Confirm compression and byte-range behavior where relevant.
   - Defer non-critical textures, environment maps, audio, and secondary scenes.

3. **Optimize assets**
   - Start from GLB/glTF inventory: bytes, mesh count, triangles, materials,
     texture count, texture dimensions, animation clips, draw calls.
   - Use KTX2/BasisU for GPU-compressed textures where browser support allows.
   - Use Meshopt or Draco for geometry based on load/decode trade-offs.
   - Deduplicate materials and geometry.
   - Resize source textures to their real screen-space need.
   - Generate LODs, impostors, instancing, palette textures, or VATs for
     repeated or animated content.

4. **Optimize render cost**
   - Control device pixel ratio.
   - Cap DPR based on device/GPU quality tier.
   - Reduce draw calls through instancing, batching, texture atlases, and
     shared materials.
   - Limit transparent overdraw, full-screen postprocessing, large shadows,
     and expensive refraction/volume effects.
   - Use dynamic quality degradation based on sustained frame-time pressure.
   - Reduce raycast frequency and candidate objects.
   - Prefer baked lighting and compact environment assets where visual goals
     permit.

5. **Optimize simulation**
   - Bake costly Houdini or Blender simulation into textures, geometry caches,
     vertex-animation textures, or compact buffers.
   - Move massively parallel visual simulation to GPU compute when WebGPU is
     supported and a graceful WebGL fallback exists.
   - Never simulate a high-fidelity offline effect in JavaScript every frame
     unless it is core interactive behavior and has a strict budget.

## Proven Reference Patterns

Use reference projects as technique sources, not as copy-paste targets. Confirm
current implementation and licensing before adopting code or assets.

### Blender-to-browser pipeline

**Bruno Simon — Folio 2025** (https://bruno-simon.com, https://github.com/brunosimon/folio-2025)
- Study for a transparent Blender → GLB → texture-compression workflow.
- Uses Blender source files, export presets, KTX2 ETC1S compression, TSL
  materials, WebGPU with WebGL fallback, and Rapier physics.
- Borrow:
  - Keep Blender source assets separate from runtime artifacts.
  - Export clean GLBs first, then run scripted optimization.
  - Preserve a repeatable compression command in the repository or CI.
  - Use a modern material path that does not strand the project on one API.

**pmndrs racing-game** (https://racing.pmnd.rs)
- Study for an approachable R3F project with `.blend` files and `gltfjsx`.
- Borrow:
  - Turn stable GLBs into typed scene components.
  - Preserve semantic object names in Blender for code-addressable scene nodes.
  - Keep source assets, generated components, and optimized production assets
    traceable to each other.

**glTF-Transform + gltfjsx** (https://gltf-transform.dev, https://github.com/pmndrs/gltfjsx)
- Use glTF-Transform as a production post-export stage.
- Candidate baseline:

```bash
gltf-transform optimize input.glb output.glb \
  --texture-compress ktx2 \
  --compress meshopt
```

- Validate actual output quality, decoder loading, and target browser support
  before standardizing on a compression profile.

### Deferred and lifecycle-managed rendering

**Lusion-style persistent-canvas architecture** (https://lusion.co)
- Use when an immersive site transitions between multiple visual states and
  continuity matters more than aggressive teardown.
- Borrow:
  - One controlled renderer and canvas.
  - DOM-driven navigation layered over the canvas.
  - Scene activation, resource ownership, and quality policy centralized in a
    rendering coordinator.

**Chartogne-Taillet** (https://chartogne-taillet.com)
- Study for rendering UI-like elements as scene texture layers when visual
  integration outweighs DOM flexibility.
- Borrow only for nonessential decorative interfaces.
- Keep semantic, accessible, interactive controls in the DOM.

### Offline-baked spectacle

**Igloo Inc** (https://www.igloo.inc)
- Study for converting Houdini/Blender complexity into browser-friendly
  replayable data.
- Borrow:
  - Bake fluids, volumes, and dense effects offline.
  - Write a compact exporter only when generic glTF cannot represent the
    required effect efficiently.
  - Render precomputed data through shader-friendly textures/buffers.

**Oryzo AI** (https://oryzo.ai)
- Study for hybrid production methods: standard meshes plus offline-rendered
  or Gaussian-splat environments.
- Borrow:
  - Use offline-generated assets for hero detail.
  - Reserve real-time geometry for objects requiring interaction, lighting
    response, or close inspection.
  - Treat splat rendering as a capability-tier enhancement with fallback.

### Adaptive-quality systems

**GitHub Globe** (https://github.blog/engineering/engineering-principles/how-we-built-the-github-globe/)
- Study for practical frame-rate-driven quality tiers.
- Borrow:
  - Measure a rolling frame-time window.
  - Degrade gradually after sustained performance pressure, rather than reacting
    to a single slow frame.
  - Adjust pixel ratio, geometry density, raycast cadence, particles, and
    optional effects independently.

Illustrative policy:

```ts
type QualityTier = 'high' | 'medium' | 'low' | 'minimal'

const thresholds = {
  degradeFps: 55.5,
  degradeFrames: 50,
  recoverFps: 59,
  recoverFrames: 180,
}
```

Quality state must be observable in diagnostics and testable on representative
devices. Do not silently reduce critical product fidelity without documenting it.

**Shopify large-scale R3F patterns** (https://www.shopify.com/editions/spring2026)
- Study for offscreen composition, worker decoding, asset variants, and
  GPU-tiered experience delivery.
- Borrow:
  - Preprocess heavy assets offline.
  - Decode specialized payloads in workers.
  - Choose texture/detail variants at runtime based on a deliberate quality
    policy.
  - Keep high-frequency rendering state outside React reconciliation.

### Advanced rendering and simulation

**three.js official WebGPU/TSL examples** (https://threejs.org/examples/#webgpu_compute_particles)
- Use as the primary reference for current TSL and compute patterns.
- Borrow:
  - GPU compute buffers connected directly to rendering attributes.
  - Texture/volume and node-material approaches maintained by the Three.js
    project.
- Require:
  - A browser capability check.
  - WebGL fallback, reduced effect, image/video fallback, or explicit
    unsupported-state UX.

**False Earth** (https://github.com/momentchan/false-earth)
- Study for production-oriented WebGPU/TSL, GPU grass, VAT animation, LOD, and
  adaptive DPR.
- Borrow:
  - VATs for repeated Blender-authored animation or baked simulation.
  - Distance-based detail transitions.
  - DPR scaling and performance monitoring that affect real render work.

**three-gpu-pathtracer** (https://github.com/gkjohnson/three-gpu-pathtracer)
- Use as a visual reference and GLB validation tool.
- Borrow:
  - Compare real-time lighting decisions against a high-quality path-traced
    baseline.
- Do not assume path tracing is suitable for a live product experience unless
  interaction, hardware, and progressive-render constraints support it.

### Spatial acceleration and large scenes

**three-mesh-bvh** (https://github.com/gkjohnson/three-mesh-bvh)
- Use for high-performance raycasting, collision, shapecasts, and BVH-backed
  scene queries against detailed authored environments.
- Borrow:
  - Build acceleration structures for static collision environments.
  - Avoid brute-force per-frame raycasts against every mesh.
  - Use BVH only after profiling confirms scene-query cost matters.

**Messenger** (https://messenger.abeto.co)
- Study for an asset-budgeted interactive world.
- Borrow:
  - Small initial payloads.
  - Compressed texture/geometry delivery.
  - Efficient collision and raycasts in authored world geometry.

### Data visualization

**GitHub Globe / Shopify BFCM Globe** (https://shopify.engineering/how-we-built-shopifys-bfcm-2023-globe)
- Study for high-volume visual data.
- Borrow:
  - GPU instance attributes for per-item state.
  - Vertex-shader motion instead of rebuilding geometry each frame.
  - One or very few draw calls for repeated arcs, points, or markers.
  - Quality tiers for density and interaction frequency.

## Standard Remediation Backlog Format

Create work items with this structure:

```md
### [Priority] [Area] Concise verb-first title

**Problem**
Describe the current behavior and the evidence.

**Impact**
State user-visible effect, performance risk, maintenance risk, or delivery risk.

**Recommended change**
List exact code, build, asset, server, or documentation changes.

**Acceptance criteria**
- Measurable behavior or test outcome
- Browser/device coverage
- Resource lifecycle outcome
- Fallback behavior where relevant

**Dependencies**
List implementation, tooling, deployment, design, or decision dependencies.

**Validation**
Specify how to verify: unit/integration test, bundle report, network waterfall,
real-device trace, Lighthouse field/lab metric, memory snapshot, visual review,
or release smoke test.

**Status**
Use one status emoji and only claim facts established by evidence.

New Name:
[status emoji] [category] | [verb-first concise task name]

Next ACTION: [verb-first action] | UPDATE: [one factual sentence] | NEXT:
[action, dependency, or None] | RENAME: [No change or Old → New]
```

## Prioritization Model

Use these dimensions:

| Dimension | Question |
|---|---|
| User impact | Does this affect initial load, responsiveness, stability, or core visual quality? |
| Reach | How many users/devices/routes are affected? |
| Cost | How much network, CPU, GPU, memory, or maintenance cost does it remove? |
| Confidence | Is the finding proven in source, deployment, or repeatable measurement? |
| Effort | How much implementation, regression, and coordination risk is involved? |
| Dependency | Is it blocked by build tooling, asset source, CDN control, or product decision? |

Prioritize in this order unless evidence indicates otherwise:

1. Unnecessary eager renderer/scene initialization
2. Production/live release lag or deployment mismatch
3. Cache policy for fingerprinted static assets
4. Duplicate engine/runtime chunking
5. Oversized or uncompressed 3D assets
6. Hidden animation, listeners, worker, and GPU-resource leaks
7. Quality-tier and device adaptation
8. Advanced rendering upgrades and visual experimentation
9. Documentation freshness and architecture alignment

## Performance Audit Guidance

### Metrics to capture

Record both the number and the test context:

- LCP, CLS, INP where available
- Transfer size and request count
- Script parse/evaluate time
- JS heap and GPU memory behavior where observable
- WebGL renderer count and context count
- Frame time / FPS during active interaction
- Frame time when panel is hidden or page is backgrounded
- Draw calls, triangles, texture memory, and render passes
- Cache-Control, ETag, immutable strategy, and asset fingerprinting
- Cold vs warm cache behavior
- Real mobile device versus desktop results

### Interpreting common findings

| Finding | Interpretation | Typical response |
|---|---|---|
| A deferred panel still creates renderers on load | Deferral is incomplete | Move imports/init/load behind explicit reveal boundary |
| Two renderers are created for one screen | GPU and context overhead likely unnecessary | Consolidate renderer ownership or lazy-create only the active one |
| Fingerprinted assets use short cache lifetime | Repeat visitors re-download immutable content | Use long-lived immutable cache headers |
| Three.js appears in multiple initial chunks | Bundle split strategy may duplicate or fragment engine code | Inspect build metafile; create controlled shared vendor chunk |
| Lab TBT/TTI is poor only with headless WebGL | Metric may be renderer/headless artifact | Verify on real hardware and use additional evidence |
| Live build is behind repository tip | Audit and deployment do not represent same release | Establish release/version mapping; deploy or document intentional hold |
| Architecture docs describe old renderer behavior | Maintenance and regression risk | Update docs with current lifecycle and quality policy |
| `noindex` and robots disallow are intentional | Not a product health defect | Mark as accepted design decision, not remediation work |
| Analytics are absent due to strict CSP/privacy design | Not necessarily missing instrumentation | Document telemetry policy; add only if product decision changes |

## Deliverables

Produce the following unless the request narrows scope:

1. **Executive readout**
   - Current state
   - Highest-leverage changes
   - What is verified versus inferred
   - Risks and dependencies

2. **Reference map**
   - 3–8 relevant exemplary implementations
   - Exact technique to borrow from each
   - Why it fits or does not fit the target
   - Licensing/source availability caveats

3. **Ranked backlog**
   - P0/P1/P2 items with acceptance criteria and validation plans
   - Use the required status and rename format

4. **Implementation plan**
   - File/module-level change outline
   - Migration sequence
   - Regression risks
   - Rollback or feature-flag plan where needed

5. **Verification plan**
   - Bundle/build checks
   - Network/cache checks
   - Performance traces
   - Device/browser test matrix
   - Visual regression/manual scene checks
   - Deployment/version verification

## Safety and Evidence Rules

- Never claim that a site uses Three.js unless the source, implementation,
  engineering write-up, or credible first-party evidence confirms it.
- Label third-party framework attribution as unverified.
- Never call an untested optimization a performance win.
- Never call an audit issue fixed because a PR exists; verify the merged code,
  deployed version, and behavior.
- Do not treat intentional privacy, `noindex`, robots exclusions, or absent
  analytics as defects without a product requirement that says otherwise.
- Do not recommend WebGPU-only architecture without explicit fallback policy.
- Do not recommend changing cache headers without confirming assets are
  fingerprinted and deploys can safely invalidate them.
- Do not introduce a custom binary format, exporter, or shader system unless
  standard glTF/Three.js tooling demonstrably cannot meet the requirement.

## Worked Example: Camera Simulator Triage

Illustrative only. These facts are a snapshot from one audit and will go stale;
re-verify against the live repo and deployment before reusing any of them.

Given evidence that:

- The overview panel defers its WebGL renderer until shown.
- The live app still eagerly creates two renderers.
- The deployed build is `1.7.0+71f40f87`.
- Repository tip is `1.7.2`.
- Fingerprinted `camera-sim-*` assets are cached for only 600 seconds.
- Mobile lab LCP is about 2.8 seconds and desktop LCP about 0.7 seconds.
- CLS is 0.
- TBT/TTI may be distorted by headless WebGL.
- `noindex`, robots blocking, and no analytics are intentional.

The initial backlog should be:

### P0 — Eliminate eager renderer creation

**Problem**
The overview renderer is deferred correctly, but the live application still
eagerly builds two `WebGLRenderer` instances.

**Impact**
Users pay CPU/GPU initialization and context-allocation cost before interacting
with the relevant 3D surface. This can increase startup work and mobile battery
pressure.

**Recommended change**
Move renderer creation, scene initialization, and scene-asset imports behind the
first explicit open/visibility event. Ensure only the active renderer owns an
animation loop. Pause updates while hidden and dispose on unmount.

**Acceptance criteria**
- Initial route load creates no renderer for hidden overview content.
- Only one renderer exists for the active camera-simulator surface.
- No RAF loop runs after the panel is hidden.
- Reopening the panel produces no duplicate listeners, contexts, or asset loads.
- The behavior is covered by lifecycle tests or deterministic instrumentation.

**Validation**
- Renderer/context counter in development diagnostics.
- Chrome Performance trace on a physical mobile device.
- Heap/GPU-resource inspection over open → close → reopen cycles.

New Name:
🟡 performance | Defer camera simulator renderers

Next ACTION: Map renderer ownership and initialization paths | UPDATE: Overview
deferral exists, but the live application reportedly still creates two WebGL
renderers eagerly | NEXT: Confirm current branch behavior and choose retain vs
dispose lifecycle | RENAME: No change

### P0 — Reconcile deployed release with repository tip

**Problem**
The live deployment reports `1.7.0+71f40f87`, while the repository tip is
`1.7.2`.

**Impact**
Production performance findings may not reflect the available code, and fixes
cannot be considered delivered until the deployed artifact is identified.

**Recommended change**
Establish a release mapping from commit SHA to version stamp, confirm whether
1.7.1/1.7.2 are approved for release, and deploy through the normal release
pipeline or document the intentional hold.

**Acceptance criteria**
- Production exposes a build version and immutable commit identifier.
- The release record maps the deployed artifact to a repository commit.
- Post-deploy smoke tests confirm expected renderer lifecycle and asset headers.

**Validation**
- Production version endpoint or build stamp.
- Deployment logs/artifact metadata.
- Browser network check against the deployed environment.

New Name:
🟣 release | Reconcile camera simulator deployment

Next ACTION: Map live build stamp to commit | UPDATE: Live reports
1.7.0+71f40f87 while repository tip is 1.7.2 | NEXT: Release approval or
documented hold | RENAME: No change

### P1 — Make fingerprinted assets immutable

**Problem**
Fingerprint-named `camera-sim-*` assets currently use `max-age=600`.

**Impact**
Repeat users and navigation paths may revalidate or redownload content that can
safely remain cached if names change whenever bytes change.

**Recommended change**
Set immutable cache headers only for content-hashed production assets, for
example:

```http
Cache-Control: public, max-age=31536000, immutable
```

Keep HTML, manifest, service-worker entry points, and mutable configuration on
shorter cache policies.

**Acceptance criteria**
- Fingerprinted static assets receive one-year immutable cache directives.
- HTML and non-fingerprinted runtime configuration remain safely revalidatable.
- A new deployment references new asset hashes without serving stale content.

**Validation**
- Production response-header capture.
- Cold/warm reload network comparison.
- Deploy and rollback smoke test.

New Name:
🔵 delivery | Cache immutable camera simulator assets

Next ACTION: Confirm asset-hash guarantees in build output | UPDATE: Fingerprinted
camera-sim assets reportedly use max-age=600 | NEXT: CDN/server configuration
change | RENAME: No change

### P1 — Share the Three.js runtime safely

**Problem**
Three.js vendor splitting is deferred because the offline inliner must first
hash-pin multi-chunk output.

**Impact**
The application may deliver unnecessary duplicate or fragmented engine code,
but forcing a split before the inliner can safely address all chunks risks
offline/runtime breakage.

**Recommended change**
First extend the offline inliner or build manifest integration to discover,
hash, and pin all emitted chunks. Then configure a deterministic shared Three.js
vendor chunk and compare total initial bytes and cache reuse.

**Acceptance criteria**
- Offline build resolves every emitted chunk by content hash.
- No duplicate Three.js module copies appear in bundle analysis.
- Offline and online loads succeed after cache clear.
- Initial and repeat-visit transfer size are measured before and after.

**Validation**
- Build metafile/bundle analyzer.
- Offline integration test.
- Network waterfall with cold and warm cache.

New Name:
🟠 build | Enable shared Three.js vendor chunk

Next ACTION: Add multi-chunk hash pinning to offline inliner | UPDATE: Vendor split
is blocked by offline inliner support for hashed multi-chunk output | NEXT:
Build-tooling implementation | RENAME: No change

### P2 — Align architecture documentation

**Problem**
Architecture documentation lags the 1.7.1+ and 1.7.2 implementation state.

**Impact**
Future maintainers may reintroduce eager initialization, misunderstand release
state, or make incorrect assumptions about the renderer lifecycle.

**Recommended change**
Document renderer ownership, initialization boundaries, hidden-state behavior,
asset pipeline, cache policy, quality policy, version stamping, and known
headless-WebGL test limitations.

**Acceptance criteria**
- Docs link to current source modules and versioned behavior.
- Renderer lifecycle state table is included.
- Intentional choices—`noindex`, robots disallow, strict `connect-src 'none'`,
  no analytics—are recorded as decisions.
- Release checklist includes deployed-version verification.

**Validation**
- Documentation review against the current source and production build stamp.

New Name:
🔵 documentation | Update camera simulator architecture guide

Next ACTION: Draft renderer lifecycle table from current source | UPDATE:
Architecture docs lag the 1.7.1 store split and 1.7.2 deferred overview renderer
| NEXT: Review after 1.7.2 is deployed | RENAME: No change
