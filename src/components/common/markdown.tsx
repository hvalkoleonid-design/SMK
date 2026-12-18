import type { ReactNode } from "react";

/** Инлайн-разметка: **жирный** и `код`. Текст экранируется React, HTML не вставляется. */
function renderInline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, index) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
      return (
        <code key={index} className="rounded bg-slate-100 px-1 font-mono text-[0.9em]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

/** Минимальный рендер Markdown для лекций: заголовки, списки, абзацы. */
export function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) return;
    blocks.push(
      <p key={`p-${blocks.length}`} className="leading-relaxed">
        {renderInline(paragraph.join(" "))}
      </p>,
    );
    paragraph = [];
  };

  const flushList = () => {
    if (items.length === 0) return;
    blocks.push(
      <ul key={`u-${blocks.length}`} className="list-disc space-y-1 pl-6">
        {items.map((item, index) => (
          <li key={index}>{renderInline(item)}</li>
        ))}
      </ul>,
    );
    items = [];
  };

  for (const raw of source.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);

    if (heading) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      const content = renderInline(heading[2]);
      const key = `h-${blocks.length}`;
      if (level === 1) blocks.push(<h2 key={key} className="text-xl font-semibold text-slate-950">{content}</h2>);
      else if (level === 2) blocks.push(<h3 key={key} className="text-lg font-semibold text-slate-900">{content}</h3>);
      else blocks.push(<h4 key={key} className="font-semibold text-slate-900">{content}</h4>);
    } else if (bullet) {
      flushParagraph();
      items.push(bullet[1]);
    } else if (line.trim() === "") {
      flushParagraph();
      flushList();
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();

  return <div className="space-y-3 text-sm text-slate-800">{blocks}</div>;
}
