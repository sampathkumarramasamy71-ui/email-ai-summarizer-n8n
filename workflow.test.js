// Run: node --test workflow.test.js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { parseSummary } = require('./parseSummary.js');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, 'email-ai-summarizer.json'), 'utf8'));
const node = (name) => wf.nodes.find((n) => n.name === name);

const sampleEmail = {
  date: '2026-11-27T09:15:00.000Z',
  subject: 'Quote for 200 custom T-shirts',
  from: { text: 'Priya Nair <priya@example.com>' },
  text: 'Hi, we need 200 printed T-shirts for our company event on 5 Dec. Can you send a price by Friday?',
};

test('parses clean JSON', () => {
  const r = parseSummary('{"summary":"Wants 200 shirts","category":"Sales Lead","priority":"HIGH","action_needed":"Send quote","reply_draft":"Thanks!"}');
  assert.strictEqual(r.parse_ok, true);
  assert.strictEqual(r.category, 'sales lead');
  assert.strictEqual(r.priority, 'high');
});

test('parses JSON wrapped in code fences and extra text', () => {
  const r = parseSummary('Here you go:\n```json\n{"summary":"Invoice due","category":"invoice/payment","priority":"medium"}\n```');
  assert.strictEqual(r.parse_ok, true);
  assert.strictEqual(r.category, 'invoice/payment');
  assert.strictEqual(r.action_needed, 'None');
});

test('unknown category and priority fall back to safe defaults', () => {
  const r = parseSummary('{"summary":"x","category":"weird","priority":"urgent!!"}');
  assert.strictEqual(r.category, 'other');
  assert.strictEqual(r.priority, 'medium');
});

test('non-JSON reply still produces a usable row', () => {
  const r = parseSummary('Sorry, I could not read this email.');
  assert.strictEqual(r.parse_ok, false);
  assert.strictEqual(r.action_needed, 'Review manually');
  assert.match(r.summary, /could not read/);
});

test('empty reply does not crash', () => {
  assert.strictEqual(parseSummary(undefined).summary, 'No summary returned');
});

test('workflow is wired correctly', () => {
  const names = wf.nodes.map((n) => n.name);
  assert.strictEqual(new Set(names).size, names.length, 'node names must be unique');
  for (const [from, c] of Object.entries(wf.connections)) {
    assert.ok(names.includes(from), from);
    for (const branch of c.main) for (const link of branch) assert.ok(names.includes(link.node), link.node);
  }
  assert.deepStrictEqual(
    ['Gmail Trigger', 'Claude: Analyse Email', 'Parse & Clean', 'Save to Google Sheets'].map((n) => !!node(n)),
    [true, true, true, true],
  );
});

test('no API key is stored in the workflow file', () => {
  assert.doesNotMatch(JSON.stringify(wf), /sk-ant-/);
  assert.strictEqual(node('Claude: Analyse Email').parameters.genericAuthType, 'httpHeaderAuth');
});

test('HTTP body expression builds a valid Claude request', () => {
  const expr = node('Claude: Analyse Email').parameters.jsonBody;
  const inner = expr.replace(/^=\{\{/, '').replace(/\}\}$/, '');
  const body = JSON.parse(new Function('$json', `return ${inner};`)(sampleEmail));
  assert.strictEqual(body.messages[0].role, 'user');
  assert.match(body.messages[0].content, /Subject: Quote for 200 custom T-shirts/);
  assert.match(body.messages[0].content, /From: Priya Nair/);
  assert.match(body.system, /ONLY a JSON object/);
  assert.ok(body.max_tokens > 0 && body.model);
});

test('Code node turns a Claude response into a sheet row', () => {
  const code = node('Parse & Clean').parameters.jsCode;
  const claudeResponse = {
    content: [{ type: 'text', text: '{"summary":"Priya wants a quote for 200 printed T-shirts for 5 Dec.","category":"sales lead","priority":"high","action_needed":"Send price by Friday","reply_draft":"Hi Priya, thanks for reaching out. I will send the quote by Friday."}' }],
  };
  const $ = (name) => {
    assert.strictEqual(name, 'Gmail Trigger');
    return { item: { json: sampleEmail } };
  };
  const out = new Function('$', '$json', code)($, claudeResponse);
  assert.deepStrictEqual(Object.keys(out.json), ['received_at', 'from', 'subject', 'summary', 'category', 'priority', 'action_needed', 'reply_draft', 'parse_ok']);
  assert.strictEqual(out.json.from, 'Priya Nair <priya@example.com>');
  assert.strictEqual(out.json.priority, 'high');
});

test('Code node uses the same parser as parseSummary.js', () => {
  const src = fs.readFileSync(path.join(__dirname, 'parseSummary.js'), 'utf8');
  const parser = src.split('// PARSER_START\n')[1].split('// PARSER_END')[0];
  assert.ok(node('Parse & Clean').parameters.jsCode.startsWith(parser));
});
