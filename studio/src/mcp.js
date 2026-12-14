// Remote MCP server (Streamable HTTP, stateless) exposing the same operations as the web UI.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import * as studio from './studio.js';
import { spec, specTopic, EXPORT_FORMATS, mimeOf } from './engine.js';
import { exportBytes } from './engine-pool.js';
import * as video from './video.js';

const text = (obj) => ({ content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 1) }] });
const WAIT_MS = 100_000;

function sceneSummary(scene, withCode = false) {
  return {
    id: scene.id, name: scene.name, version: scene.version,
    elements: scene.elements.map((e) => ({
      key: e.key, name: e.name, kind: e.kind, status: e.status, description: e.description,
      bbox: e.bbox, error: e.error || undefined, warnings: e.warnings?.length ? e.warnings : undefined,
      ...(withCode ? { code: e.code || e.failedCode } : {}),
    })),
  };
}

async function settle(entries, wait) {
  if (!wait) return entries.map(({ key, jobId }) => ({ key, jobId, status: 'queued' }));
  const timeout = new Promise((r) => setTimeout(() => r('timeout'), WAIT_MS));
  return Promise.all(entries.map(async ({ key, done }) => {
    const r = await Promise.race([done, timeout]);
    return r === 'timeout' ? { key, status: 'still building — check get_scene later' } : r;
  }));
}

/**
 * @param {object} ctx { link(path) → absolute signed URL }
 */
function buildServer(ctx) {
  const server = new McpServer({ name: 'sculta-studio', version: '1.0.0' }, {
    instructions:
      'Sculta Studio: shared 3D scenes for three.js, viewable live in the web UI. ' +
      'A scene is a list of objects ("elements"); each element is Sculta-Pipe code whose part names start with its key. ' +
      'Objects are built one at a time through a queue. Use chat or add_objects to let the server model them with its own LLM, ' +
      'or write code yourself with set_object_code (read sculta_spec first; Z-up meters, floor z=0). ' +
      'render returns a PNG preview; export returns a download link (GLB for three.js, also obj/stl/3mf/step/sculta). ' +
      'Video: add a rigged character (add_character, GLB with a skeleton, or the built-in mannequin), write a shot script ' +
      '(set_video_script / generate_video_script / auto_video_script; see get_video for the format). The video is rendered by three.js ' +
      'in the browser: open the web link from get_video, tab «Видео», button «Записать»; recorded files are listed by get_video.',
  });

  const sceneId = z.string().describe('Scene id from list_scenes / create_scene');
  const wait = z.boolean().default(true).describe('Wait (up to ~100 s) until the queued objects are built');

  server.registerTool('list_scenes', { description: 'List scenes.', inputSchema: {} }, async () => text(studio.listScenes()));

  server.registerTool('create_scene', {
    description: 'Create an empty scene. Returns its id and web link.',
    inputSchema: { name: z.string().optional() },
  }, async ({ name }) => {
    const s = studio.createScene(name);
    return text({ id: s.id, name: s.name, web: ctx.link(`/#${s.id}`, false) });
  });

  server.registerTool('get_scene', {
    description: 'Scene state: objects with status, bounding boxes (meters, Z-up), errors; optionally their code.',
    inputSchema: { scene_id: sceneId, include_code: z.boolean().default(false) },
  }, async ({ scene_id, include_code }) => text({ ...sceneSummary(studio.getScene(scene_id), include_code), queue: studio.queueState() }));

  server.registerTool('chat', {
    description: 'Send a natural-language request to the scene director (same as the web chat). It adds/changes/removes objects via the build queue.',
    inputSchema: { scene_id: sceneId, message: z.string(), wait },
  }, async ({ scene_id, message, wait: w }) => {
    const r = await studio.chat(scene_id, message, 'mcp');
    if (w) await studio.waitIdle(scene_id, WAIT_MS);
    return text({ reply: r.reply, queued: r.queued, scene: sceneSummary(studio.getScene(scene_id)) });
  });

  server.registerTool('add_objects', {
    description: 'Queue new objects; the server LLM writes their code one by one. Give precise descriptions with sizes (m) and placement.',
    inputSchema: {
      scene_id: sceneId,
      items: z.array(z.object({ name: z.string(), description: z.string() })).min(1),
      wait,
    },
  }, async ({ scene_id, items, wait: w }) => text(await settle(studio.addElements(scene_id, items), w)));

  server.registerTool('modify_object', {
    description: 'Queue a change to an object, described in words (the server LLM edits its code).',
    inputSchema: { scene_id: sceneId, key: z.string(), instruction: z.string(), wait },
  }, async ({ scene_id, key, instruction, wait: w }) => {
    const r = studio.modifyElement(scene_id, key, instruction);
    return text(await settle([{ key, ...r }], w));
  });

  server.registerTool('set_object_code', {
    description: 'Create or replace an object with your own Sculta-Pipe code (no server LLM). Part names must be KEY or start with KEY_; temporaries start with _. Returns build errors/warnings.',
    inputSchema: {
      scene_id: sceneId,
      key: z.string().optional().describe('Existing key to replace, or a new key (lowercase, a-z0-9_)'),
      name: z.string().optional().describe('Human name for a new object'),
      description: z.string().optional(),
      code: z.string(),
    },
  }, async ({ scene_id, key, name, description, code }) => {
    const r = studio.setElementCode(scene_id, { key, name, description, code });
    return text(await settle([r], true));
  });

  server.registerTool('improve_scene', {
    description: 'Detail pass: every object (or the listed keys) is re-modeled with more detail, one at a time.',
    inputSchema: { scene_id: sceneId, keys: z.array(z.string()).optional(), wishes: z.string().optional(), wait },
  }, async ({ scene_id, keys, wishes, wait: w }) => text(await settle(studio.improveScene(scene_id, keys, wishes), w)));

  server.registerTool('remove_objects', {
    description: 'Delete objects from the scene.',
    inputSchema: { scene_id: sceneId, keys: z.array(z.string()).min(1) },
  }, async ({ scene_id, keys }) => text({ removed: await studio.removeElements(scene_id, keys) }));

  server.registerTool('undo_object', {
    description: 'Restore the previous version of an object.',
    inputSchema: { scene_id: sceneId, key: z.string() },
  }, async ({ scene_id, key }) => { const el = await studio.undoElement(scene_id, key); return text({ key: el.key, bbox: el.bbox }); });

  server.registerTool('upload_object', {
    description: 'Upload a mesh (.glb/.obj/.stl) as a new object, from base64 data or a public URL. Afterwards move/scale it with modify_object or set_object_code.',
    inputSchema: {
      scene_id: sceneId,
      filename: z.string().describe('e.g. chair.glb'),
      name: z.string().optional(),
      data_base64: z.string().optional(),
      url: z.string().url().optional(),
    },
  }, async ({ scene_id, filename, name, data_base64, url }) => {
    let bytes;
    if (data_base64) bytes = Buffer.from(data_base64, 'base64');
    else if (url) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
      bytes = Buffer.from(await res.arrayBuffer());
    } else throw new Error('give data_base64 or url');
    const r = studio.importObject(scene_id, { name, filename, bytes });
    return text(await settle([r], true));
  });

  server.registerTool('export', {
    description: `Export the whole scene or one object. Formats: ${EXPORT_FORMATS.join(', ')}, sculta (source). Returns a download link valid for 24 h (curl -o it); small files are also embedded.`,
    inputSchema: { scene_id: sceneId, key: z.string().optional().describe('Object key; omit for the whole scene'), format: z.enum([...EXPORT_FORMATS, 'sculta']).default('glb') },
  }, async ({ scene_id, key, format }) => {
    const scene = studio.getScene(scene_id);
    const bytes = await exportBytes(scene, format, key);
    const qs = new URLSearchParams({ format, ...(key ? { key } : {}) });
    const url = ctx.link(`/api/scenes/${scene_id}/export?${qs}`, true);
    const content = [{ type: 'text', text: JSON.stringify({ url, bytes: bytes.length, format, key: key || null }) }];
    if (format === 'sculta') content.push({ type: 'text', text: bytes.toString('utf8') });
    else if (bytes.length < 1_500_000) {
      content.push({ type: 'resource', resource: { uri: url, mimeType: mimeOf(format), blob: bytes.toString('base64') } });
    }
    return { content };
  });

  server.registerTool('render', {
    description: 'PNG preview of the scene or one object (built-in studio renderer).',
    inputSchema: { scene_id: sceneId, key: z.string().optional(), view: z.enum(['iso', 'front', 'back', 'left', 'right', 'top', 'quad']).default('iso') },
  }, async ({ scene_id, key, view }) => {
    const png = await exportBytes(studio.getScene(scene_id), 'png', key, view);
    return { content: [{ type: 'image', data: png.toString('base64'), mimeType: 'image/png' }] };
  });

  // ── video ──
  const videoState = (scene) => ({
    web: ctx.link(`/#${scene.id}/video`, false),
    characters: (scene.characters || []).map(({ key, name, clips, bones, size }) => ({ key, name, bones, size, clips })),
    script: scene.video?.script || null,
    warnings: scene.video?.warnings?.length ? scene.video.warnings : undefined,
    videos: (scene.videos || []).map((v) => ({ ...v, url: ctx.link(`/api/scenes/${scene.id}/videos/${v.id}?download=1`, true) })),
  });

  server.registerTool('get_video', {
    description: 'Video state of a scene: characters with their animation clips, the current shot script, recorded videos (download links), and optionally the script format.',
    inputSchema: { scene_id: sceneId, include_format: z.boolean().default(true) },
  }, async ({ scene_id, include_format }) => {
    const st = videoState(studio.getScene(scene_id));
    return text(include_format ? { ...st, script_format: video.SCRIPT_DOC } : st);
  });

  server.registerTool('add_character', {
    description: 'Add a rigged character (GLB with a skin and animation clips) from a URL or base64, or builtin="mannequin" (15 bones; clips Idle, Walk, Run, Wave, Sit, Dance). The first character also gets an automatic script.',
    inputSchema: {
      scene_id: sceneId, name: z.string().optional(),
      builtin: z.enum(['mannequin']).optional(), url: z.string().url().optional(), data_base64: z.string().optional(),
    },
  }, async ({ scene_id, name, builtin, url, data_base64 }) => {
    let bytes;
    if (url) {
      const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!r.ok) throw new Error(`download failed: HTTP ${r.status}`);
      bytes = Buffer.from(await r.arrayBuffer());
    } else if (data_base64) bytes = Buffer.from(data_base64, 'base64');
    else if (!builtin) throw new Error('give url, data_base64 or builtin');
    const ch = video.addCharacter(scene_id, { name, builtin, bytes, filename: url ? new URL(url).pathname : 'character.glb' });
    return text({ added: ch, ...videoState(studio.getScene(scene_id)) });
  });

  server.registerTool('remove_character', {
    description: 'Remove a character (its actors are dropped from the script).',
    inputSchema: { scene_id: sceneId, key: z.string() },
  }, async ({ scene_id, key }) => { video.removeCharacter(scene_id, key); return text(videoState(studio.getScene(scene_id))); });

  server.registerTool('set_video_script', {
    description: 'Replace the shot script (JSON object or string, format in get_video). Returns the normalised script and warnings; errors are returned as text.',
    inputSchema: { scene_id: sceneId, script: z.union([z.string(), z.record(z.string(), z.any())]) },
  }, async ({ scene_id, script }) => {
    const v = video.setScript(scene_id, script, 'mcp');
    return text({ script: v.script, warnings: v.warnings, web: ctx.link(`/#${scene_id}/video`, false) });
  });

  server.registerTool('auto_video_script', {
    description: 'Build a script automatically: characters walk into a free spot, show their clips, the camera follows.',
    inputSchema: { scene_id: sceneId },
  }, async ({ scene_id }) => { const v = video.autoScriptFor(scene_id); return text({ script: v.script, warnings: v.warnings }); });

  server.registerTool('generate_video_script', {
    description: "Let the studio's LLM write or edit the script from a description (e.g. 'Anna walks to the window, waves, the camera circles her').",
    inputSchema: { scene_id: sceneId, prompt: z.string() },
  }, async ({ scene_id, prompt }) => {
    const v = await video.generateScript(scene_id, prompt);
    return text({ script: v.script, warnings: v.warnings, web: ctx.link(`/#${scene_id}/video`, false) });
  });

  server.registerTool('delete_video', {
    description: 'Delete a recorded video.',
    inputSchema: { scene_id: sceneId, video_id: z.string() },
  }, async ({ scene_id, video_id }) => { video.removeVideo(scene_id, video_id); return text({ ok: true }); });

  server.registerTool('queue_status', { description: 'What the build queue is doing.', inputSchema: {} }, async () => text(studio.queueState()));

  server.registerTool('sculta_spec', {
    description: 'Sculta-Pipe language reference (optionally a topic: deform, curves, uv, remesh, scene).',
    inputSchema: { topic: z.enum(['deform', 'curves', 'uv', 'remesh', 'scene']).optional() },
  }, async ({ topic }) => text(topic ? specTopic(topic) : spec()));

  return server;
}

/** Express handler for POST/GET/DELETE /mcp (stateless: a fresh server per request). */
export function mcpHandler(linkFor) {
  return async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null });
      return;
    }
    const server = buildServer({ link: (p, signed) => linkFor(req, p, signed) });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      console.error('mcp error', e);
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
    }
  };
}
