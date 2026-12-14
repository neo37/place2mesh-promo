# Sculta Studio

> A scene does not exist until someone describes it. After that it exists in a queue.

A self-hosted web studio that turns text into 3D scenes for three.js, built on the [Sculta](../README.md) engine and Claude Haiku 5.5.

**Landing page and live demo viewer:** https://neo37.github.io/place2mesh-promo/

![Studio](https://neo37.github.io/place2mesh-promo/shots/desktop.png)

- **Chat.** Describe the scene in words. A planner LLM splits it into separate objects and queues them.
- **Queue.** Objects are built **one at a time**. The LLM writes Sculta-Pipe code, the server checks the geometry against the rest of the scene and retries up to 4 times with the error fed back. Each finished object appears at once in every open viewer (SSE).
- **✨ Improve scene.** Every object, one by one, gets a detail pass. Single objects can be improved too.
- **Objects.** Change one in words, edit its code by hand, undo, regenerate, reorder or delete it. Clicking the model in the viewer selects its object.
- **Bring your own mesh.** Upload GLB / OBJ / STL with a button or drag and drop it onto the viewer. You can then move, scale and recolor it from the chat.
- **Export.** The whole scene or any single object as GLB (for three.js), OBJ, STL, 3MF, STEP or `.sculta` source.
- **Video with characters.** Add a rigged GLB character or the built-in mannequin, get a shot script from the model, from **Auto** or from the JSON editor, preview it on a timeline, and record MP4/WebM in the browser. Details below.
- **MCP.** The same scenes and operations over remote MCP, for example from Claude Code.
- Password login, everything in Docker.

The web UI is in Russian.

## Run on a VDS

1 vCPU and 1 GB RAM is enough. The image build is the heaviest part; the service itself uses about 100 MB RAM.

```bash
git clone https://github.com/neo37/place2mesh-promo.git && cd place2mesh-promo/studio
cp .env.example .env      # set ANTHROPIC_API_KEY and your own APP_PASSWORD
docker compose up -d --build
```

The service listens on `127.0.0.1:3000`. You have three ways to reach it:

- **HTTPS with an automatic certificate (recommended).** Point a domain's A record at the VDS, set `DOMAIN=3d.example.com` and `PUBLIC_URL=https://3d.example.com` in `.env`, then run:
  ```bash
  docker compose --profile https up -d --build
  ```
- **Your own nginx.** Proxy to `127.0.0.1:3000` and set `proxy_buffering off` for `/api/scenes/*/events`.
- **No proxy, for testing only.** Set `BIND=0.0.0.0` and use port 3000. The password and the MCP token then travel in plain text.

Scenes, uploaded meshes and built GLBs live in `./data`. To back up, copy that folder.

| Variable | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | — | required for chat, generation and the detail pass |
| `MODEL` | `claude-haiku-5-5` | $0.10 / $0.50 per 1M tokens |
| `APP_PASSWORD` | — | web login and MCP bearer token |
| `PUBLIC_URL` | request host | base URL for MCP download links |
| `BIND`, `PORT` | `127.0.0.1`, `3000` | published address |
| `DOMAIN` | — | for the `https` profile (Caddy) |

## MCP (Claude Code)

```bash
claude mcp add --transport http sculta-studio https://3d.example.com/mcp \
  --header "Authorization: Bearer <APP_PASSWORD>"
```

| Tool | What it does |
|---|---|
| `list_scenes`, `create_scene`, `get_scene` | scenes, objects, bounding boxes, errors, code |
| `chat` | same as the web chat |
| `add_objects`, `modify_object`, `improve_scene` | generation by the server model, through the queue |
| `set_object_code` | your own Sculta code, no server LLM; returns errors and lint warnings |
| `remove_objects`, `undo_object` | delete, roll back |
| `upload_object` | GLB/OBJ/STL from base64 or a URL |
| `export` | signed download link (24 h); small files are embedded in the reply |
| `render` | PNG preview of the scene or one object |
| `queue_status`, `sculta_spec` | queue state, language reference |
| `get_video` | characters with clips, the script and its format, recorded videos with links |
| `add_character`, `remove_character` | rigged GLB from a URL or base64, or `builtin: "mannequin"` |
| `set_video_script`, `auto_video_script`, `generate_video_script` | script: your JSON, built automatically, or written by the server model |
| `delete_video` | remove a recorded file |

Changes made over MCP show up in the web UI immediately, and the other way round.

## Video

Tab **Видео**, three steps:

1. **Characters.** Upload a `.glb` with a skeleton and animation clips, or press **＋ Манекен**. The clip buttons preview a motion on the character. The first character gets an automatic script, so something moves right away.
2. **Script.** Describe the video in a sentence and press **✨ Написать сценарий**, or use **⚙ Авто** (no model needed), or edit the JSON. The beat list under the buttons shows who does what and when; click a row to jump there. **↶** returns the previous script.
3. **Recording.** Choose a size (as in the script, 720p, 1080p, vertical, square), fps and quality, then press **⏺ Записать**. Frames are rendered one by one at a fixed time step, so slow hardware makes recording slower, not choppier. The progress window shows the frames being recorded. The file is encoded with WebCodecs (H.264 in MP4, or VP9 in WebM) and saved in the scene.

The player under the viewer has play/pause (Space), a scrubber, and a camera toggle: the script camera with a dashed frame showing the crop, or a free orbit camera.

The script format is returned by `GET /api/video/spec` and by the MCP tool `get_video`. Coordinates are the scene's: Z up, meters. Characters are placed by their feet and scaled to their own height. A clip in a glTF file has to be named; Mixamo exports often call every clip `mixamo.com`, so rename them in Blender if you have several.

## How it works

```
src/server.js   HTTP: login, REST, SSE, downloads, /mcp
src/studio.js   scene operations and the one-job-at-a-time queue
src/llm.js      planner (chat → objects) and per-object code generator
src/engine.js   Sculta WASM: validate an object on top of the scene, build, export
src/store.js    storage in data/scenes/<id>/
src/mcp.js      MCP server (Streamable HTTP, stateless)
src/video.js    characters, video scripts (validation, auto script, LLM), recorded files
src/mannequin.js  built-in rigged mannequin, generated as glTF in code
public/         three.js UI; public/video.js is the video tab, public/timeline.js evaluates scripts
```

Each object is a snippet of Sculta-Pipe code whose part names start with the object's key (`sofa`, `sofa_legs`). This keeps objects from colliding and lets the viewer highlight them by GLB node name. The scene is rebuilt from all snippets after every change, which takes milliseconds. Token spend is reported at `GET /api/status`.

## Local development

```bash
npm install
ANTHROPIC_API_KEY=... APP_PASSWORD=dev npm run dev   # http://localhost:3000
```

Working notes, test status and Sculta gotchas: [NOTES.md](NOTES.md).

Sculta is GPL-3.0-or-later, and so is this studio.
