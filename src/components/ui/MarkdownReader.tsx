"use client";

import React, { useState } from "react";
import { Check, Copy } from "lucide-react";

const LATEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\Sigma/g, "Σ"],
  [/\\Delta/g, "Δ"],
  [/\\Gamma/g, "Γ"],
  [/\\Lambda/g, "Λ"],
  [/\\Omega/g, "Ω"],
  [/\\epsilon|\\varepsilon/g, "ε"],
  [/\\delta/g, "δ"],
  [/\\lambda/g, "λ"],
  [/\\alpha/g, "α"],
  [/\\beta/g, "β"],
  [/\\gamma/g, "γ"],
  [/\\theta/g, "θ"],
  [/\\rightarrow|\\to/g, "→"],
  [/\\leftarrow/g, "←"],
  [/\\leftrightarrow/g, "↔"],
  [/\\Rightarrow/g, "⇒"],
  [/\\in/g, "∈"],
  [/\\notin/g, "∉"],
  [/\\subseteq/g, "⊆"],
  [/\\subset/g, "⊂"],
  [/\\cup/g, "∪"],
  [/\\cap/g, "∩"],
  [/\\emptyset/g, "∅"],
  [/\\times/g, "×"],
  [/\\leq/g, "≤"],
  [/\\geq/g, "≥"],
  [/\\neq/g, "≠"],
  [/\\cdot/g, "·"],
  [/\\infty/g, "∞"],
  [/\\forall/g, "∀"],
  [/\\exists/g, "∃"],
  [/\\{/g, "{"],
  [/\\}/g, "}"],
];

function formatMathText(raw: string): string {
  let out = raw.trim();
  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

function isSafeImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const tokenRegex =
    /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\\\([^)]+\\\)|\$[^$\n]+\$|!\[[^\]]*\]\([^)]+\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={key++}
          className="rounded-md bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[13.5px] font-medium text-[var(--primary-accessible)]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong key={key++} className="font-semibold text-[var(--text-primary)]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else if (
      (token.startsWith("\\(") && token.endsWith("\\)")) ||
      (token.startsWith("$") && token.endsWith("$"))
    ) {
      const inner = token.startsWith("\\(") ? token.slice(2, -2) : token.slice(1, -1);
      parts.push(
        <span
          key={key++}
          className="mx-0.5 inline-block rounded-md bg-[var(--primary-soft)] px-1.5 py-0.5 font-serif text-[15px] font-medium text-[var(--text-primary)]"
        >
          {formatMathText(inner)}
        </span>
      );
    } else if (token.startsWith("![")) {
      const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token);
      if (imgMatch && isSafeImageUrl(imgMatch[2])) {
        parts.push(
          <span key={key++} className="my-3 block">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imgMatch[2]}
              alt={imgMatch[1] || "Lecture illustration"}
              className="max-h-96 rounded-xl border border-[var(--border)] object-contain"
            />
          </span>
        );
      } else {
        parts.push(token);
      }
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    });
  };

  return (
    <div className="my-4 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--background)]">
      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)]/60 px-3.5 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
        <span className="uppercase tracking-wider">{language || "Code"}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)]"
        >
          {copied ? <Check className="h-3 w-3 text-[var(--success)]" /> : <Copy className="h-3 w-3" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13.5px] leading-6 text-[var(--text-primary)]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/**
 * Safe React Markdown & math renderer for lecture notes & reading materials.
 * Supports headings, paragraphs, lists, blockquotes, tables, images, math, and code blocks.
 * Never uses dangerouslySetInnerHTML.
 */
export function MarkdownReader({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      blocks.push(<CodeBlock key={key++} language={lang} code={codeLines.join("\n")} />);
      continue;
    }

    // Display math block $$ ... $$ or \[ ... \]
    if (trimmed.startsWith("$$") || trimmed.startsWith("\\[")) {
      const endMarker = trimmed.startsWith("$$") ? "$$" : "\\]";
      const mathLines: string[] = [];
      if (trimmed.endsWith(endMarker) && trimmed.length > 4) {
        mathLines.push(trimmed.slice(2, -2));
        i += 1;
      } else {
        const first = trimmed.slice(2);
        if (first) mathLines.push(first);
        i += 1;
        while (i < lines.length && !lines[i].trim().endsWith(endMarker)) {
          mathLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) {
          const last = lines[i].trim().slice(0, -2);
          if (last) mathLines.push(last);
          i += 1;
        }
      }
      blocks.push(
        <div
          key={key++}
          className="my-4 overflow-x-auto rounded-xl border border-[var(--primary)]/20 bg-[var(--primary-soft)] px-4 py-3 text-center font-serif text-base font-medium text-[var(--text-primary)]"
        >
          {formatMathText(mathLines.join(" "))}
        </div>
      );
      continue;
    }

    // Markdown Table (| col | col |)
    if (trimmed.startsWith("|") && trimmed.includes("|", 1)) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      const parseRow = (row: string) =>
        row
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((cell) => cell.trim());

      const headers = parseRow(tableLines[0] ?? "");
      const bodyStart =
        tableLines.length > 1 && /^[\s|:-]+$/.test(tableLines[1]) ? 2 : 1;
      const bodyRows = tableLines.slice(bodyStart).map(parseRow);

      blocks.push(
        <div key={key++} className="my-4 overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full min-w-[420px] border-collapse text-left text-sm">
            <thead className="border-b border-[var(--border)] bg-[var(--surface-muted)]/70 text-xs font-bold text-[var(--text-primary)]">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-3.5 py-2.5">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] bg-[var(--surface)] text-[14px] text-[var(--text-secondary)]">
              {bodyRows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {row.map((cell, cIdx) => (
                    <td key={cIdx} className="px-3.5 py-2.5">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-4 rounded-r-xl border-l-4 border-[var(--primary)] bg-[var(--primary-soft)]/60 px-4 py-3 text-[15px] leading-7 text-[var(--text-primary)]"
        >
          {renderInline(quoteLines.join(" "))}
        </blockquote>
      );
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2];
      if (level === 1) {
        blocks.push(
          <h2 key={key++} className="mt-6 mb-2.5 text-xl font-bold tracking-tight text-[var(--text-primary)] first:mt-0">
            {renderInline(text)}
          </h2>
        );
      } else if (level === 2) {
        blocks.push(
          <h3 key={key++} className="mt-5 mb-2 text-lg font-bold text-[var(--text-primary)] first:mt-0">
            {renderInline(text)}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={key++} className="mt-4 mb-1.5 text-base font-semibold text-[var(--text-primary)] first:mt-0">
            {renderInline(text)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="my-3 list-disc space-y-2 pl-6 text-[16px] leading-[1.7] text-[var(--text-secondary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="my-3 list-decimal space-y-2 pl-6 text-[16px] leading-[1.7] text-[var(--text-secondary)]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith("$$") &&
      !lines[i].trim().startsWith("|") &&
      !lines[i].trim().startsWith(">") &&
      !/^(#{1,3}|[-*•]|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={key++} className="my-3 text-[16px] leading-[1.7] text-[var(--text-secondary)]">
        {renderInline(paraLines.join(" "))}
      </p>
    );
  }

  return <div className="acc-markdown">{blocks}</div>;
}
