import assert from "node:assert/strict";
import { test } from "node:test";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { createPublicFeedClient } from "../dist/client.js";
import { buildServer } from "../dist/server.js";

const page = "https://claimraven.com/va-rulebook-audit";
const summary = {
  verifiedAt: "2026-01-01",
  attribution: "Example source",
  totalEntries: 10,
  countsByCategory: { statute_override: 1, court_or_rulemaking: 2, manual_reference: 3, drafting_error: 4 },
};

async function fixture(t, feed) {
  const requests = [];
  const server = buildServer(createPublicFeedClient({ test: {
    fetch: async url => {
      requests.push(String(url));
      return Response.json(feed);
    },
  } }));
  const [client, transport] = InMemoryTransport.createLinkedPair();
  await server.connect(transport);
  await client.start();
  t.after(() => server.close());
  let id = 0;
  async function send(method, params) {
    const requestId = ++id;
    const reply = new Promise((resolve, reject) => {
      client.onerror = reject;
      client.onmessage = message => {
        if (message.id === requestId) resolve(message);
      };
    });
    await client.send({ jsonrpc: "2.0", id: requestId, method, params });
    const message = await reply;
    assert.equal(message.error, undefined);
    return message.result;
  }
  const init = await send("initialize", {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "audit-test", version: "1" },
  });
  assert.equal(init.serverInfo.version, "2.0.0");
  await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  return {
    requests,
    call: async (name, args) => {
      const result = await send("tools/call", { name, arguments: args });
      assert.ok(!result.isError);
      assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
      return result.structuredContent;
    },
  };
}

test("returns category totals and builds filtered links locally", { timeout: 5000 }, async t => {
  const { requests, call } = await fixture(t, summary);
  const all = await call("search_va_rulebook_audit", {});
  assert.equal(all.count, 10);
  assert.equal(all.readingUrl, page);
  const filtered = await call("search_va_rulebook_audit", { category: "broken_reference", source: "m21", query: "test & check" });
  assert.equal(filtered.categoryTotal, 3);
  assert.ok(!("count" in filtered));
  assert.equal(filtered.readingUrl, page + "?category=manual_reference&source=m21&q=test+%26+check");
  assert.deepEqual(requests, [page + ".json"]);
});

test("an old feed never forwards the findings ledger or asserts a match", { timeout: 5000 }, async t => {
  const { call } = await fixture(t, { ...summary, entries: [{ issueSummary: "fixture-only analysis" }] });
  const results = [
    await call("search_va_rulebook_audit", { category: "court_invalidation" }),
    await call("get_va_rulebook_finding", { id: "Example-Rule" }),
    await call("get_va_rulebook_finding", { canonicalId: "cfr:38:3.317" }),
  ];
  assert.equal(results[0].count, 2);
  assert.equal(results[1].readingUrl, page + "#example-rule");
  assert.equal(results[2].readingUrl, page + "?q=cfr%3A38%3A3.317");
  assert.ok(!("count" in results[1]));
  assert.doesNotMatch(JSON.stringify(results), /fixture-only|"(findings|entries)"/);
});
