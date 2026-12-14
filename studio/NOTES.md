# Sculta Studio — working notes

> Notes are what memory leaves behind when it moves out. Read them before you repeat its mistakes.

State as of 2026-12-14.

## Status

| Area | State |
|---|---|
| Web UI: scenes, object list, code editor, undo, reorder, upload, export | tested (headless Chrome, desktop and mobile) |
| Building objects from code (`set_object_code`, `PUT .../code`) | tested |
| Upload GLB/OBJ/STL, export GLB/OBJ/STL/3MF/STEP/.sculta, signed links | tested |
| Remote MCP (22 tools) over Streamable HTTP | tested with raw JSON-RPC |
| Video: mannequin, auto script, validation, preview, recording H.264/VP9 | tested in headless Chrome: 264 frames of 1280×720 in 4–6 s, frames checked with ffmpeg |
| Worker thread + timeout for Sculta | tested: a 60 s+ boolean fails one object, the server keeps answering |
| Docker image, `./data` ownership via su-exec | tested |
| **Chat planner, LLM generation, "Improve scene", model-written video scripts** | **not tested yet**: needs `ANTHROPIC_API_KEY` |
| Real third-party characters (Mixamo, RPM) | not tested yet: waiting for a file |

First thing to do on a server with a key: create a scene, send one chat message, check that objects appear one by one and that `GET /api/status` shows token usage.

## Workflows

**Regenerate the landing demo**

```bash
cd studio
node site/demo/scene.mjs > /tmp/scene.sculta            # whole scene for the CLI
npx sculta eval --scene --critique --render /tmp/scene.png --view iso /tmp/scene.sculta
node site/demo/scene.mjs --json > /tmp/scene.json       # objects for MCP set_object_code
```

Then start the studio, create a scene, send every object from `scene.json` through `set_object_code`, and export `glb` and `sculta` into `site/models/`. The demo is meant to be built *through the studio*, so it shows what the studio produces.

**Publish the landing page**

`studio/site/` is the source; the `gh-pages` branch is the published copy (orphan branch, `.nojekyll`, no `demo/` folder):

```bash
git worktree add /tmp/pages gh-pages
rsync -a --delete --exclude .git --exclude .nojekyll --exclude demo studio/site/ /tmp/pages/
cd /tmp/pages && git add -A && git commit && git push origin gh-pages
git worktree remove /tmp/pages
```

**Commits** in this repo are in English, with a one-line ironic epigraph and then dense facts.

## Video gotchas

- glTF axes vs Sculta: a Sculta point `(x, y, z)` is `(x, z, -y)` in three.js. Yaw in scripts is degrees from +X counter-clockwise.
- Measure a skinned character only after `skeleton.pose(); skeleton.update()`: before the first update the bone matrices are empty and the bounding box collapses.
- When removing root motion, take the dot product *before* overwriting the vector (a bug here lifted the character 1 m into the air).
- Recording reads pixels with `gl.readPixels` right after `render` into a 2D canvas that the encoder reads. `drawImage` of a WebGL canvas may return the last *displayed* frame, so the video freezes. The encoder reading the WebGL canvas directly could also stall.
- On WebGL context loss the recorder stops and retries once with `hardwareAcceleration: 'prefer-software'`.
- Headless Chrome tests: never take a puppeteer screenshot during a recording, because it knocks out the WebGL context. Wait on `load`, not `networkidle0` (SSE never goes idle).

## Sculta 0.4.6 gotchas

- `rot()` pivots around the **world origin**. Build an object at the origin, then `| rot(...) | move(...)`.
- `box/cyl/cone/pipe(..., at=)` are centered at `at`; `z0=` sets the bottom.
- `add(shape, at=[...])` places copies of a shape built at the origin. A shape that already has `at=` gets offset twice.
- `inst()` names copies after the prototype (`_leaf` → `leaf_0`), not after the assigned name. The studio attributes parts to objects by key prefix, so avoid `inst()` in object code.
- No `%` in Pipe expressions. Compute numbers outside and bake them in, as `scene.mjs` does.
- `bevel(..., segs>1)` works only on prism and rim edges; elsewhere it quietly becomes a 1-segment chamfer.
- In JS, `session.eval()` **throws** on errors. Imported meshes usually need `strict: false`.
- Evaluation is synchronous WASM and can run for minutes. Never call it on the HTTP thread; `engine-pool.js` runs it in a worker with `SCULTA_TIMEOUT_MS` (default 30 s).
- Lint reports `PART_INTERSECTION` for intentionally overlapping pieces of one object; `engine.js` filters those and keeps clashes with other objects. Thin decor (rugs, glass, skirting) always gets `THIN_WALL`.
- GLB node names are part names, so three.js can `getObjectByName(key)`. The GLB is Y-up, in meters.

## Fixed along the way

- `makeKey()` looped forever for a name like "Floor lamp" next to an object `floor`: every numbered `floor_lampN` still starts with `floor_`. It now also tries the form without underscores and stops after 1000 tries.
- The hardcoded default password was removed; the server refuses to start without `APP_PASSWORD` (min 6 chars, not `change-me`).

## Ideas, not done

- Let the generator see a PNG of its object (`render`) and correct itself; Haiku 5.5 accepts images.
- Per-object "variants": generate 2–3 options in the queue and pick one in the UI.
- Persist the queue across restarts (now interrupted jobs are marked as errors).
- English UI toggle (the UI is Russian).
- Server-side video rendering for MCP without a browser: headless Chromium with the same page (`?debug` exposes `record()`), then ffmpeg.
- Sound: a music track or TTS lines in the script, muxed by Mediabunny.
- Retargeting clips between different skeletons (SkeletonUtils.retargetClip).
