import React from "react";
import type { SourceSummary } from "../../lib/rag/types";

interface MarkdownMessageProps {
  content: string;
  sources: SourceSummary[];
  onSelectSource: (source: SourceSummary) => void;
  streaming?: boolean;
}

const INLINE_TOKEN_RE =
  /(\[[^\]\n]+\]\((?:https?:\/\/|mailto:|\/(?!\/))[^)\s]*\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*|`[^`\n]+`|\[[a-z]+:[a-z0-9-]+(?:\s*,\s*[a-z]+:[a-z0-9-]+)*\]|(?:https?:\/\/|mailto:)[^\s)]+)/gi;

function isSafeHref(url: string): boolean {
  return /^(https?:\/\/|mailto:|\/(?!\/))/i.test(url);
}

interface IndexedSource {
  source: SourceSummary;
  index: number;
}

function renderInline(
  text: string,
  sourceMap: Map<string, IndexedSource>,
  onSelectSource: (source: SourceSummary) => void,
  keyPrefix: string,
  depth = 0,
): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const re = new RegExp(INLINE_TOKEN_RE.source, "gi");

  while ((match = re.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${match.index}`;

    if (token.startsWith("[") && token.includes("](") && token.endsWith(")")) {
      const splitIdx = token.indexOf("](");
      const label = token.slice(1, splitIdx);
      const href = token.slice(splitIdx + 2, -1);
      if (isSafeHref(href)) {
        const isExternal = /^https?:\/\//i.test(href);
        nodes.push(
          <a
            key={key}
            href={href}
            target={isExternal ? "_blank" : undefined}
            rel={isExternal ? "noopener noreferrer" : undefined}
            className="font-medium text-[var(--app-accent)] underline underline-offset-2 hover:text-[var(--app-pop-text)]"
          >
            {label}
          </a>,
        );
      } else {
        nodes.push(label);
      }
    } else if (token.startsWith("**") && token.endsWith("**")) {
      const inner = token.slice(2, -2);
      nodes.push(
        <strong key={key} className="font-semibold text-[var(--app-text)]">
          {depth < 2
            ? renderInline(inner, sourceMap, onSelectSource, `${key}-b`, depth + 1)
            : inner}
        </strong>,
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(
        <em key={key} className="italic text-[var(--app-text)]">
          {token.slice(1, -1)}
        </em>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded-[6px] border border-[var(--app-border)] bg-[var(--app-surface)] px-1.5 py-0.5 font-mono text-[0.78em] text-[var(--app-text)]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[") && token.endsWith("]")) {
      const ids = Array.from(
        new Set(
          token
            .slice(1, -1)
            .split(",")
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean),
        ),
      );
      ids.forEach((id, idIdx) => {
        const entry = sourceMap.get(id);
        if (entry) {
          nodes.push(
            <button
              key={`${key}-${idIdx}`}
              type="button"
              onClick={() => onSelectSource(entry.source)}
              title={entry.source.title}
              aria-label={`${entry.index}: ${entry.source.title}`}
              className="mx-0.5 inline-flex items-center justify-center rounded-[5px] border border-[var(--app-border-strong)] bg-[var(--app-accent-soft)] px-1.5 py-0.2 text-[0.72em] font-semibold text-[var(--app-accent)] hover:border-[var(--app-pop)] hover:text-[var(--app-pop-text)] transition-colors cursor-pointer align-baseline tabular-nums"
            >
              <span>{entry.index}</span>
            </button>,
          );
        }
      });
    } else if (/^(https?:\/\/|mailto:)/i.test(token)) {
      const cleanUrl = token.replace(/[.,;:!?)]+$/, "");
      const trailing = token.slice(cleanUrl.length);
      if (isSafeHref(cleanUrl)) {
        nodes.push(
          <a
            key={key}
            href={cleanUrl}
            target={cleanUrl.startsWith("mailto:") ? undefined : "_blank"}
            rel={cleanUrl.startsWith("mailto:") ? undefined : "noopener noreferrer"}
            className="font-medium text-[var(--app-accent)] underline underline-offset-2 hover:text-[var(--app-pop-text)] break-all"
          >
            {cleanUrl.replace(/^mailto:/i, "")}
          </a>,
        );
      } else {
        nodes.push(cleanUrl);
      }
      if (trailing) nodes.push(trailing);
    } else {
      nodes.push(token);
    }

    lastIndex = re.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

export function MarkdownMessage({
  content,
  sources,
  onSelectSource,
  streaming = false,
}: MarkdownMessageProps) {
  const sourceMap = new Map<string, IndexedSource>();
  sources.forEach((s, idx) => {
    sourceMap.set(s.id.toLowerCase(), { source: s, index: idx + 1 });
  });

  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listType: "ul" | "ol" | null = null;
  let listItems: Array<{ text: string; nested: boolean }> = [];
  let inCodeBlock = false;
  let codeLines: string[] = [];
  let tableRows: string[][] = [];

  const flushTable = (idx: number) => {
    if (tableRows.length === 0) return;
    const [header, ...body] = tableRows;
    blocks.push(
      <div
        key={`tbl-${idx}`}
        className="my-2 overflow-x-auto rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface)]"
      >
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--app-border)] bg-[var(--app-surface-raised)]">
              {header.map((cell, cIdx) => (
                <th key={`th-${idx}-${cIdx}`} className="px-2.5 py-1.5 font-semibold text-[var(--app-text)]">
                  {renderInline(cell, sourceMap, onSelectSource, `th-${idx}-${cIdx}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rIdx) => (
              <tr key={`tr-${idx}-${rIdx}`} className="border-t border-[var(--app-border)]/70">
                {row.map((cell, cIdx) => (
                  <td key={`td-${idx}-${rIdx}-${cIdx}`} className="px-2.5 py-1.5 text-[var(--app-text-muted)]">
                    {renderInline(cell, sourceMap, onSelectSource, `td-${idx}-${rIdx}-${cIdx}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    tableRows = [];
  };
  const flushList = (idx: number) => {
    if (listItems.length === 0 || !listType) return;
    if (listType === "ol") {
      blocks.push(
        <ol
          key={`ol-${idx}`}
          className="my-1.5 space-y-1 pl-5 list-decimal marker:font-semibold marker:text-[var(--app-accent)]"
        >
          {listItems.map((item, itemIdx) => (
            <li
              key={`oli-${idx}-${itemIdx}`}
              className={item.nested ? "ml-4 leading-relaxed" : "leading-relaxed"}
            >
              {renderInline(item.text, sourceMap, onSelectSource, `oli-${idx}-${itemIdx}`)}
            </li>
          ))}
        </ol>,
      );
    } else {
      blocks.push(
        <ul
          key={`ul-${idx}`}
          className="my-1.5 space-y-1 pl-4 list-disc marker:text-[var(--app-pop)]"
        >
          {listItems.map((item, itemIdx) => (
            <li
              key={`uli-${idx}-${itemIdx}`}
              className={item.nested ? "ml-4 leading-relaxed" : "leading-relaxed"}
            >
              {renderInline(item.text, sourceMap, onSelectSource, `uli-${idx}-${itemIdx}`)}
            </li>
          ))}
        </ul>,
      );
    }
    listItems = [];
    listType = null;
  };

  const flushCode = (idx: number) => {
    if (codeLines.length === 0) return;
    blocks.push(
      <pre
        key={`pre-${idx}`}
        className="my-2 overflow-x-auto rounded-[10px] border border-[var(--app-border)] bg-[var(--app-surface)] p-2.5 font-mono text-xs text-[var(--app-text)]"
      >
        <code>{codeLines.join("\n")}</code>
      </pre>,
    );
    codeLines = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();

    if (trimmed.startsWith("```")) {
      flushList(idx);
      flushTable(idx);
      if (inCodeBlock) {
        flushCode(idx);
        inCodeBlock = false;
      } else {
        inCodeBlock = true;
      }
      return;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      return;
    }

    if (!trimmed) {
      flushList(idx);
      flushTable(idx);
      return;
    }

    if (trimmed.startsWith("|") && trimmed.includes("|", 1)) {
      flushList(idx);
      if (/^\|?[\s:-]+\|[\s|:-]*$/.test(trimmed)) {
        return;
      }
      const cells = trimmed
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
      tableRows.push(cells);
      return;
    }

    flushTable(idx);
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      flushList(idx);
      blocks.push(<hr key={`hr-${idx}`} className="my-2 border-[var(--app-border)]" />);
      return;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (headingMatch) {
      flushList(idx);
      const level = headingMatch[1].length;
      const headingText = headingMatch[2].trim();
      blocks.push(
        <h3
          key={`h-${idx}`}
          className={
            level <= 2
              ? "pt-1.5 text-[0.95rem] font-bold tracking-tight text-[var(--app-text)] border-b border-[var(--app-border)] pb-1"
              : "pt-1 text-sm font-bold tracking-tight text-[var(--app-accent)]"
          }
        >
          {renderInline(headingText, sourceMap, onSelectSource, `h-${idx}`)}
        </h3>,
      );
      return;
    }

    const quoteMatch = trimmed.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushList(idx);
      blocks.push(
        <blockquote
          key={`bq-${idx}`}
          className="my-1.5 border-l-2 border-[var(--app-pop)] pl-3 text-xs text-[var(--app-text-muted)] leading-relaxed"
        >
          {renderInline(quoteMatch[1], sourceMap, onSelectSource, `bq-${idx}`)}
        </blockquote>,
      );
      return;
    }

    const orderedMatch = rawLine.match(/^(\s*)\d+\.\s+(.*)$/);
    if (orderedMatch) {
      if (listType && listType !== "ol") flushList(idx);
      listType = "ol";
      listItems.push({
        nested: orderedMatch[1].length >= 2,
        text: orderedMatch[2].trim(),
      });
      return;
    }

    const bulletMatch = rawLine.match(/^(\s*)[-*•]\s+(.*)$/);
    if (bulletMatch) {
      if (listType && listType !== "ul") flushList(idx);
      listType = "ul";
      listItems.push({
        nested: bulletMatch[1].length >= 2,
        text: bulletMatch[2].trim(),
      });
      return;
    }

    flushList(idx);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed">
        {renderInline(trimmed, sourceMap, onSelectSource, `p-${idx}`)}
      </p>,
    );
  });

  flushList(lines.length);
  flushTable(lines.length);
  if (inCodeBlock) flushCode(lines.length);
  return (
    <div className="space-y-2 text-sm text-[var(--app-text)]">
      {blocks}
      {streaming ? (
        <span
          className="chat-stream-cursor inline-block h-3.5 w-1.5 rounded-[2px] bg-[var(--app-pop)] align-middle"
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}
