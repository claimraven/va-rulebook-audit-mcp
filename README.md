# Claim Raven VA Rulebook Audit MCP

[![Claim Raven VA Rulebook Audit MCP on Glama](https://glama.ai/mcp/servers/claimraven/va-rulebook-audit-mcp/badges/score.svg)](https://glama.ai/mcp/servers/claimraven/va-rulebook-audit-mcp)

Four read-only tools for the [VA Rulebook Audit](https://claimraven.com/va-rulebook-audit), [VA Claims Backlog Tracker](https://claimraven.com/va-claims-backlog) and [Research Downloads](https://claimraven.com/va-open-data). The server runs locally over stdio with Node.js 22 or later and reads public JSON from `https://claimraven.com`. It requires no account or credentials.

## Upgrading from 1.x

If your MCP client uses `npx`, replace `@claimraven/va-rulebook-audit-mcp@1.0.0` with `@claimraven/va-rulebook-audit-mcp@latest` in its settings. Save the change and restart the server or your AI app. If you installed from the MCP Registry, select version 2.0.0 in your client and restart.

Try searching the Rulebook Audit for `cfr:38:3.317`. Open the returned `readingUrl` to check the rule. Version 1 expects a feed that is no longer available and reports “The public feed has an unexpected format.”

If you use an automation, replace any step that reads `findings` with one that uses `readingUrl`. Search also returns category totals. The backlog and catalog tools keep their existing formats.

## Install

Add this to a client that supports stdio MCP servers.

```json
{
  "mcpServers": {
    "va-rulebook-audit": {
      "command": "npx",
      "args": ["-y", "@claimraven/va-rulebook-audit-mcp@latest"]
    }
  }
}
```

The `@latest` tag asks npm for the latest release at startup, including future major versions. To review each upgrade first, use `@claimraven/va-rulebook-audit-mcp@2.0.0` instead.

To run from source, run `npm ci` and `npm run build` from this package directory. Configure the client to run `node` with the absolute path to `dist/cli.js`.

For Docker, rebuild from the updated source with `docker build -t va-rulebook-audit-mcp .`. Configure the client to run `docker run --rm -i va-rulebook-audit-mcp`.

## Tools

| Tool | Example arguments | Result |
| --- | --- | --- |
| `search_va_rulebook_audit` | `{"category":"statute_override","source":"cfr","query":"Gulf War"}` | Category totals, verification date and a filtered reading link. Totals precede source and text filters. |
| `get_va_rulebook_finding` | `{"canonicalId":"cfr:38:3.317"}` | A reading link for that rule. Pass `{"id":"cfr-3-317-sunset-and-degree"}` to link to a finding by its entry ID. Open the link to confirm the match. |
| `get_va_claims_backlog` | `{"state":"AZ","regionalOfficeQuery":"Phoenix"}` | National pending, backlog, processing time and accuracy figures, plus selected state and office rows and download links. |
| `list_va_open_datasets` | `{"query":"backlog"}` | Matching catalog entries and the HTML, CSV or JSON links available for each. |

Audit category values are `all`, `statute_override`, `court_or_rulemaking`, `manual_reference` and `drafting_error`. The filter aliases `court_invalidation` and `broken_reference` select the full court and rulemaking or manual reference category, respectively. Source values are `all`, `cfr`, `usc` and `m21`.

The server builds audit links locally. Open a link to check the finding and its primary source. Downloads are returned as links. Feed requests reject redirects, time out after 10 seconds, and accept up to 2 MiB per response. Each successful feed stays in an in-memory cache for five minutes.

Treat the audit summaries as Claim Raven analysis and check the linked primary sources for current law. Backlog figures are aggregate data, with definitions and dates from the source feed.

## License

MIT for the server code. Follow source attribution and license information for the datasets.
