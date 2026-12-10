# Claim Raven VA Rulebook Audit MCP

[![Claim Raven VA Rulebook Audit MCP on Glama](https://glama.ai/mcp/servers/claimraven/va-rulebook-audit-mcp/badges/score.svg)](https://glama.ai/mcp/servers/claimraven/va-rulebook-audit-mcp)

Four read-only tools for the [VA Rulebook Audit](https://claimraven.com/va-rulebook-audit), [VA Claims Backlog Tracker](https://claimraven.com/va-claims-backlog) and [VA Open Data Catalog](https://claimraven.com/va-open-data). The server runs locally over stdio with Node.js 22 or later and reads public JSON from `https://claimraven.com`. It requires no account or credentials.

## Install

Add this to a client that supports stdio MCP servers.

```json
{
  "mcpServers": {
    "va-rulebook-audit": {
      "command": "npx",
      "args": ["-y", "@claimraven/va-rulebook-audit-mcp@1.0.0"]
    }
  }
}
```

To run from source, run `npm ci` and `npm run build` from this package directory. Configure the client to run `node` with the absolute path to `dist/cli.js`.

For Docker, run `docker build -t va-rulebook-audit-mcp .`. Configure the client to run `docker run --rm -i va-rulebook-audit-mcp`.

## Tools

| Tool | Example arguments | Result |
| --- | --- | --- |
| `search_va_rulebook_audit` | `{"category":"statute_override","source":"cfr","query":"Gulf War"}` | Matching audit summaries, verification date, and links to the audit and official sources. |
| `get_va_rulebook_finding` | `{"canonicalId":"cfr:38:3.317"}` | Every audit entry for that citation ID. Pass `{"id":"cfr-3-317-sunset-and-degree"}` for a single finding by its entry ID. |
| `get_va_claims_backlog` | `{"state":"AZ","regionalOfficeQuery":"Phoenix"}` | National pending, backlog, processing time and accuracy figures, plus selected state and office rows and download links. |
| `list_va_open_datasets` | `{"query":"backlog"}` | Matching catalog entries and the HTML, CSV or JSON links available for each. |

Audit category values are `all`, `statute_override`, `court_or_rulemaking`, `manual_reference` and `drafting_error`. The filter aliases `court_invalidation` and `broken_reference` select the full court and rulemaking or manual reference category, respectively. Source values are `all`, `cfr`, `usc` and `m21`.

The server filters query text locally. Downloads are returned as links. Feed requests reject redirects, time out after 10 seconds, and accept up to 2 MiB per response. Each successful feed stays in an in-memory cache for five minutes.

Treat the audit summaries as Claim Raven analysis and check the linked primary sources for current law. Backlog figures are aggregate data, with definitions and dates from the source feed.

## License

MIT for the server code. Follow source attribution and license information for the datasets.
