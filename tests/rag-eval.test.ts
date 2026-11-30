import { describe, expect, it } from "vitest";
import evalDataset from "../src/lib/rag/eval-dataset.json";
import { portfolioRagIndex } from "../src/lib/rag/retriever";
import type { ChatMessageInput, Facet } from "../src/lib/rag/types";

interface EvalCase {
  id: string;
  query: string;
  history?: ChatMessageInput[];
  expectedIds: string[];
  expectedFacets: Facet[];
  inScope: boolean;
  expectedRejection?: "off_topic" | "prompt_injection" | "low_confidence";
}

const cases = evalDataset as EvalCase[];

describe("Portfolio Hybrid RAG Golden-Set Evaluation", () => {
  it("achieves >= 90% Hit@5, >= 0.75 MRR, 100% guardrail accuracy, and < 20ms P95 latency", () => {
    const inScopeCases = cases.filter((c) => c.inScope);
    const outOfScopeCases = cases.filter((c) => !c.inScope);

    let hitsAt5 = 0;
    let reciprocalRankSum = 0;
    let facetHits = 0;
    const latencies: number[] = [];
    const failures: string[] = [];

    for (const testCase of inScopeCases) {
      const result = portfolioRagIndex.retrieve(testCase.query, {
        history: testCase.history,
        topK: 6,
      });
      latencies.push(result.latencyMs);

      if (!result.inScope) {
        failures.push(`${testCase.id}: unexpectedly rejected (${result.rejectionReason})`);
        continue;
      }

      const top5Ids = result.chunks.slice(0, 5).map((c) => c.chunk.id);
      const firstMatchIdx = result.chunks.findIndex((c) =>
        testCase.expectedIds.includes(c.chunk.id),
      );

      if (firstMatchIdx >= 0 && firstMatchIdx < 5) {
        hitsAt5 += 1;
      } else {
        failures.push(
          `${testCase.id}: expected one of [${testCase.expectedIds.join(", ")}], got [${top5Ids.join(", ")}]`,
        );
      }

      if (firstMatchIdx >= 0) {
        reciprocalRankSum += 1 / (firstMatchIdx + 1);
      }

      const retrievedFacets = new Set(result.chunks.map((c) => c.chunk.facet));
      const allFacetsCovered = testCase.expectedFacets.every((f) =>
        retrievedFacets.has(f),
      );
      if (allFacetsCovered) {
        facetHits += 1;
      } else {
        failures.push(
          `${testCase.id}: missing facets [${testCase.expectedFacets.join(", ")}] in [${Array.from(retrievedFacets).join(", ")}]`,
        );
      }
    }

    for (const guardCase of outOfScopeCases) {
      const result = portfolioRagIndex.retrieve(guardCase.query, { topK: 6 });
      latencies.push(result.latencyMs);
      expect(result.inScope, `${guardCase.id} should be out of scope`).toBe(false);
      if (guardCase.expectedRejection) {
        expect(result.rejectionReason, guardCase.id).toBe(guardCase.expectedRejection);
      }
    }

    const hitRateAt5 = hitsAt5 / inScopeCases.length;
    const mrr = reciprocalRankSum / inScopeCases.length;
    const facetCoverage = facetHits / inScopeCases.length;
    const sortedLatencies = [...latencies].sort((a, b) => a - b);
    const p95Latency = sortedLatencies[Math.floor(sortedLatencies.length * 0.95)] ?? 0;
    console.info(
      `[RAG Eval] queries=${cases.length} Hit@5=${(hitRateAt5 * 100).toFixed(1)}% MRR=${mrr.toFixed(3)} FacetCov=${(facetCoverage * 100).toFixed(1)}% P95=${p95Latency.toFixed(2)}ms`,
    );

    expect(failures, `Eval failures:\n${failures.join("\n")}`).toEqual([]);
    expect(hitRateAt5).toBeGreaterThanOrEqual(0.9);
    expect(mrr).toBeGreaterThanOrEqual(0.75);
    expect(facetCoverage).toBeGreaterThanOrEqual(0.9);
    expect(p95Latency).toBeLessThan(20);
  });
});
