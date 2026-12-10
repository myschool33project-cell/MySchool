// MySchool AI server — Cloudflare Worker (free tier is enough).
// Setup: wrangler secret put ANTHROPIC_API_KEY ; wrangler secret put ADMIN_KEY ; (optional vars) ALLOW_ORIGIN=https://your-site , MODEL
// Then set window.MS_AI_URL (or AI_URL in index.html) to the worker address.
// Firebase rules: allow public read on /library and /tests, write only for the admin (like siteContent).
const SYS = `You build school-test question banks from one section of a book. Write in the same language as the text.
1. Find the chapters/units in this section. If the section starts in the middle of the previous chapter, reuse EXACTLY the previous chapter title given.
2. For each chapter write multiple-choice questions based only on the text: easy (facts), medium (understanding), hard (analysis/application). Aim for 4-8 per difficulty, scaled to how much content the chapter has in this section.
3. Exactly 4 options, one correct (answer = index 0-3), plausible distractors, a one-sentence explanation.`;
const TOOL = { name: 'save_tests', description: 'Save chapters and questions', input_schema: { type: 'object', required: ['chapters'], properties: { chapters: { type: 'array', items: { type: 'object', required: ['title', 'questions'], properties: { title: { type: 'string' }, questions: { type: 'array', items: { type: 'object', required: ['q', 'options', 'answer', 'difficulty'], properties: { q: { type: 'string' }, options: { type: 'array', items: { type: 'string' } }, answer: { type: 'integer' }, difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] }, explanation: { type: 'string' } } } } } } } } } };
export default {
  async fetch(req, env) {
    const cors = { 'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*', 'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key', 'Access-Control-Allow-Methods': 'POST,OPTIONS' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/chunk') return new Response('not found', { status: 404, headers: cors });
    if (req.headers.get('X-Admin-Key') !== env.ADMIN_KEY) return new Response('forbidden', { status: 403, headers: cors });
    const { text, prev, part, parts } = await req.json();
    if (!text || text.length > 60000) return new Response('bad request', { status: 400, headers: cors });
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: env.MODEL || 'claude-sonnet-5-5', max_tokens: 8000, system: SYS, tools: [TOOL], tool_choice: { type: 'tool', name: 'save_tests' },
        messages: [{ role: 'user', content: `Section ${part} of ${parts}. Previous chapter title: ${prev || 'none'}\n\n${text}` }] }),
    });
    if (!r.ok) return new Response(await r.text(), { status: r.status === 429 ? 429 : 502, headers: cors });
    const j = await r.json(), tu = (j.content || []).find((c) => c.type === 'tool_use');
    return new Response(JSON.stringify(tu ? tu.input : { chapters: [] }), { headers: { ...cors, 'Content-Type': 'application/json' } });
  },
};
