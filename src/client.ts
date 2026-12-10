import { z } from "zod/v4";

export const CLAIM_RAVEN_ORIGIN = "https://claimraven.com";
const TIMEOUT_MS = 10_000;
const MAX_BYTES = 2 * 1024 * 1024;
const CACHE_TTL_MS = 5 * 60 * 1000;

export class PublicFeedError extends Error {}

export const auditCategories = ["statute_override", "court_or_rulemaking", "manual_reference", "drafting_error"] as const;
export const auditSources = ["cfr", "usc", "m21"] as const;

const finding = z.object({
  id: z.string(),
  canonicalId: z.string(),
  category: z.enum(auditCategories),
  sourceFamily: z.enum(auditSources),
  anchor: z.string().nullable(),
  citation: z.string(),
  title: z.string(),
  printedExcerpt: z.string(),
  issueSummary: z.string(),
  whatControls: z.string(),
  claimRavenPath: z.string().nullable(),
  controllingClaimRavenPath: z.string().nullable(),
  officialUrl: z.string().url(),
  verifiedAt: z.string(),
  discoverySource: z.string(),
  claimRavenUrl: z.string().url().nullable(),
  controllingClaimRavenUrl: z.string().url().nullable(),
  auditAnchorUrl: z.string().url(),
});

const workload = z.object({
  backlogPercent: z.number(),
  avgDaysPending: z.number().nullable(),
});
const completion = z.object({
  completedMTD: z.number().nullable(),
  completedFYTD: z.number().nullable(),
  avgDaysToCompleteMTD: z.number().nullable(),
  avgDaysToCompleteFYTD: z.number().nullable(),
});

const feedSchemas = {
  "/va-rulebook-audit.json": z.object({
    verifiedAt: z.string(),
    attribution: z.string(),
    entries: z.array(finding),
  }),
  "/va-claims-backlog.json": z.object({
    dataAsOf: z.string(),
    source: z.string(),
    sourceUrl: z.string().url(),
    citation: z.string(),
    definitions: z.object({
      backlog: z.string(),
      backlogPercent: z.string(),
      csvBacklogPercent: z.string(),
    }),
    national: workload.merge(completion).extend({ totalPending: z.number(), totalBacklog: z.number() }),
    accuracy: z.object({
      source: z.string().nullable(),
      generatedAt: z.string().nullable(),
      claimLevel12Month: z.number(),
      issueLevel12Month: z.number(),
      claimLevel3Month: z.number(),
      issueLevel3Month: z.number(),
    }).nullable(),
    byRegionalOffice: z.array(workload.extend({
      stationId: z.string(),
      name: z.string(),
      state: z.string(),
      pending: z.number(),
      backlog: z.number(),
    })),
    byRegionalOfficeNote: z.string(),
    byState: z.array(workload.merge(completion).extend({
      stateCode: z.string(),
      stateName: z.string(),
      pending: z.number(),
      backlog: z.number(),
    })),
    downloads: z.object({
      weeklyCsv: z.string().url(),
      regionalOfficesCsv: z.string().url(),
      statesCsv: z.string().url(),
    }),
  }),
  "/va-open-data.json": z.object({
    attribution: z.string(),
    dataset: z.array(z.object({
      identifier: z.string().url(),
      title: z.string(),
      description: z.string(),
      keyword: z.array(z.string()),
      landingPage: z.string().url(),
      source: z.string(),
      updates: z.string(),
      modified: z.string().optional(),
      accrualPeriodicity: z.string().optional(),
      license: z.string().url().optional(),
      temporal: z.string().optional(),
      distribution: z.array(z.object({
        title: z.string(),
        format: z.literal("HTML"),
        mediaType: z.string(),
        accessURL: z.string().url(),
      }).or(z.object({
        title: z.string(),
        format: z.enum(["CSV", "JSON"]),
        mediaType: z.string(),
        downloadURL: z.string().url(),
      }))),
    })),
  }),
};

type FeedPath = keyof typeof feedSchemas;
type Feed<Path extends FeedPath> = z.infer<(typeof feedSchemas)[Path]>;
type CacheEntry = { expiresAt: number; response: Promise<unknown> };

function parseFeed<Path extends FeedPath>(path: Path, data: unknown): Feed<Path> {
  const result = feedSchemas[path].safeParse(data);
  if (!result.success) throw new PublicFeedError("The public feed has an unexpected format.");
  return result.data as Feed<Path>;
}

async function readJson(response: Response): Promise<unknown> {
  const oversized = "The public feed exceeds the 2 MiB limit.";
  if (Number(response.headers.get("content-length")) > MAX_BYTES) {
    await response.body?.cancel();
    throw new PublicFeedError(oversized);
  }
  if (!response.body) throw new PublicFeedError("The public feed response is empty.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > MAX_BYTES) throw new PublicFeedError(oversized);
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } catch (error) {
    await reader.cancel().catch(() => {});
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new PublicFeedError("The public feed returned invalid JSON.");
    }
    throw error;
  } finally {
    reader.releaseLock();
  }
}

interface ClientOptions {
  test?: {
    fetch: typeof globalThis.fetch;
    baseUrl?: string;
  };
}

export function createPublicFeedClient({ test }: ClientOptions = {}) {
  const origin = new URL(test?.baseUrl ?? CLAIM_RAVEN_ORIGIN);
  if (origin.protocol !== "https:" || origin.href !== `${origin.origin}/`) {
    throw new PublicFeedError("The feed base URL must be an HTTPS origin.");
  }

  const fetchFeed = test ? test.fetch : globalThis.fetch;
  const cache = new Map<FeedPath, CacheEntry>();

  async function load<Path extends FeedPath>(path: Path): Promise<Feed<Path>> {
    const url = new URL(path, origin);
    if (url.origin !== origin.origin || !Object.hasOwn(feedSchemas, path)) {
      throw new PublicFeedError("Only the three configured public feed URLs are allowed.");
    }

    const signal = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const response = await fetchFeed(url, {
        signal,
        redirect: "error",
        headers: { accept: "application/json" },
      });
      if (response.redirected || (response.url && response.url !== url.href)) {
        await response.body?.cancel();
        throw new PublicFeedError("The public feed redirected.");
      }
      if (response.status !== 200) {
        await response.body?.cancel();
        throw new PublicFeedError(`The public feed returned HTTP ${response.status}.`);
      }
      return parseFeed(path, await readJson(response));
    } catch (error) {
      if (signal.aborted || (error instanceof Error && error.name === "TimeoutError")) {
        throw new PublicFeedError("The public feed request timed out.");
      }
      if (error instanceof PublicFeedError) throw error;
      throw new PublicFeedError("Could not reach the public feed.");
    }
  }

  return {
    get<Path extends FeedPath>(path: Path): Promise<Feed<Path>> {
      const cached = cache.get(path);
      if (cached && cached.expiresAt > Date.now()) return cached.response as Promise<Feed<Path>>;

      const response = load(path).then(data => {
        entry.expiresAt = Date.now() + CACHE_TTL_MS;
        return data;
      }).catch((error: unknown) => {
        cache.delete(path);
        throw error;
      });
      const entry = { expiresAt: Infinity, response };
      cache.set(path, entry);
      return response;
    },
  };
}

export type PublicFeedClient = ReturnType<typeof createPublicFeedClient>;
