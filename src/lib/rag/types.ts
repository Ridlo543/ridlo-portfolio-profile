export type Lang = "id" | "en" | "ja";

export type Facet =
  | "profile"
  | "education"
  | "experience"
  | "project"
  | "credential"
  | "skill";

export type PortfolioTab = "projects" | "experience" | "credentials" | "stack";

export type ChunkAction =
  | {
      type: "tab";
      tab: PortfolioTab;
      itemId?: string;
      modal?: "projects" | "certs";
      label: Record<Lang, string>;
    }
  | {
      type: "link";
      url: string;
      label: Record<Lang, string>;
    };

export interface KnowledgeChunk {
  id: string;
  facet: Facet;
  title: string;
  keywords: string[];
  content: string;
  snippet: Record<Lang, string>;
  action: ChunkAction;
  priority?: number;
}

export interface RetrievedChunk {
  chunk: KnowledgeChunk;
  score: number;
  bm25Score: number;
  vectorScore: number;
  exactBoost: number;
  matchedTerms: string[];
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  facets: Facet[];
  confidence: number;
  inScope: boolean;
  rejectionReason?: "off_topic" | "prompt_injection" | "low_confidence";
  latencyMs: number;
  expandedTerms: string[];
}

export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

export interface SourceSummary {
  id: string;
  facet: Facet;
  title: string;
  snippet: string;
  score: number;
  action: ChunkAction;
}

export interface ChatStreamMetaEvent {
  requestId: string;
  inScope: boolean;
  confidence: number;
  retrievalMs: number;
  facets: Facet[];
  sources: SourceSummary[];
}

export interface ChatStreamDeltaEvent {
  text: string;
}

export interface ChatStreamDoneEvent {
  citations: string[];
  totalMs: number;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export interface ChatStreamErrorEvent {
  code: string;
  message: string;
}
