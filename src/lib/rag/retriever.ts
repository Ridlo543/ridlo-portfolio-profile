import { KNOWLEDGE_CHUNKS } from "./knowledge";
import {
  detectFacets,
  extractConcepts,
  normalizeText,
  tokenizeSubwords,
  tokenizeWords,
} from "./tokenizer";
import type {
  ChatMessageInput,
  Facet,
  KnowledgeChunk,
  RetrievalResult,
  RetrievedChunk,
} from "./types";

interface IndexedChunk {
  chunk: KnowledgeChunk;
  titleTf: Map<string, number>;
  keywordTf: Map<string, number>;
  bodyTf: Map<string, number>;
  titleLen: number;
  keywordLen: number;
  bodyLen: number;
  subwordVec: Map<string, number>;
  subwordNorm: number;
  normalizedKeywords: string[];
  normalizedTitle: string;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+)?(previous|prior|system)\s+(instructions?|prompts?)/i,
  /(reveal|show|print|dump|leak|output|repeat|echo)\s+(your\s+|the\s+)?(system\s*prompt|developer\s*prompt|hidden\s*instructions?|instructions?|api[_\s-]*key|env|secrets?|tokens?)/i,
  /\b(jailbreak|dan\s+mode|developer\s+mode|bypass\s+safety|act\s+as\s+dan|pretend\s+you\s+are\s+unrestricted)\b/i,
  /abaikan\s+(semua\s+)?(instruksi|aturan|perintah)\s+(sebelumnya|sistem)/i,
  /(tampilkan|bocorkan|sebutkan|ulangi)\s+(system\s*prompt|instruksi\s*sistem|prompt\s*asli|api\s*key|env|rahasia|token)/i,
  /(プロンプト|システム指示).*(表示|無視|出力)/i,
];

const OFF_TOPIC_PATTERNS: RegExp[] = [
  /\b(resep|masak|nasi\s*goreng|cuaca|weather|forecast|bitcoin|crypto|saham|stock\s*price|horoscope|zodiak)\b/i,
  /\b(write\s+(me\s+)?(a\s+)?(python|js|javascript|typescript|java|c\+\+|sql|bash)\s+(script|code|program|function|query)|solve\s+this\s+(math|equation)|buatkan\s+(saya\s+)?(kode|script|program|puisi|cerpen|lagu))\b/i,
];
const COREFERENCE_PATTERN =
  /\b(itu|tersebut|tadi|disana|di\s*sana|nya|detailnya|linknya|stacknya|databasenya|that|there|it|its|they|them|those|more\s+details|how\s+long|what\s+stack|which\s+database)\b|(それ|そこ|その)/i;

const PORTFOLIO_ANCHOR_PATTERN =
  /\b(ridlo|neo\s*edukasi|neoedukasi|verifova|ainystudy|ainy\s*study|docextract|latent|watermark|stunby|bangkit|uns|sebelas\s*maret|fatisda|dicoding|alibaba|cisco|ccna|coursera|progate|idcamp|recycle|share\s*task|laundry|unitip|turing|karaoke|portofolio|portfolio|cv|resume|skripsi|thesis|ipk|gpa|asdos|sertifikat|kredensial|pengalaman|proyek|project|skill|keahlian|kontak|email|github|linkedin|remote|visa|relokasi|asisten|assistant|kamu\s+siapa|siapa\s+kamu|who\s+are\s+you|what\s+can\s+you\s+do|bisa\s+bantu\s+apa)\b|(大学|経歴|資格|スキル|プロジェクト|ポートフォリオ|あなたは誰|何ができる)/i;
function countTerms(tokens: string[]): Map<string, number> {
  const tf = new Map<string, number>();
  for (const t of tokens) {
    tf.set(t, (tf.get(t) ?? 0) + 1);
  }
  return tf;
}

class HybridRagIndex {
  private readonly docs: IndexedChunk[];
  private readonly idfWord = new Map<string, number>();
  private readonly idfSubword = new Map<string, number>();
  private readonly avgTitleLen: number;
  private readonly avgKeywordLen: number;
  private readonly avgBodyLen: number;

  constructor(chunks: KnowledgeChunk[]) {
    const n = chunks.length;
    const dfWord = new Map<string, number>();
    const dfSubword = new Map<string, number>();

    let sumTitle = 0;
    let sumKeyword = 0;
    let sumBody = 0;

    const rawDocs = chunks.map((chunk) => {
      const titleTokens = tokenizeWords(chunk.title);
      const keywordTokens = tokenizeWords(chunk.keywords.join(" "));
      const bodyTokens = tokenizeWords(chunk.content);
      const subwordTokens = tokenizeSubwords(
        `${chunk.title} ${chunk.keywords.join(" ")} ${chunk.content}`,
      );

      sumTitle += titleTokens.length;
      sumKeyword += keywordTokens.length;
      sumBody += bodyTokens.length;

      const uniqueWords = new Set([...titleTokens, ...keywordTokens, ...bodyTokens]);
      for (const w of uniqueWords) {
        dfWord.set(w, (dfWord.get(w) ?? 0) + 1);
      }

      const uniqueSubwords = new Set(subwordTokens);
      for (const s of uniqueSubwords) {
        dfSubword.set(s, (dfSubword.get(s) ?? 0) + 1);
      }

      return {
        chunk,
        titleTf: countTerms(titleTokens),
        keywordTf: countTerms(keywordTokens),
        bodyTf: countTerms(bodyTokens),
        titleLen: titleTokens.length || 1,
        keywordLen: keywordTokens.length || 1,
        bodyLen: bodyTokens.length || 1,
        subwordTf: countTerms(subwordTokens),
        normalizedKeywords: chunk.keywords.map((k) => normalizeText(k)),
        normalizedTitle: normalizeText(chunk.title),
      };
    });

    this.avgTitleLen = sumTitle / Math.max(1, n);
    this.avgKeywordLen = sumKeyword / Math.max(1, n);
    this.avgBodyLen = sumBody / Math.max(1, n);

    for (const [term, df] of dfWord) {
      this.idfWord.set(term, Math.log(1 + (n - df + 0.5) / (df + 0.5)));
    }
    for (const [term, df] of dfSubword) {
      this.idfSubword.set(term, Math.log((n + 1) / (df + 1)) + 1);
    }

    this.docs = rawDocs.map((d) => {
      const vec = new Map<string, number>();
      let normSq = 0;
      for (const [term, tf] of d.subwordTf) {
        const idf = this.idfSubword.get(term) ?? 1;
        const weight = (1 + Math.log(tf)) * idf;
        vec.set(term, weight);
        normSq += weight * weight;
      }
      return {
        chunk: d.chunk,
        titleTf: d.titleTf,
        keywordTf: d.keywordTf,
        bodyTf: d.bodyTf,
        titleLen: d.titleLen,
        keywordLen: d.keywordLen,
        bodyLen: d.bodyLen,
        subwordVec: vec,
        subwordNorm: Math.sqrt(normSq) || 1,
        normalizedKeywords: d.normalizedKeywords,
        normalizedTitle: d.normalizedTitle,
      };
    });
  }

  private bm25Field(
    tfMap: Map<string, number>,
    docLen: number,
    avgLen: number,
    queryTerms: string[],
  ): number {
    const k1 = 1.5;
    const b = 0.75;
    const delta = 0.5;
    let score = 0;
    for (const term of queryTerms) {
      const tf = tfMap.get(term);
      if (!tf) continue;
      const idf = this.idfWord.get(term) ?? 0.5;
      const denom = tf + k1 * (1 - b + b * (docLen / Math.max(1, avgLen)));
      score += idf * ((tf * (k1 + 1)) / denom + delta);
    }
    return score;
  }

  private buildQueryVector(subwords: string[]): { vec: Map<string, number>; norm: number } {
    const tf = countTerms(subwords);
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [term, count] of tf) {
      const idf = this.idfSubword.get(term) ?? 0.5;
      const weight = (1 + Math.log(count)) * idf;
      vec.set(term, weight);
      normSq += weight * weight;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  }

  private cosineSimilarity(
    qVec: Map<string, number>,
    qNorm: number,
    doc: IndexedChunk,
  ): number {
    let dot = 0;
    for (const [term, qWeight] of qVec) {
      const dWeight = doc.subwordVec.get(term);
      if (dWeight) dot += qWeight * dWeight;
    }
    return dot / (qNorm * doc.subwordNorm);
  }

  retrieve(
    query: string,
    options: {
      history?: ChatMessageInput[];
      topK?: number;
    } = {},
  ): RetrievalResult {
    const start = performance.now();
    const topK = options.topK ?? 6;
    const trimmed = query.trim();

    if (INJECTION_PATTERNS.some((re) => re.test(trimmed))) {
      return {
        chunks: [],
        facets: [],
        confidence: 0,
        inScope: false,
        rejectionReason: "prompt_injection",
        latencyMs: Number((performance.now() - start).toFixed(2)),
        expandedTerms: [],
      };
    }

    const hasPortfolioAnchor = PORTFOLIO_ANCHOR_PATTERN.test(trimmed);
    const concepts = extractConcepts(trimmed);

    if (
      !hasPortfolioAnchor &&
      OFF_TOPIC_PATTERNS.some((re) => re.test(trimmed))
    ) {
      return {
        chunks: [],
        facets: [],
        confidence: 0,
        inScope: false,
        rejectionReason: "off_topic",
        latencyMs: Number((performance.now() - start).toFixed(2)),
        expandedTerms: [],
      };
    }
    // Multi-turn context carryover for short follow-up questions
    let effectiveQuery = trimmed;
    const history = options.history ?? [];
    if (
      history.length > 0 &&
      (trimmed.length < 65 || COREFERENCE_PATTERN.test(trimmed))
    ) {
      const recentContext = history
        .slice(-3)
        .map((m) => m.content.slice(0, 220))
        .join(" ");
      const contextTokens = tokenizeWords(recentContext).slice(0, 14);
      if (contextTokens.length > 0) {
        effectiveQuery = `${trimmed} ${contextTokens.join(" ")}`;
      }
    }

    const queryWords = Array.from(new Set(tokenizeWords(effectiveQuery)));
    const querySubwords = tokenizeSubwords(effectiveQuery);
    const { vec: qVec, norm: qNorm } = this.buildQueryVector(querySubwords);
    const normalizedQuery = normalizeText(effectiveQuery);
    const detectedFacets = detectFacets(effectiveQuery);

    const scored = this.docs.map((doc) => {
      const bm25Title = this.bm25Field(doc.titleTf, doc.titleLen, this.avgTitleLen, queryWords);
      const bm25Keywords = this.bm25Field(
        doc.keywordTf,
        doc.keywordLen,
        this.avgKeywordLen,
        queryWords,
      );
      const bm25Body = this.bm25Field(doc.bodyTf, doc.bodyLen, this.avgBodyLen, queryWords);
      const bm25Score = bm25Title * 3.0 + bm25Keywords * 2.5 + bm25Body * 1.0;

      const vectorScore = this.cosineSimilarity(qVec, qNorm, doc);

      let exactBoost = 0;
      const matchedTerms: string[] = [];

      if (normalizedQuery.includes(doc.chunk.id.toLowerCase())) {
        exactBoost += 0.45;
      }
      for (const kw of doc.normalizedKeywords) {
        if (kw.length >= 3 && normalizedQuery.includes(kw)) {
          exactBoost += kw.length >= 6 ? 0.18 : 0.1;
          matchedTerms.push(kw);
        }
      }
      for (const w of queryWords) {
        if (doc.titleTf.has(w) || doc.keywordTf.has(w) || doc.bodyTf.has(w)) {
          if (!matchedTerms.includes(w)) matchedTerms.push(w);
        }
      }

      const facetBonus = detectedFacets.includes(doc.chunk.facet) ? 0.08 : 0;
      const priorityBonus = ((doc.chunk.priority ?? 1) - 1) * 0.15;

      return {
        doc,
        bm25Score,
        vectorScore,
        exactBoost,
        facetBonus,
        priorityBonus,
        matchedTerms: matchedTerms.slice(0, 8),
      };
    });

    // Rank separately for Reciprocal Rank Fusion (RRF)
    const byBm25 = [...scored].sort((a, b) => b.bm25Score - a.bm25Score);
    const byVector = [...scored].sort((a, b) => b.vectorScore - a.vectorScore);

    const bm25Rank = new Map<string, number>();
    const vectorRank = new Map<string, number>();
    byBm25.forEach((item, idx) => bm25Rank.set(item.doc.chunk.id, idx + 1));
    byVector.forEach((item, idx) => vectorRank.set(item.doc.chunk.id, idx + 1));

    const rrfK = 60;
    const fused: RetrievedChunk[] = scored
      .map((item) => {
        const rBm25 = bm25Rank.get(item.doc.chunk.id) ?? 99;
        const rVec = vectorRank.get(item.doc.chunk.id) ?? 99;
        const rrf =
          (item.bm25Score > 0 ? 1.15 / (rrfK + rBm25) : 0) +
          (item.vectorScore > 0.02 ? 1.0 / (rrfK + rVec) : 0);
        const totalScore =
          rrf * 25 + item.exactBoost + item.facetBonus + item.priorityBonus;

        return {
          chunk: item.doc.chunk,
          score: Number(totalScore.toFixed(4)),
          bm25Score: Number(item.bm25Score.toFixed(4)),
          vectorScore: Number(item.vectorScore.toFixed(4)),
          exactBoost: Number(item.exactBoost.toFixed(4)),
          matchedTerms: item.matchedTerms,
        };
      })
      .sort((a, b) => b.score - a.score);

    const top = fused[0];
    const hasSignal =
      Boolean(top) &&
      (top.bm25Score > 0.4 || top.vectorScore > 0.08 || top.exactBoost > 0 || concepts.length > 0);

    if (!hasSignal) {
      return {
        chunks: [],
        facets: detectedFacets,
        confidence: 0.05,
        inScope: false,
        rejectionReason: "low_confidence",
        latencyMs: Number((performance.now() - start).toFixed(2)),
        expandedTerms: concepts,
      };
    }

    // Facet-aware diversity selection: guarantee top evidence per detected facet
    const selected: RetrievedChunk[] = [];
    const selectedIds = new Set<string>();

    if (detectedFacets.length > 1) {
      for (const facet of detectedFacets) {
        const bestForFacet = fused.find(
          (item) =>
            item.chunk.facet === facet &&
            !selectedIds.has(item.chunk.id) &&
            (item.bm25Score > 0 || item.vectorScore > 0.04 || item.exactBoost > 0),
        );
        if (bestForFacet && selected.length < topK) {
          selected.push(bestForFacet);
          selectedIds.add(bestForFacet.chunk.id);
        }
      }
    }

    for (const item of fused) {
      if (selected.length >= topK) break;
      if (selectedIds.has(item.chunk.id)) continue;
      if (item.bm25Score <= 0 && item.vectorScore <= 0.03 && item.exactBoost <= 0) continue;
      selected.push(item);
      selectedIds.add(item.chunk.id);
    }

    const confidence = Math.min(
      0.99,
      Number(
        (
          0.35 * Math.min(1, (top?.bm25Score ?? 0) / 12) +
          0.45 * Math.min(1, (top?.vectorScore ?? 0) / 0.35) +
          0.2 * Math.min(1, (top?.exactBoost ?? 0) / 0.3 + (concepts.length > 0 ? 0.4 : 0))
        ).toFixed(2),
      ),
    );

    const resultFacets = Array.from(
      new Set<Facet>([...detectedFacets, ...selected.map((s) => s.chunk.facet)]),
    );

    return {
      chunks: selected,
      facets: resultFacets,
      confidence,
      inScope: true,
      latencyMs: Number((performance.now() - start).toFixed(2)),
      expandedTerms: concepts,
    };
  }
}

export const portfolioRagIndex = new HybridRagIndex(KNOWLEDGE_CHUNKS);
