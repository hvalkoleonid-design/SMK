"use client";

import dynamic from "next/dynamic";
import type { CodeLanguage } from "@/lib/types";

// Monaco тяжёлый и работает только в браузере, поэтому загружаем его динамически.
const MonacoEditor = dynamic(() => import("@monaco-editor/react").then((module) => module.default), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-slate-950 text-sm text-slate-400">Загрузка редактора…</div>
  ),
});

const MONACO_LANGUAGE: Record<CodeLanguage, string> = {
  python: "python",
  cpp: "cpp",
  javascript: "javascript",
};

interface CodeEditorProps {
  language: CodeLanguage;
  value: string;
  onChange: (value: string) => void;
  height?: number;
}

export function CodeEditor({ language, value, onChange, height = 480 }: CodeEditorProps) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800" style={{ height }}>
      <MonacoEditor
        height="100%"
        language={MONACO_LANGUAGE[language]}
        value={value}
        theme="vs-dark"
        onChange={(next) => onChange(next ?? "")}
        options={{
          minimap: { enabled: false },
          fontSize: 14,
          scrollBeyondLastLine: false,
          wordWrap: "on",
          automaticLayout: true,
          tabSize: language === "javascript" ? 2 : 4,
          insertSpaces: true,
          padding: { top: 12 },
        }}
      />
    </div>
  );
}
