import type { Facet, Lang } from "../../lib/rag/types";

export interface ChatUiCopy {
  triggerLabel: string;
  triggerAria: string;
  title: string;
  subtitle: string;
  assistantBadge: string;
  closeAria: string;
  resetLabel: string;
  emptyHeading: string;
  emptyBody: string;
  starterHeading: string;
  starters: Array<{ label: string; prompt: string }>;
  inputLabel: string;
  inputPlaceholder: string;
  sendLabel: string;
  stopLabel: string;
  retryLabel: string;
  sourcesLabel: string;
  sourcesCount: string;
  outOfScopeBadge: string;
  searchingLabel: string;
  draftingLabel: string;
  typingLabel: string;
  contactFallback: string;
  emailLabel: string;
  facetLabels: Record<Facet, string>;
  networkError: string;
}

export const CHAT_COPY: Record<Lang, ChatUiCopy> = {
  id: {
    triggerLabel: "Tanya Asisten",
    triggerAria: "Buka asisten portofolio Ridlo (Ctrl+K)",
    title: "Asisten Portofolio Ridlo",
    subtitle: "Perwakilan teknis & karier atas 13 proyek, 5 peran, S1 UNS, dan 19 sertifikat",
    assistantBadge: "Asisten Portofolio",
    closeAria: "Tutup asisten portofolio",
    resetLabel: "Reset",
    emptyHeading: "Halo, saya asisten portofolio Ridlo Abdullah Ulinnuha",
    emptyBody:
      "Tanyakan detail proyek, pengalaman produksi, IPK UNS, sertifikat, atau ketersediaan kerja. Jawaban menyesuaikan panjang pertanyaan dan menyertakan sumber yang bisa diklik.",
    starterHeading: "Pertanyaan cepat",
    starters: [
      {
        label: "Profil & Ketersediaan",
        prompt: "Ringkas profil Ridlo, pengalaman kerja, dan ketersediaan remote atau relokasi.",
      },
      {
        label: "Neo Edukasi & Produksi",
        prompt: "Apa saja kontribusi Ridlo di Neo Edukasi, termasuk payment gateway dan keamanan?",
      },
      {
        label: "Proyek AI, RAG & Skripsi",
        prompt: "Jelaskan proyek AinyStudy, DocExtract, dan skripsi Latent Watermark beserta metriknya.",
      },
      {
        label: "Kuliah UNS & Sertifikat",
        prompt: "Ridlo kuliah di universitas mana, berapa IPK-nya, dan apa saja sertifikat utamanya?",
      },
    ],
    inputLabel: "Pertanyaan tentang portofolio Ridlo",
    inputPlaceholder: "Tanya singkat atau detail soal proyek, IPK UNS, Neo Edukasi...",
    sendLabel: "Kirim",
    stopLabel: "Hentikan",
    retryLabel: "Coba lagi",
    sourcesLabel: "Sumber terambil",
    sourcesCount: "{count} sumber · {ms} ms",
    outOfScopeBadge: "Di luar cakupan portofolio",
    searchingLabel: "Mencari sumber terverifikasi...",
    draftingLabel: "Menyusun jawaban dari {count} sumber...",
    typingLabel: "Mengetik...",
    contactFallback: "Butuh detail di luar portofolio?",
    emailLabel: "Email Ridlo",
    facetLabels: {
      profile: "Profil",
      education: "Pendidikan",
      experience: "Pengalaman",
      project: "Proyek",
      credential: "Kredensial",
      skill: "Keahlian",
    },
    networkError: "Gagal terhubung ke server asisten. Periksa koneksi lalu coba lagi.",
  },
  en: {
    triggerLabel: "Ask Assistant",
    triggerAria: "Open Ridlo portfolio assistant (Ctrl+K)",
    title: "Ridlo's Portfolio Assistant",
    subtitle: "Technical & hiring guide over 13 projects, 5 roles, UNS degree, and 19 certificates",
    assistantBadge: "Portfolio Assistant",
    closeAria: "Close portfolio assistant",
    resetLabel: "Reset",
    emptyHeading: "Hi, I am Ridlo Abdullah Ulinnuha's portfolio assistant",
    emptyBody:
      "Ask about projects, production impact, UNS GPA, certifications, or hiring availability. Answers adapt to your question depth and include clickable source chips.",
    starterHeading: "Quick questions",
    starters: [
      {
        label: "Profile & Availability",
        prompt: "Summarize Ridlo's background, production experience, and remote or visa availability.",
      },
      {
        label: "Neo Edukasi Impact",
        prompt: "What did Ridlo ship at Neo Edukasi, including payment integration and security hardening?",
      },
      {
        label: "AI, RAG & Thesis",
        prompt: "Explain AinyStudy, DocExtract, and the Latent Watermark thesis with their benchmarks.",
      },
      {
        label: "University & Credentials",
        prompt: "Where did Ridlo study, what is his GPA, and what are his main certifications?",
      },
    ],
    inputLabel: "Question about Ridlo's portfolio",
    inputPlaceholder: "Ask a quick or detailed question about projects, GPA, or stack...",
    sendLabel: "Send",
    stopLabel: "Stop",
    retryLabel: "Retry",
    sourcesLabel: "Retrieved sources",
    sourcesCount: "{count} sources · {ms} ms",
    outOfScopeBadge: "Outside portfolio scope",
    searchingLabel: "Searching verified sources...",
    draftingLabel: "Drafting answer from {count} sources...",
    typingLabel: "Typing...",
    contactFallback: "Need details beyond the portfolio?",
    emailLabel: "Email Ridlo",
    facetLabels: {
      profile: "Profile",
      education: "Education",
      experience: "Experience",
      project: "Project",
      credential: "Credential",
      skill: "Skills",
    },
    networkError: "Could not reach the assistant endpoint. Check your connection and retry.",
  },
  ja: {
    triggerLabel: "AIに質問",
    triggerAria: "ポートフォリオ案内を開く (Ctrl+K)",
    title: "Ridlo ポートフォリオ案内",
    subtitle: "13件の実績・5件の経歴・UNS学歴・19件の資格に基づく技術・採用ガイド",
    assistantBadge: "ポートフォリオ案内",
    closeAria: "ポートフォリオ案内を閉じる",
    resetLabel: "リセット",
    emptyHeading: "Ridlo Abdullah Ulinnuhaのポートフォリオ案内です",
    emptyBody:
      "開発実績、実務経験、UNSのGPA、資格、勤務条件について質問できます。質問の深さに合わせて回答の長さを調整し、クリック可能な出典を表示します。",
    starterHeading: "よくある質問",
    starters: [
      {
        label: "プロフィール・勤務条件",
        prompt: "Ridloの経歴概要と、リモート勤務やビザ支援移住の可否を教えてください。",
      },
      {
        label: "Neo Edukasiでの実績",
        prompt: "Neo Edukasiでの開発実績、決済連携、セキュリティ対応について教えてください。",
      },
      {
        label: "AI・RAG・卒業研究",
        prompt: "AinyStudy、DocExtract、卒業研究のLatent Watermarkと評価指標を教えてください。",
      },
      {
        label: "大学・GPA・資格",
        prompt: "出身大学、専攻、GPA、主な認定資格について教えてください。",
      },
    ],
    inputLabel: "ポートフォリオに関する質問",
    inputPlaceholder: "プロジェクト、UNSのGPA、技術スタックなどを質問...",
    sendLabel: "送信",
    stopLabel: "停止",
    retryLabel: "再試行",
    sourcesLabel: "参照ソース",
    sourcesCount: "{count}件 · {ms} ms",
    outOfScopeBadge: "ポートフォリオ範囲外",
    searchingLabel: "検証済みソースを検索中...",
    draftingLabel: "{count}件のソースから回答を作成中...",
    typingLabel: "入力中...",
    contactFallback: "ポートフォリオ以外の詳細が必要ですか？",
    emailLabel: "メールで連絡",
    facetLabels: {
      profile: "プロフィール",
      education: "学歴",
      experience: "経歴",
      project: "プロジェクト",
      credential: "資格",
      skill: "スキル",
    },
    networkError: "アシスタントに接続できませんでした。接続を確認して再試行してください。",
  },
};
