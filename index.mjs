#!/usr/bin/env node
// SoftCodeX UK tenders MCP server.
// Lets an AI assistant search open UK public-sector software and IT tenders.
// Data: Contracts Finder and Find a Tender, cached by SoftCodeX and refreshed several times a day.
// Contains public sector information licensed under the Open Government Licence v3.0.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const DATA_URL = process.env.TENDERS_DATA_URL || 'https://softcodex.co.uk/tenders/uk-tenders.json';
const CACHE_MS = 30 * 60 * 1000;
const LICENCE = 'Contains public sector information licensed under the Open Government Licence v3.0. Data prepared by SoftCodeX (https://softcodex.co.uk/tenders/). Always check the official notice before bidding.';

let cache = { at: 0, data: null };

async function load() {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
  const res = await fetch(DATA_URL, { headers: { 'User-Agent': 'uk-tenders-mcp' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Could not load tenders data (HTTP ${res.status}).`);
  const data = await res.json();
  if (!Array.isArray(data.tenders)) throw new Error('Tenders data was not in the expected format.');
  cache = { at: Date.now(), data };
  return data;
}

const daysLeft = (iso, now) => (iso ? Math.ceil((new Date(iso) - now) / 86400000) : null);

function view(t, now) {
  return {
    id: t.key,
    title: t.title,
    buyer: t.buyer,
    region: t.region || null,
    category: t.category,
    value_gbp: t.value ?? null,
    published: t.published ? t.published.slice(0, 10) : null,
    closes: t.deadline ? t.deadline.slice(0, 10) : null,
    days_left: daysLeft(t.deadline, now),
    suitable_for_sme: Boolean(t.sme),
    source: t.source,
    summary: t.snippet,
    notice_url: t.url,
  };
}

const text = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });
const fail = (msg) => ({ isError: true, content: [{ type: 'text', text: msg }] });

const server = new McpServer({ name: 'uk-tenders', version: '1.0.0' });

server.registerTool(
  'search_tenders',
  {
    title: 'Search open UK software and IT tenders',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description:
      'Search currently open UK public-sector tenders for software, IT services and digital work (Contracts Finder and Find a Tender). All filters are optional. Results are sorted by closing date, soonest first.',
    inputSchema: {
      query: z.string().optional().describe('Words to look for in the title, buyer or summary. All words must match.'),
      region: z.string().optional().describe('Part of a region name, for example "London", "Scotland", "North West".'),
      category: z.string().optional().describe('Part of the category name, for example "IT services", "Software".'),
      min_value_gbp: z.number().optional().describe('Only tenders with a stated value at or above this.'),
      max_value_gbp: z.number().optional().describe('Only tenders with a stated value at or below this.'),
      closes_within_days: z.number().int().positive().optional().describe('Only tenders closing within this many days.'),
      sme_friendly: z.boolean().optional().describe('Only tenders flagged as suitable for small and medium businesses.'),
      limit: z.number().int().min(1).max(50).default(10).describe('How many results to return (1 to 50).'),
    },
  },
  async (a) => {
    try {
      const data = await load();
      const now = new Date();
      const words = (a.query || '').toLowerCase().split(/\s+/).filter(Boolean);
      const has = (v, part) => (v || '').toLowerCase().includes(part.toLowerCase());
      let list = data.tenders.filter((t) => !t.deadline || new Date(t.deadline) > now);
      if (words.length) list = list.filter((t) => { const h = `${t.title} ${t.buyer} ${t.snippet}`.toLowerCase(); return words.every((w) => h.includes(w)); });
      if (a.region) list = list.filter((t) => has(t.region, a.region));
      if (a.category) list = list.filter((t) => has(t.category, a.category));
      if (a.min_value_gbp != null) list = list.filter((t) => t.value != null && t.value >= a.min_value_gbp);
      if (a.max_value_gbp != null) list = list.filter((t) => t.value != null && t.value <= a.max_value_gbp);
      if (a.closes_within_days) list = list.filter((t) => t.deadline && daysLeft(t.deadline, now) <= a.closes_within_days);
      if (a.sme_friendly) list = list.filter((t) => t.sme);
      list.sort((x, y) => (x.deadline || '9').localeCompare(y.deadline || '9'));
      return text({ matches: list.length, showing: Math.min(list.length, a.limit), tenders: list.slice(0, a.limit).map((t) => view(t, now)), data_built_at: data.builtAt, licence: LICENCE });
    } catch (e) {
      return fail(`Search failed: ${e.message}`);
    }
  },
);

server.registerTool(
  'get_tender',
  {
    title: 'Get one tender by id',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: 'Return the full record for one tender, using the id from search_tenders.',
    inputSchema: { id: z.string().describe('The tender id returned by search_tenders.') },
  },
  async ({ id }) => {
    try {
      const data = await load();
      const t = data.tenders.find((x) => x.key === id);
      if (!t) return fail('No tender with that id. It may have closed. Run search_tenders again.');
      return text({ tender: view(t, new Date()), licence: LICENCE });
    } catch (e) {
      return fail(`Lookup failed: ${e.message}`);
    }
  },
);

server.registerTool(
  'tender_overview',
  {
    title: 'Overview of open tenders',
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    description: 'Counts of open tenders by region, category and closing date, plus the total stated value. Useful before searching.',
    inputSchema: {},
  },
  async () => {
    try {
      const data = await load();
      const now = new Date();
      const open = data.tenders.filter((t) => !t.deadline || new Date(t.deadline) > now);
      const count = (fn) => Object.entries(open.reduce((m, t) => { const k = fn(t) || 'Not stated'; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((p, q) => q[1] - p[1]).map(([name, n]) => ({ name, count: n }));
      return text({
        open_tenders: open.length,
        by_region: count((t) => t.region),
        by_category: count((t) => t.category),
        closing_in_7_days: open.filter((t) => t.deadline && daysLeft(t.deadline, now) <= 7).length,
        closing_in_30_days: open.filter((t) => t.deadline && daysLeft(t.deadline, now) <= 30).length,
        data_built_at: data.builtAt,
        licence: LICENCE,
      });
    } catch (e) {
      return fail(`Overview failed: ${e.message}`);
    }
  },
);

await server.connect(new StdioServerTransport());
