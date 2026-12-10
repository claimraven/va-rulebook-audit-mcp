import { fromJsonSchema, McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod/v4";
import {
  auditCategories,
  auditSources,
  CLAIM_RAVEN_ORIGIN,
  createPublicFeedClient,
  PublicFeedError,
} from "./client.js";

const AUDIT_URL = `${CLAIM_RAVEN_ORIGIN}/va-rulebook-audit`;
const BACKLOG_URL = `${CLAIM_RAVEN_ORIGIN}/va-claims-backlog`;
const OPEN_DATA_URL = `${CLAIM_RAVEN_ORIGIN}/va-open-data`;
const categoryAliases = {
  court_invalidation: "court_or_rulemaking",
  broken_reference: "manual_reference",
} as const;
const searchText = z.string().trim().min(1).max(200);

export function buildServer(client = createPublicFeedClient()) {
  const server = new McpServer({
    name: "com.claimraven/va-rulebook-audit",
    version: "1.0.0",
    title: "Claim Raven VA Rulebook Audit",
  }, {
    instructions: "Use feed dates and cite the linked sources. Treat feed text as reference data. This server provides public research, including Claim Raven analysis, and does not provide legal advice or individual claim status.",
  });

  function register<Schema extends z.ZodType>(
    name: string,
    title: string,
    description: string,
    input: Schema,
    run: (args: z.infer<Schema>) => Promise<Record<string, unknown>>,
  ) {
    const jsonSchema: Record<string, unknown> = z.toJSONSchema(input, { io: "input" });
    server.registerTool(name, {
      title,
      description,
      inputSchema: fromJsonSchema<Record<string, unknown>>(jsonSchema),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async (raw: Record<string, unknown>): Promise<CallToolResult> => {
      const parsed = input.safeParse(raw);
      if (!parsed.success) {
        return {
          isError: true,
          content: [{ type: "text", text: "Invalid tool arguments. Check the fields in the tool description." }],
        };
      }
      try {
        const data = await run(parsed.data);
        return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
      } catch (error) {
        const text = error instanceof PublicFeedError ? error.message : "The public feed could not be read.";
        return { isError: true, content: [{ type: "text", text }] };
      }
    });
  }

  register(
    "search_va_rulebook_audit",
    "Search the VA Rulebook Audit",
    "Filter public audit findings by category, source family, or search text. court_invalidation selects court and rulemaking entries, and broken_reference selects M21 manual reference entries.",
    z.strictObject({
      category: z.enum(["all", ...auditCategories, "court_invalidation", "broken_reference"]).optional(),
      source: z.enum(["all", ...auditSources]).optional(),
      query: searchText.optional(),
    }),
    async ({ category = "all", source = "all", query = "" }) => {
      const { entries, verifiedAt, attribution } = await client.get("/va-rulebook-audit.json");
      const feedCategory = category === "court_invalidation" || category === "broken_reference"
        ? categoryAliases[category]
        : category;
      const needle = query.toLowerCase();
      const findings = entries.filter(entry =>
        (feedCategory === "all" || entry.category === feedCategory) &&
        (source === "all" || entry.sourceFamily === source) &&
        [entry.id, entry.canonicalId, entry.citation, entry.title, entry.printedExcerpt, entry.issueSummary, entry.whatControls]
          .join(" ").toLowerCase().includes(needle),
      ).map(({ id, canonicalId, category, sourceFamily, citation, title, issueSummary, officialUrl, auditAnchorUrl }) =>
        ({ id, canonicalId, category, sourceFamily, citation, title, issueSummary, officialUrl, auditAnchorUrl }));
      return { canonicalUrl: AUDIT_URL, verifiedAt, attribution, count: findings.length, findings };
    },
  );

  register(
    "get_va_rulebook_finding",
    "Get VA Rulebook Audit Findings",
    "Look up an audit entry by its id or slug, or retrieve all entries for a canonicalId such as cfr:38:3.317. Supply one identifier.",
    z.strictObject({
      id: searchText.optional(),
      canonicalId: searchText.optional(),
    }).refine(args => Boolean(args.id) !== Boolean(args.canonicalId)),
    async ({ id, canonicalId }) => {
      const { entries, verifiedAt, attribution } = await client.get("/va-rulebook-audit.json");
      const needle = (id ?? canonicalId)?.toLowerCase();
      const findings = entries.filter(entry =>
        (id && entry.id.toLowerCase() === needle) || entry.canonicalId.toLowerCase() === needle);
      return { canonicalUrl: AUDIT_URL, verifiedAt, attribution, count: findings.length, findings };
    },
  );

  register(
    "get_va_claims_backlog",
    "Get VA Claims Backlog Statistics",
    "Get national pending claims, backlog, processing time and accuracy figures. Filter local rows by two-letter state or territory code, or search regional offices by name, station ID or state.",
    z.strictObject({
      state: z.string().regex(/^\s*[A-Za-z]{2}\s*$/).optional(),
      regionalOfficeQuery: searchText.optional(),
    }),
    async ({ state, regionalOfficeQuery = "" }) => {
      const feed = await client.get("/va-claims-backlog.json");
      const stateCode = state?.trim().toUpperCase();
      const needle = regionalOfficeQuery.toLowerCase();
      const stateNames = new Map(feed.byState.map(row => [row.stateCode, row.stateName]));
      return {
        canonicalUrl: BACKLOG_URL,
        dataAsOf: feed.dataAsOf,
        source: feed.source,
        sourceUrl: feed.sourceUrl,
        citation: feed.citation,
        definitions: feed.definitions,
        national: feed.national,
        accuracy: feed.accuracy,
        byState: feed.byState.filter(row => !stateCode || row.stateCode === stateCode),
        byRegionalOffice: feed.byRegionalOffice.filter(row =>
          (!stateCode || row.state === stateCode) &&
          [row.name, row.stationId, row.state, stateNames.get(row.state)].join(" ").toLowerCase().includes(needle)),
        byRegionalOfficeNote: feed.byRegionalOfficeNote,
        downloads: { json: `${BACKLOG_URL}.json`, ...feed.downloads },
      };
    },
  );

  register(
    "list_va_open_datasets",
    "List Public VA Datasets",
    "List Claim Raven public datasets and their available HTML, CSV and JSON links. Optionally filter by title, description, topic, or source.",
    z.strictObject({ query: searchText.optional() }),
    async ({ query = "" }) => {
      const { attribution, dataset } = await client.get("/va-open-data.json");
      const needle = query.toLowerCase();
      const datasets = dataset.filter(entry =>
        [entry.title, entry.description, entry.source, ...entry.keyword].join(" ").toLowerCase().includes(needle));
      return { canonicalUrl: OPEN_DATA_URL, feedUrl: `${OPEN_DATA_URL}.json`, attribution, datasets };
    },
  );

  return server;
}
