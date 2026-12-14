<img src="studio/site/logo.svg" width="96" alt="Place2Mesh logo: an isometric cube whose top face is text, left face a triangle mesh and right face a play button, with a speech-bubble tail" />

# Place2Mesh

**Describe a place. Receive a 3D.** Then put people in it and film them.

The logo is the whole pipeline in one cube: words on top, a mesh on the side, a video on the other side, and a speech-bubble tail, because it all starts with a sentence.

> A room is a description that stopped arguing with itself. A video is the same room after someone has agreed to walk through it.

Place2Mesh is a self-hosted studio that turns words into three.js scenes and short videos. A cheap language model plans the place, the [Sculta](https://github.com/wrong-nebula/sculta) engine builds it one object at a time, rigged characters walk through it, and the browser films the result.

**[Live demo](https://neo37.github.io/place2mesh-promo/)** · [Studio guide](studio/README.md) · [Run on a VDS](studio/README.md#run-on-a-vds) · [Working notes](studio/NOTES.md)

<a href="https://neo37.github.io/place2mesh-promo/"><img src="studio/site/shots/desktop.png" alt="Place2Mesh studio: three.js viewer and the object list" width="100%" /></a>

## What it does

| | |
|---|---|
| **Chat → scene** | Describe a place in words. A planner (Claude Haiku 5.5) splits it into objects with sizes and positions and puts them in a queue. |
| **One object at a time** | For each object the model writes Sculta-Pipe code. The server builds it on top of the scene, checks the geometry, feeds errors back and retries. Every finished object appears at once in all open viewers. |
| **✨ Improve scene** | A detail pass over every object, one by one. Single objects can be improved, edited in words, edited as code, undone, regenerated or reordered. |
| **Your own meshes** | Upload GLB, OBJ or STL with a button or by dropping it on the viewer. |
| **Export** | The scene or any object as GLB (for three.js), OBJ, STL, 3MF, STEP or `.sculta` source. In three.js every object is a named node. |
| **Characters and video** | Add a rigged character (a GLB with a skeleton, or the built-in mannequin), write a shot script in words, preview it on a timeline, and record MP4 right in the browser. |
| **MCP** | Everything above over remote MCP: 22 tools for Claude Code or any MCP client. Changes show up in the web UI immediately. |
| **Self-hosted** | One Docker container, a password, files on disk. The UI is in Russian. |

## Video with characters

Sculta builds still geometry; it has no skeletons. Characters therefore bypass the engine and go straight into three.js:

1. **Character.** A `.glb` with a skin and animation clips: Mixamo, Blender, Ready Player Me and the like. Convert FBX to GLB first. A built-in mannequin (15 bones; Idle, Walk, Run, Wave, Sit, Dance) lets you try everything without a file. Horizontal root motion is removed, so clips play in place and the script moves the actor.
2. **Script.** JSON in scene coordinates: actors, their actions over time (`clip`, walk `to` a point, `face` a target, `at` a seat), and camera keyframes (`pos`/`look`, `follow` an actor, hard `cut`). Three ways to get one:
   - the model writes it from a sentence ("she walks to the window and waves, the camera circles her");
   - **Auto** builds one without a model: characters walk to a free spot, avoiding furniture, and show their clips;
   - the JSON editor; the server validates every change.
3. **Preview.** A player under the viewer: play, scrub, a list of beats you can click, a dashed frame showing what gets into the video, and free or script camera.
4. **Recording.** Frames are rendered one by one in the user's browser at a fixed step, so the video does not stutter even on a slow machine. They are encoded with WebCodecs ([Mediabunny](https://mediabunny.dev)) to MP4/H.264, or WebM/VP9 where H.264 is unavailable. Formats: 720p, 1080p, vertical 1080×1920, square. The file is saved in the scene with a player, a download button and a 24-hour link.

An 11-second 1280×720 clip in the 109-part demo room recorded in 4–6 seconds in headless Chrome with software rendering, no GPU. A real graphics card is faster.

## Quick start

```bash
git clone https://github.com/neo37/place2mesh-promo.git && cd place2mesh-promo/studio
cp .env.example .env            # set ANTHROPIC_API_KEY and your own APP_PASSWORD
docker compose up -d --build    # → http://127.0.0.1:3000
```

Without Docker: `npm ci && APP_PASSWORD=... node src/server.js`. HTTPS through Caddy, nginx settings and all variables are in the [studio guide](studio/README.md#run-on-a-vds).

Without `ANTHROPIC_API_KEY` the studio still works: code objects, uploads, export, characters, the auto script and recording. Only the chat and model-written scripts are off.

## Server requirements

Rendering happens in the browser, so the server only stores files, validates code and talks to the model.

| | Minimum | Comfortable |
|---|---|---|
| CPU | 1 vCPU | 2 vCPU |
| RAM | 1 GB (with the 18-object demo scene the service took 115 MB, peaking at 132 MB) | 2 GB |
| Disk | 10 GB | 20–50 GB: characters 5–50 MB each, a minute of 1080p video ≈ 30–60 MB |
| GPU | not needed | not needed |

Rendering on the server (for "give me a video" over MCP without a browser) is not built yet. It would add headless Chromium and ffmpeg: 4–8 vCPU, 8 GB RAM, a ~1.2 GB image. Without a GPU, expect very roughly 2–10 frames per second at 720p.

## MCP

```bash
claude mcp add --transport http place2mesh https://3d.example.com/mcp \
  --header "Authorization: Bearer <APP_PASSWORD>"
```

| Area | Tools |
|---|---|
| Scenes | `list_scenes`, `create_scene`, `get_scene`, `chat`, `queue_status` |
| Objects | `add_objects`, `modify_object`, `set_object_code`, `improve_scene`, `remove_objects`, `undo_object`, `upload_object` |
| Output | `export` (signed link, small files embedded), `render` (PNG), `sculta_spec` |
| Video | `get_video` (characters, clips, script, format, recorded files), `add_character`, `remove_character`, `set_video_script`, `auto_video_script`, `generate_video_script`, `delete_video` |

Over MCP the video is prepared, not filmed: `get_video` returns a link that opens the studio on the **Видео** tab, where one button records it.

## Inside

```
studio/
  src/server.js       HTTP: login, REST, SSE, downloads, /mcp
  src/studio.js       scene operations and the one-job-at-a-time build queue
  src/llm.js          planner, per-object code writer, video script writer
  src/engine*.js      Sculta WASM in a worker thread with a timeout
  src/video.js        characters, scripts, auto script, recorded videos
  src/mannequin.js    the built-in rigged mannequin, generated as glTF in code
  src/mcp.js          remote MCP (Streamable HTTP, stateless)
  public/             web UI: viewer, chat, objects, video tab
  public/timeline.js  script evaluator shared by the browser and the server
  site/               the GitHub Pages landing (EN/RU/DE) and the demo scene generator
crates/, wasm/, …     the Sculta engine, upstream and unchanged
```

The rest of the repository is the Sculta engine by [wrong-nebula](https://github.com/wrong-nebula/sculta): a pure-Rust headless modeling engine with a declarative pipe language, manifold booleans and a CPU renderer. Its own README is kept in [docs/sculta-engine-readme.md](docs/sculta-engine-readme.md).

## Status

- Works and is tested: scenes from code, the queue, uploads, every export format, MCP, Docker, characters, scripts, preview, recording (headless Chrome, H.264 and VP9).
- Not yet tested with a real key: the chat, model-written objects and scripts. That is the first thing to check on a server with `ANTHROPIC_API_KEY`.
- Not built yet: rendering on the server, audio, retargeting clips between different skeletons.

## License

GPL-3.0-or-later, like Sculta.
