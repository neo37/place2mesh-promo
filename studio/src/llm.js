// Claude calls: the planner (chat → queue of elements) and the per-element code generator.
import Anthropic from '@anthropic-ai/sdk';
import { spec, specTopic } from './engine.js';

const client = new Anthropic();
export const MODEL = process.env.MODEL || 'claude-haiku-5-5';
export const llmEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

const usage = { input: 0, output: 0, cacheRead: 0, calls: 0 };
export const getUsage = () => ({ ...usage, model: MODEL });
function track(u) {
  usage.calls++;
  usage.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  usage.cacheRead += u.cache_read_input_tokens || 0;
  usage.output += u.output_tokens || 0;
}

const textOf = (msg) => msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();

function check(msg) {
  if (msg.stop_reason === 'refusal') throw new Error('Модель отказалась выполнять запрос');
  if (msg.stop_reason === 'max_tokens') throw new Error('Ответ модели обрезан (max_tokens)');
}

// ───────────────────────────── Code generator ─────────────────────────────

const GEN_SYSTEM = `You write Sculta-Pipe code for ONE object ("element") of a 3D scene. The scene is assembled from many elements, each written separately.

${spec()}

${specTopic('scene')}

Scene conventions:
- Z is up, units are meters, the floor is the plane z=0. +Y is "back/north", +X is "right/east".
- Use absolute coordinates. Never reference parts of other elements (no on(other), no add(other)).
- Every part name you assign MUST be exactly KEY or start with KEY_ (KEY is given in the task). Temporaries start with "_".
- Prefer ONE part per object: build pieces as _temporaries and union them with add(...). Use several parts (KEY_xxx) only for pieces with different materials.
- Every final part gets mat("name", color=(r,g,b), roughness=..., metallic=...) with realistic colors.
- box(sx,sy,sz,at=(x,y,z)) and cyl(...,at=) are centered at "at"; use z0= or align_z0(0) to stand things on the floor.
- bevel segs>1 only works on prism rims; for very rounded organic shapes use sphere/scale or subsurf(1).
- Pieces that belong together must overlap slightly so add() produces one watertight solid; avoid paper-thin geometry (< 0.005 m).
- Keep it reasonably light: segs <= 48, subsurf <= 2.

Reply with ONLY the code in a single \`\`\`sculta block, no explanations.`;

function extractCode(text) {
  const m = text.match(/```(?:sculta|python|text)?\s*\n([\s\S]*?)```/);
  return (m ? m[1] : text).trim();
}

/**
 * Generate code for an element. `task` = { mode: create|modify|improve, key, name, description, code?, instruction? }
 * `context` = text describing other elements. `feedback` = previous attempts' errors.
 */
export async function generateElementCode(task, context, feedback = []) {
  const lines = [
    `Scene so far (other elements, bbox in meters):\n${context || '(empty)'}`,
    '',
    `KEY: ${task.key}`,
    `Object: ${task.name}`,
    task.description ? `Description: ${task.description}` : '',
  ];
  if (task.mode === 'create') lines.push('', 'Write the code for this object.');
  if (task.mode === 'modify') lines.push('', `Current code:\n\`\`\`sculta\n${task.code}\n\`\`\``, '', `Change request: ${task.instruction}`, 'Return the full updated code.');
  if (task.mode === 'improve') {
    lines.push('', `Current code:\n\`\`\`sculta\n${task.code}\n\`\`\``, '',
      'Make this object more detailed and realistic: add secondary details (bevels, trims, handles, legs, seams, small parts, material variation via KEY_xxx parts) while keeping its overall size, position and style. Return the full updated code.');
    if (task.instruction) lines.push(`Extra wishes: ${task.instruction}`);
  }
  if (task.mode === 'import') {
    lines.push('', `Current code (an uploaded mesh, keep the load(...) call exactly):\n\`\`\`sculta\n${task.code}\n\`\`\``, '', `Change request: ${task.instruction}`, 'Only transform it (move/rot/scale/align_z0/mat). Return the full updated code.');
  }
  for (const f of feedback) lines.push('', `Your previous attempt:\n\`\`\`sculta\n${f.code}\n\`\`\`\nfailed with: ${f.error}\nFix it.`);

  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium' },
    system: [{ type: 'text', text: GEN_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: lines.filter((l) => l !== null).join('\n') }],
  });
  track(msg.usage);
  check(msg);
  return extractCode(textOf(msg));
}

// ───────────────────────────── Planner (chat) ─────────────────────────────

const PLAN_SYSTEM = `You are the director of a 3D scene editor. The user describes a scene in natural language; you turn it into separate objects ("elements"). Each element is later modeled on its own, one at a time, by a code generator that sees ONLY its description and the bounding boxes of the other elements.

Coordinates: Z up, meters, floor at z=0, +Y = back, +X = right. A typical room is centered at the origin.

Rules:
- One element per physical object (each wall, the floor, each piece of furniture, each lamp...). Groups of identical small things (e.g. 4 chairs) may be one element if described precisely.
- Every description must be self-contained and precise: what it is, style, materials/colors, overall dimensions (W×D×H in m) and placement (center x,y and the z it stands on, rotation). Check the existing bounding boxes so objects don't overlap and stand on the floor/on their support.
- To change an existing object use modify_element; to delete use remove_elements; to add detail to everything use improve_scene.
- Uploaded objects (kind=import) can only be moved/rotated/scaled/recolored.
- After calling tools, answer the user briefly (1–3 sentences) in the user's language. If the request is unclear, ask instead of guessing.`;

const PLAN_TOOLS = [
  {
    name: 'add_elements',
    description: 'Queue new objects for modeling, in the order they should be built (supports first: floor, walls, then furniture, then small items).',
    input_schema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Short human name in the user language, e.g. "Диван"' },
              description: { type: 'string', description: 'Precise self-contained description with dimensions, placement, materials.' },
            },
            required: ['name', 'description'],
            additionalProperties: false,
          },
        },
      },
      required: ['items'],
      additionalProperties: false,
    },
  },
  {
    name: 'modify_element',
    description: 'Queue a change to an existing object.',
    input_schema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Element key from the scene state' },
        instruction: { type: 'string', description: 'What to change, precisely (sizes in meters, positions, colors).' },
      },
      required: ['key', 'instruction'],
      additionalProperties: false,
    },
  },
  {
    name: 'remove_elements',
    description: 'Delete objects from the scene.',
    input_schema: {
      type: 'object',
      properties: { keys: { type: 'array', items: { type: 'string' } } },
      required: ['keys'],
      additionalProperties: false,
    },
  },
  {
    name: 'improve_scene',
    description: 'Queue a detail pass for every object (or the listed keys): each object gets more geometric detail, one at a time.',
    input_schema: {
      type: 'object',
      properties: {
        keys: { type: 'array', items: { type: 'string' }, description: 'Optional subset; omit for all objects.' },
        wishes: { type: 'string', description: 'Optional style wishes for the detail pass.' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'rename_scene',
    description: 'Rename the scene.',
    input_schema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'], additionalProperties: false },
  },
];

/**
 * Run the planner on a user message. `handlers[toolName](input)` executes a tool
 * and returns a short result string. Returns the assistant's text reply.
 */
export async function plan(history, stateText, userText, handlers) {
  const messages = [
    ...history.slice(-16).map((m) => ({ role: m.role, content: m.text })),
    { role: 'user', content: `Current scene state:\n${stateText}\n\nUser message:\n${userText}` },
  ];
  // History must start with a user turn and alternate; drop a leading assistant turn.
  while (messages.length && messages[0].role !== 'user') messages.shift();

  let reply = '';
  for (let i = 0; i < 6; i++) {
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: PLAN_SYSTEM }],
      tools: PLAN_TOOLS.map((t, k) => (k === PLAN_TOOLS.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t)),
      messages,
    });
    track(msg.usage);
    check(msg);
    reply = textOf(msg) || reply;
    if (msg.stop_reason !== 'tool_use') break;
    messages.push({ role: 'assistant', content: msg.content });
    const results = [];
    for (const b of msg.content) {
      if (b.type !== 'tool_use') continue;
      try {
        const out = await handlers[b.name](b.input);
        results.push({ type: 'tool_result', tool_use_id: b.id, content: String(out) });
      } catch (e) {
        results.push({ type: 'tool_result', tool_use_id: b.id, content: String(e.message || e), is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  return reply || 'Готово.';
}

// ───────────────────────────── Video script ─────────────────────────────

/** Write a video script (JSON) for the scene's characters. Returns the parsed object (or raw text on bad JSON). */
export async function generateVideoScript({ doc, sceneText, charactersText, current, prompt, feedback = [] }) {
  const lines = [
    `Scene objects (bounding boxes, meters, Z up):\n${sceneText}`,
    '',
    `Characters (use these keys and clip names exactly):\n${charactersText}`,
    '',
    current ? `Current script (change it if the request is an edit):\n${JSON.stringify(current)}` : 'There is no script yet.',
    '',
    `Request: ${prompt || 'a short, lively video that shows the characters in this scene'}`,
  ];
  if (feedback.length) lines.push('', `Your previous answer was rejected:\n${feedback.at(-1)}\nFix these problems.`);
  const msg = await client.messages.create({
    model: MODEL,
    max_tokens: 12000,
    output_config: { effort: 'medium' },
    system: [{ type: 'text', text: `You direct short videos with animated characters inside a 3D scene.\n\n${doc}\n\nReply with ONLY the script in a single \`\`\`json block.`, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: lines.join('\n') }],
  });
  track(msg.usage);
  check(msg);
  const text = textOf(msg);
  const m = text.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  const body = (m ? m[1] : text).trim();
  try { return JSON.parse(body); } catch { return body; }
}
