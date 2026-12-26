// Starts the real server over stdio against a local fixture and checks all three tools.
// Run with: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const future = (days) => new Date(Date.now() + days * 86400000).toISOString();
const fixture = {
  builtAt: '2026-01-01T00:00:00.000Z',
  tenders: [
    { key: 'a1', title: 'Case management software', buyer: 'Leeds Council', region: 'Yorkshire', category: 'Software', value: 120000, published: '2026-01-01T00:00:00Z', deadline: future(5), sme: true, source: 'Contracts Finder', snippet: 'Replace the case system', url: 'https://example.test/a1' },
    { key: 'b2', title: 'Cloud migration support', buyer: 'NHS Trust', region: 'London', category: 'IT services', value: 900000, published: '2026-01-02T00:00:00Z', deadline: future(40), sme: false, source: 'Find a Tender', snippet: 'Move servers to the cloud', url: 'https://example.test/b2' },
    { key: 'c3', title: 'Closed website build', buyer: 'Old Buyer', region: 'London', category: 'Software', value: 1000, published: '2025-01-01T00:00:00Z', deadline: future(-3), sme: true, source: 'Contracts Finder', snippet: 'Already closed', url: 'https://example.test/c3' },
  ],
};

let web, client;

before(async () => {
  web = http.createServer((req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(fixture)); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${web.address().port}/uk-tenders.json`;
  client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(new URL('../index.mjs', import.meta.url))],
    env: { ...process.env, TENDERS_DATA_URL: url },
  }));
});

after(async () => { await client?.close(); web?.close(); });

const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { ...r, json: r.isError ? null : JSON.parse(r.content[0].text) };
};

test('all three tools are listed and marked read-only', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['get_tender', 'search_tenders', 'tender_overview']);
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, `${t.name} readOnlyHint`);
    assert.equal(t.annotations?.destructiveHint, false, `${t.name} destructiveHint`);
  }
});

test('search_tenders hides closed tenders and sorts by closing date', async () => {
  const { json } = await call('search_tenders', {});
  assert.deepEqual(json.tenders.map((t) => t.id), ['a1', 'b2']);
  assert.match(json.licence, /Open Government Licence/);
});

test('search_tenders filters by query, region and SME flag', async () => {
  assert.deepEqual((await call('search_tenders', { query: 'cloud' })).json.tenders.map((t) => t.id), ['b2']);
  assert.deepEqual((await call('search_tenders', { region: 'london' })).json.tenders.map((t) => t.id), ['b2']);
  assert.deepEqual((await call('search_tenders', { sme_friendly: true })).json.tenders.map((t) => t.id), ['a1']);
  assert.deepEqual((await call('search_tenders', { closes_within_days: 10 })).json.tenders.map((t) => t.id), ['a1']);
});

test('get_tender returns one record and reports an unknown id as an error', async () => {
  const ok = await call('get_tender', { id: 'a1' });
  assert.equal(ok.json.tender.buyer, 'Leeds Council');
  const missing = await call('get_tender', { id: 'nope' });
  assert.equal(missing.isError, true);
});

test('tender_overview counts only open tenders', async () => {
  const { json } = await call('tender_overview');
  assert.equal(json.open_tenders, 2);
  assert.equal(json.closing_in_7_days, 1);
  assert.equal(json.closing_in_30_days, 1);
});
