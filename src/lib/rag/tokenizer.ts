import type { Facet } from "./types";

const STOPWORDS: Record<string, true> = {
  // Indonesian
  yang: true,
  dan: true,
  di: true,
  ke: true,
  dari: true,
  untuk: true,
  pada: true,
  dengan: true,
  atau: true,
  ini: true,
  itu: true,
  adalah: true,
  apa: true,
  siapa: true,
  bagaimana: true,
  gimana: true,
  berapa: true,
  kapan: true,
  dimana: true,
  mana: true,
  saja: true,
  aja: true,
  ya: true,
  dong: true,
  nih: true,
  sih: true,
  kah: true,
  nya: true,
  ku: true,
  mu: true,
  dia: true,
  kamu: true,
  anda: true,
  saya: true,
  aku: true,
  bisa: true,
  ada: true,
  punya: true,
  pernah: true,
  sudah: true,
  udah: true,
  telah: true,
  tentang: true,
  soal: true,
  mengenai: true,
  tolong: true,
  jelaskan: true,
  ceritakan: true,
  kasih: true,
  tahu: true,
  tau: true,
  mau: true,
  ingin: true,
  tanya: true,
  bingung: true,
  semua: true,
  semuanya: true,
  detail: true,
  secara: true,
  lebih: true,
  juga: true,
  kalau: true,
  kalo: true,
  buat: true,
  bikin: true,
  pakai: true,
  pake: true,
  // English
  the: true,
  a: true,
  an: true,
  and: true,
  or: true,
  of: true,
  to: true,
  in: true,
  on: true,
  at: true,
  for: true,
  with: true,
  by: true,
  from: true,
  about: true,
  is: true,
  are: true,
  was: true,
  were: true,
  be: true,
  been: true,
  being: true,
  have: true,
  has: true,
  had: true,
  do: true,
  does: true,
  did: true,
  can: true,
  could: true,
  would: true,
  should: true,
  what: true,
  who: true,
  where: true,
  when: true,
  why: true,
  how: true,
  which: true,
  tell: true,
  me: true,
  explain: true,
  describe: true,
  show: true,
  all: true,
  any: true,
  his: true,
  her: true,
  their: true,
  this: true,
  that: true,
  these: true,
  those: true,
  you: true,
  your: true,
  please: true,
};

// Cross-lingual concept normalization across Indonesian, English, and Japanese.
const CONCEPT_RULES: Array<{ concept: string; patterns: RegExp[] }> = [
  {
    concept: "__c_education",
    patterns: [
      /\b(univ|universitas|university|kampus|kuliah|sarjana|s1|bachelor|degree|gelar|ipk|gpa|sks|lulus|graduat\w*|pendidikan|education|akademik|academic|fatisda|uns|sebelas\s*maret|nim|l0122138)\b/i,
      /(大学|学歴|卒業|情報工学|学部)/,
    ],
  },
  {
    concept: "__c_thesis",
    patterns: [
      /\b(skripsi|thesis|tugas\s*akhir|riset|research|sidang|watermark\w*|watermak\w*|latent|laten|vae|dct|lora)\b/i,
      /(卒業研究|論文|電子透かし|潜在空間)/,
    ],
  },
  {
    concept: "__c_experience",
    patterns: [
      /\b(pengalaman|experience|kerja|work|karir|career|magang|intern\w*|asdos|asisten|teaching\s*assistant|ta|mengajar|teach\w*|mentor\w*|neo\s*edukasi|neoedukasi|bangkit|cohort)\b/i,
      /(経歴|職歴|実務|インターン|ティーチング)/,
    ],
  },
  {
    concept: "__c_project",
    patterns: [
      /\b(proyek|project\w*|porto\w*|portfolio|aplikasi|app\w*|sistem|system|produk|product|demo|repo\w*|github|verifova|ainystudy|ainy\s*study|docextract|doc\s*extract|stunby|recycle|share\s*task|laundry|unitip|air\s*quality|news|turing|karaoke)\b/i,
      /(プロジェクト|実績|開発|アプリ)/,
    ],
  },
  {
    concept: "__c_credential",
    patterns: [
      /\b(sertifikat|sertifikasi|sertipikat|kredensial|certificat\w*|credential\w*|ijazah|lisensi|licens\w*|coursera|dicoding|alibaba|cisco|ccna\w*|progate|idcamp|tensorflow|msib|sk\s*dekan)\b/i,
      /(資格|認定|証明書)/,
    ],
  },
  {
    concept: "__c_skill",
    patterns: [
      /\b(skill\w*|keahlian|kemampuan|stack|tech\s*stack|teknologi|technology|framework|bahasa\s*pemrograman|programming|tools?|tooling|laravel|php|mysql|postgres\w*|vue|next\.?js|react|typescript|astro|tailwind|drizzle|filament|python|pytorch|tensorflow|yolo|opencv|fastapi|flask|gemini|vertex|rag|docker|nginx|vps|linux|vercel|kotlin|compose|flutter|java|playwright|mcp|claude|opencode)\b/i,
      /(スキル|技術|スタック)/,
    ],
  },
  {
    concept: "__c_contact",
    patterns: [
      /\b(kontak|contact|email|mail|hubungi|reach|linkedin|github|cv|resume|lokasi|location|domisili|asal|surakarta|solo|jawa\s*tengah|remote|full[\s-]*time|kontrak|contract|freelance|relokasi|relocat\w*|visa|sponsor\w*|hire|rekrut|available|tersedia|terbuka|gaji|rate|salary|bahasa|english|inggris|jepang|japanese)\b/i,
      /(連絡|メール|履歴書|勤務|リモート|ビザ)/,
    ],
  },
  {
    concept: "__c_rag_ai",
    patterns: [
      /\b(rag|retrieval|pgvector|bge-m3|bm25|rrf|llm|ai|chatbot|tutor|ocr|doctr|gemini|vertex|nlp|ner|tf-idf|machine\s*learning|deep\s*learning)\b/i,
      /(機械学習|チャットボット|検索拡張)/,
    ],
  },
  {
    concept: "__c_payment_security",
    patterns: [
      /\b(payment|pembayaran|gateway|flip|mayar|billing|invoice|faktur|coretax|reconcil\w*|rekonsiliasi|security|keamanan|xss|brute[\s-]*force|hardening)\b/i,
    ],
  },
];

const FACET_CONCEPT_MAP: Record<string, Facet> = {
  __c_education: "education",
  __c_thesis: "education",
  __c_experience: "experience",
  __c_project: "project",
  __c_credential: "credential",
  __c_skill: "skill",
  __c_contact: "profile",
};

function stemWord(word: string): string {
  if (word.length <= 4) return word;
  // Lightweight Indonesian & English suffix stripping
  let w = word
    .replace(/(kannya|annya|inya|nya|lah|kah)$/i, "")
    .replace(/(isasi|ation|ments|ment|ities|ity|ing|ies|ied|ed|es|s)$/i, "");
  if (w.length < 3) return word;
  // Lightweight Indonesian prefix stripping for common verbs/nouns
  if (w.length > 6 && /^(meng|meny|mem|men|ber|ter|per|pen|pem)/.test(w)) {
    const stripped = w.replace(/^(meng|meny|mem|men|ber|ter|per|pen|pem)/, "");
    if (stripped.length >= 3) w = stripped;
  }
  return w;
}

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKC")
    .replace(/ainy\s+study/g, "ainystudy")
    .replace(/neo\s+edukasi/g, "neoedukasi")
    .replace(/doc\s+extract/g, "docextract")
    .replace(/next\.js/g, "nextjs")
    .replace(/scikit-learn/g, "scikitlearn")
    .replace(/ci\/cd/g, "cicd")
    .replace(/[^\p{L}\p{N}._+-]+/gu, " ")
    .trim();
}

export function extractConcepts(rawText: string): string[] {
  const concepts: string[] = [];
  for (const rule of CONCEPT_RULES) {
    if (rule.patterns.some((re) => re.test(rawText))) {
      concepts.push(rule.concept);
    }
  }
  return concepts;
}

export function detectFacets(rawText: string): Facet[] {
  const concepts = extractConcepts(rawText);
  const facets = new Set<Facet>();
  for (const c of concepts) {
    const f = FACET_CONCEPT_MAP[c];
    if (f) facets.add(f);
  }
  if (/\b(siapa|who|profil|profile|about|tentang|ridlo|overview|ringkasan)\b/i.test(rawText)) {
    facets.add("profile");
  }
  return Array.from(facets);
}

export function tokenizeWords(rawText: string): string[] {
  const normalized = normalizeText(rawText);
  if (!normalized) return [];

  const tokens: string[] = [];
  const parts = normalized.split(/\s+/);

  for (const part of parts) {
    const clean = part.replace(/^[._+-]+|[._+-]+$/g, "");
    if (!clean) continue;

    if (clean.length < 2 || STOPWORDS[clean]) continue;
    tokens.push(clean);

    const stemmed = stemWord(clean);
    if (stemmed !== clean && stemmed.length >= 3 && !STOPWORDS[stemmed]) {
      tokens.push(stemmed);
    }

    // Split hyphenated/dotted identifiers (e.g. "neo-edukasi", "3.81")
    if (/[._-]/.test(clean)) {
      for (const sub of clean.split(/[._-]+/)) {
        if (sub.length >= 2 && !STOPWORDS[sub]) {
          tokens.push(sub);
        }
      }
    }
  }

  return tokens;
}

export function tokenizeSubwords(rawText: string): string[] {
  const words = tokenizeWords(rawText);
  const concepts = extractConcepts(rawText);
  const out: string[] = [...words, ...concepts];

  // Add word bigrams for phrase precision
  for (let i = 0; i + 1 < words.length; i++) {
    if (words[i] !== words[i + 1]) {
      out.push(`${words[i]}_${words[i + 1]}`);
    }
  }

  // Add character 3-grams for ASCII typo resilience and 2-grams for CJK phrases
  const seenWords = new Set(words);
  for (const w of seenWords) {
    if (w.length >= 4 && /^[a-z0-9]+$/.test(w)) {
      for (let i = 0; i <= w.length - 3; i++) {
        out.push(`~${w.slice(i, i + 3)}`);
      }
    } else if (w.length >= 2 && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(w)) {
      for (let i = 0; i <= w.length - 2; i++) {
        out.push(`~${w.slice(i, i + 2)}`);
      }
    }
  }

  return out;
}
