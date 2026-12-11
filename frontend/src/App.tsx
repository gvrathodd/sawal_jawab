import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { SceneCanvas, SceneMode } from "./components/KnowledgeMatrixScene";
import { TiltCard } from "./components/SpatialHUD";

interface SourceItem {
  n: number;
  source: string;
  page: number;
  url: string;
  snippet: string;
}

interface HealthData {
  provider: string;
  documents: string[];
  web_pages: number;
  web_fetched_at?: string;
  chunks: number;
}

type Message =
  | { id: number; kind: "user"; text: string }
  | { id: number; kind: "thinking" }
  | { id: number; kind: "bot"; refused: boolean; answer: string; sources: SourceItem[] }
  | { id: number; kind: "error"; message: string; question: string };

const DEFAULT_EXAMPLES = [
  "What is the minimum attendance required?",
  "How many credits do I need for a minor?",
  "How often does the North–South campus shuttle run?",
  "What is ISTP?",
];

const WEB_EXAMPLES = [
  "How do I get a bonafide certificate for a passport?",
  "What are the steps after getting an internship offer?",
  "How many credits is CS-304?",
  "When was the Academic Orientation for the 2026 batch?",
];

function prettyName(file: string) {
  return file.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim();
}

function renderInline(
  line: string,
  msgId: number,
  alias: Record<number, number>,
  onOpenSource: (id: number, n: number) => void
) {
  const normalized = line
    .replace(/\[(\d+(?:\s*,\s*\d+)+)\]/g, (_, g: string) =>
      g
        .split(/\s*,\s*/)
        .map((n) => `[${n}]`)
        .join("")
    )
    .replace(/\]\s*,\s*\[/g, "][");

  let lastCite: number | null = null;
  const parts = normalized.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[\d+\])/g);

  return parts.map((part, idx) => {
    if (!part) return null;
    const code = part.match(/^`([^`]+)`$/);
    if (code) {
      lastCite = null;
      return (
        <code
          key={idx}
          className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[0.82em] text-orange-200"
        >
          {code[1]}
        </code>
      );
    }
    const bold = part.match(/^\*\*([^*]+)\*\*$/);
    if (bold) {
      lastCite = null;
      return (
        <strong key={idx} className="font-semibold text-white">
          {bold[1]}
        </strong>
      );
    }
    const ital = part.match(/^\*([^*]+)\*$/);
    if (ital) {
      lastCite = null;
      return <em key={idx}>{ital[1]}</em>;
    }
    const cite = part.match(/^\[(\d+)\]$/);
    if (cite && alias[+cite[1]]) {
      const n = alias[+cite[1]];
      if (n === lastCite) return null;
      lastCite = n;
      return (
        <motion.button
          key={idx}
          type="button"
          whileTap={{ scale: 0.92 }}
          onClick={() => onOpenSource(msgId, n)}
          aria-label={`Show source ${n}`}
          className="mx-0.5 inline-flex h-6 min-w-[24px] items-center justify-center rounded border border-[#F97316]/45 bg-[#F97316]/15 px-1.5 align-baseline font-mono text-[11px] font-medium text-[#F97316] transition-colors hover:bg-[#F97316] hover:text-black"
        >
          {n}
        </motion.button>
      );
    }
    if (cite) return null;
    if (part.trim()) lastCite = null;
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAnswer({
  text,
  msgId,
  alias,
  onOpenSource,
}: {
  text: string;
  msgId: number;
  alias: Record<number, number>;
  onOpenSource: (id: number, n: number) => void;
}) {
  const BULLET = /^\s*([-*•]|\d+[.)])\s+/;
  const NUMBERED = /^\s*\d+[.)]\s+/;
  const blocks = text.split(/\n{2,}/);

  return (
    <div className="space-y-3 text-[15px] leading-relaxed text-zinc-200">
      {blocks.map((block, bIdx) => {
        const lines = block.split("\n").filter((l) => l.trim());
        const nodes: React.ReactNode[] = [];
        let listItems: { text: string; ordered: boolean; sub: boolean }[] = [];
        let paraLines: string[] = [];

        const flushPara = (key: string) => {
          if (!paraLines.length) return;
          nodes.push(
            <p key={key}>
              {paraLines.map((l, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <br />}
                  {renderInline(l, msgId, alias, onOpenSource)}
                </React.Fragment>
              ))}
            </p>
          );
          paraLines = [];
        };
        const flushList = (key: string) => {
          if (!listItems.length) return;
          const ordered = listItems[0].ordered;
          const Tag = ordered ? "ol" : "ul";
          nodes.push(
            <Tag
              key={key}
              className={`space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-[#F97316]`}
            >
              {listItems.map((it, i) => (
                <li key={i} className={it.sub ? "ml-4" : ""}>
                  {renderInline(it.text, msgId, alias, onOpenSource)}
                </li>
              ))}
            </Tag>
          );
          listItems = [];
        };

        lines.forEach((line, lIdx) => {
          if (BULLET.test(line)) {
            flushPara(`p-${bIdx}-${lIdx}`);
            const ordered = NUMBERED.test(line);
            if (listItems.length && listItems[0].ordered !== ordered) {
              flushList(`l-${bIdx}-${lIdx}`);
            }
            listItems.push({
              text: line.replace(BULLET, ""),
              ordered,
              sub: /^\s{2,}/.test(line),
            });
          } else {
            flushList(`l-${bIdx}-${lIdx}`);
            paraLines.push(line);
          }
        });
        flushPara(`p-${bIdx}-end`);
        flushList(`l-${bIdx}-end`);
        return <React.Fragment key={bIdx}>{nodes}</React.Fragment>;
      })}
    </div>
  );
}

export default function App() {
  const [health, setHealth] = useState<HealthData | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [openSources, setOpenSources] = useState<Record<string, boolean>>({});
  const [flashedSource, setFlashedSource] = useState<string | null>(null);
  const msgCounter = useRef(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthData) => setHealth(d))
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const isWebsiteOnly = health && health.documents.length === 0 && health.web_pages > 0;
  const examples = isWebsiteOnly ? WEB_EXAMPLES : DEFAULT_EXAMPLES;

  const sceneMode: SceneMode = busy ? "querying" : messages.length > 0 ? "results" : "idle";

  function openSource(id: number, n: number) {
    const key = `${id}-${n}`;
    setOpenSources((prev) => ({ ...prev, [key]: true }));
    setFlashedSource(key);
    setTimeout(() => {
      document.getElementById(`src-${key}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 50);
    setTimeout(() => setFlashedSource(null), 1200);
  }

  async function ask(rawQ: string, isRetry = false) {
    const q = rawQ.trim();
    if (!q || busy) return;
    setMobileDrawerOpen(false);
    if (!isRetry) {
      const uid = ++msgCounter.current;
      setMessages((prev) => [...prev, { id: uid, kind: "user", text: q }]);
    }
    const tid = ++msgCounter.current;
    setMessages((prev) => [...prev, { id: tid, kind: "thinking" }]);
    setBusy(true);

    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        throw new Error(data.error || `Request failed (${res.status}).`);
      }
      const aid = ++msgCounter.current;
      setMessages((prev) =>
        prev
          .filter((m) => m.id !== tid)
          .concat({
            id: aid,
            kind: "bot",
            refused: Boolean(data.refused),
            answer: data.answer || "",
            sources: data.sources || [],
          })
      );
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : "Couldn't reach the server.";
      const msg = /Failed to fetch|NetworkError|Load failed/i.test(rawMsg)
        ? "Couldn't reach the server. Is app.py running?"
        : rawMsg;
      const eid = ++msgCounter.current;
      setMessages((prev) =>
        prev.filter((m) => m.id !== tid).concat({ id: eid, kind: "error", message: msg, question: q })
      );
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim() || busy) return;
    const q = question;
    setQuestion("");
    if (textareaRef.current) textareaRef.current.style.height = "auto";
    ask(q);
  }

  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }

  const corpusLabel = health
    ? isWebsiteOnly
      ? `${health.web_pages} UGAC pages`
      : `${health.documents.length} PDFs${health.web_pages ? ` + ${health.web_pages} web` : ""} · ${health.chunks} passages`
    : "Connecting to corpus…";

  return (
    <div className="relative min-h-[100dvh] text-zinc-100">
      <SceneCanvas mode={sceneMode} />

      <div className="relative z-10 mx-auto grid min-h-[100dvh] max-w-[1440px] grid-cols-1 gap-4 px-3 py-3 sm:gap-6 sm:px-6 sm:py-5 lg:grid-cols-12 lg:px-8 lg:py-6">
        {/* Left Spatial Corpus Rail (3 cols on lg, compact collapsible bar on mobile) */}
        <aside className="lg:col-span-3">
          <div className="hud-glass rounded-xl p-3.5 sm:p-5 lg:sticky lg:top-6 lg:flex lg:flex-col lg:gap-5">
            <div className="flex items-center justify-between gap-2 lg:border-b lg:border-white/[0.08] lg:pb-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <img src="/static/logo.svg" alt="" className="h-6 w-6 shrink-0 rounded-sm" />
                <div className="min-w-0">
                  <span className="block truncate font-grotesk text-[15px] font-semibold tracking-tight text-white">
                    Sawal Jawab
                  </span>
                  <span className="block truncate font-mono text-[10px] text-zinc-400 lg:hidden">
                    {corpusLabel}
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen((v) => !v)}
                  aria-expanded={mobileDrawerOpen}
                  className="min-h-[36px] rounded-md border border-white/15 bg-white/[0.04] px-2.5 py-1 font-mono text-[11px] text-zinc-200 lg:hidden"
                >
                  {mobileDrawerOpen ? "Hide index" : "Corpus & samples"}
                </button>
                <a
                  href="https://github.com/NeelMoradiya196/sawal_jawab"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center rounded border border-white/10 px-2.5 py-1 font-mono text-[11px] text-zinc-400 transition-colors hover:border-[#F97316]/60 hover:text-white"
                >
                  GitHub
                </a>
              </div>
            </div>

            <div className={`${mobileDrawerOpen ? "mt-4 flex flex-col gap-4 border-t border-white/[0.08] pt-4" : "hidden"} lg:flex lg:flex-col lg:gap-5`}>
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                    Indexed Corpus
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#F97316] shadow-[0_0_8px_#F97316]" />
                </div>
                <p className="font-mono text-xs text-zinc-200">{corpusLabel}</p>
                {health && (
                  <ul className="mt-2.5 max-h-36 space-y-1 overflow-y-auto pr-1 font-mono text-[11px] text-zinc-400">
                    {health.documents.map((doc) => (
                      <li key={doc} className="truncate">
                        · {prettyName(doc)}
                      </li>
                    ))}
                    {health.web_pages > 0 && (
                      <li className="truncate">· ugac.iitmandi.ac.in ({health.web_pages} pages)</li>
                    )}
                  </ul>
                )}
              </div>

              <div className="border-t border-white/[0.08] pt-4">
                <span className="mb-2.5 block font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                  Sample Queries
                </span>
                <div className="space-y-2">
                  {examples.map((ex, i) => (
                    <TiltCard
                      key={ex}
                      asButton
                      tiltStrength={5}
                      onClick={() => ask(ex)}
                      className="!rounded-lg p-3"
                    >
                      <div className="flex items-baseline gap-2.5 text-left">
                        <span className="font-mono text-[10px] text-[#F97316]">0{i + 1}</span>
                        <span className="text-xs leading-snug text-zinc-200">{ex}</span>
                      </div>
                    </TiltCard>
                  ))}
                </div>
              </div>

              <p className="border-t border-white/[0.08] pt-3 font-mono text-[10px] leading-relaxed text-zinc-500">
                Strict BM25 retrieval. Unsupported queries refuse deterministically.
              </p>
            </div>
          </div>
        </aside>

        {/* Right Spatial Workspace (9 cols) */}
        <div className="flex min-w-0 flex-col lg:col-span-9">
          <main className="flex-1 pb-24 sm:pb-28">
            <AnimatePresence mode="wait">
              {messages.length === 0 ? (
                <motion.section
                  key="empty"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="grid grid-cols-1 items-end gap-5 py-3 sm:min-h-[58vh] sm:gap-8 sm:py-8 md:grid-cols-12"
                >
                  <div className="hud-glass rounded-2xl p-5 sm:p-7 md:col-span-7">
                    <span className="mb-2.5 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F97316] sm:text-[11px]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#F97316]" />
                      IIT MANDI · KNOWLEDGE MATRIX
                    </span>
                    <h1 className="font-display text-4xl leading-[1.04] tracking-tight text-white sm:text-5xl lg:text-6xl">
                      Verified answers from institute records.
                    </h1>
                    <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400">
                      Every factual claim is anchored to retrieved institute PDFs and UGAC pages,
                      with clickable source excerpts and deterministic refusal when evidence is absent.
                    </p>

                    {/* Quick tappable chips visible right away on mobile */}
                    <div className="mt-4 grid grid-cols-1 gap-2 sm:hidden">
                      {examples.slice(0, 3).map((ex, i) => (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => ask(ex)}
                          className="flex min-h-[44px] items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left text-xs text-zinc-200 active:scale-[0.98]"
                        >
                          <span className="font-mono text-[10px] text-[#F97316]">0{i + 1}</span>
                          <span>{ex}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 md:col-span-5">
                    {[
                      ["01 / RETRIEVAL", "BM25 keyword ranking across institute ordinances and crawled UGAC portals."],
                      ["02 / CITATIONS", "Inline numbered marks jump straight to the exact page and verbatim snippet."],
                      ["03 / REFUSAL", "Zero-match queries bypass generation and return an explicit refusal."],
                    ].map(([k, v]) => (
                      <TiltCard key={k} tiltStrength={6} className="p-4">
                        <div className="font-mono text-[10px] tracking-[0.12em] text-[#F97316]">{k}</div>
                        <p className="mt-1 text-xs leading-relaxed text-zinc-300">{v}</p>
                      </TiltCard>
                    ))}
                  </div>
                </motion.section>
              ) : (
                <motion.div
                  key="thread"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="space-y-4 pt-1 sm:space-y-5 sm:pt-2"
                >
                  {messages.map((m) => {
                    if (m.kind === "user") {
                      return (
                        <motion.div
                          key={m.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="flex justify-end"
                        >
                          <div className="hud-glass max-w-[90%] rounded-xl border-t-[#F97316]/50 px-4 py-2.5 text-sm font-medium text-white sm:max-w-2xl sm:px-5 sm:py-3">
                            {m.text}
                          </div>
                        </motion.div>
                      );
                    }

                    if (m.kind === "thinking") {
                      return (
                        <motion.div
                          key={m.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="hud-glass-elevated flex items-center gap-3 rounded-xl px-4 py-3.5 font-mono text-xs text-zinc-300 sm:px-5 sm:py-4"
                        >
                          <span className="h-2 w-2 animate-ping rounded-full bg-[#F97316]" />
                          Traversing knowledge lattice and verifying passages…
                        </motion.div>
                      );
                    }

                    if (m.kind === "error") {
                      return (
                        <motion.div
                          key={m.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          role="alert"
                          className="hud-glass-elevated rounded-xl border-t-red-500/60 p-4 sm:p-5"
                        >
                          <p className="text-sm text-red-300">{m.message}</p>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.96 }}
                            onClick={() => {
                              setMessages((prev) => prev.filter((x) => x.id !== m.id));
                              ask(m.question, true);
                            }}
                            className="mt-3 min-h-[40px] rounded-lg border border-white/15 bg-white/5 px-3.5 py-1.5 font-mono text-xs text-white hover:border-[#F97316]"
                          >
                            Retry query
                          </motion.button>
                        </motion.div>
                      );
                    }

                    if (m.refused) {
                      return (
                        <motion.div
                          key={m.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="hud-glass-elevated rounded-xl border-t-amber-400/50 p-4 sm:p-5"
                        >
                          <div className="mb-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-amber-300">
                            Not in the documents
                          </div>
                          <p className="text-sm text-zinc-200">
                            I couldn&apos;t find this in the campus documents, so I won&apos;t guess. Try
                            rephrasing, or ask the relevant office.
                          </p>
                        </motion.div>
                      );
                    }

                    const alias: Record<number, number> = {};
                    const firstByKey: Record<string, number> = {};
                    const unique: SourceItem[] = [];
                    m.sources.forEach((s) => {
                      const key = s.url || `${s.source}#${s.page}`;
                      if (!firstByKey[key]) {
                        firstByKey[key] = s.n;
                        unique.push(s);
                      }
                      alias[s.n] = firstByKey[key];
                    });

                    return (
                      <motion.article
                        key={m.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="hud-glass-elevated rounded-2xl p-4 sm:p-6"
                      >
                        <FormattedAnswer
                          text={m.answer}
                          msgId={m.id}
                          alias={alias}
                          onOpenSource={openSource}
                        />

                        {unique.length > 0 && (
                          <div className="mt-5 border-t border-white/[0.08] pt-4">
                            <h3 className="mb-2.5 font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                              Cited Sources
                            </h3>
                            <div className="space-y-2">
                              {unique.map((s) => {
                                const key = `${m.id}-${s.n}`;
                                const isOpen = Boolean(openSources[key]);
                                const isFlash = flashedSource === key;
                                return (
                                  <div
                                    key={key}
                                    id={`src-${key}`}
                                    className={`rounded-lg border transition-colors duration-300 ${
                                      isFlash
                                        ? "border-[#F97316]/70 bg-[#F97316]/10"
                                        : "border-white/[0.07] bg-white/[0.02]"
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setOpenSources((prev) => ({ ...prev, [key]: !prev[key] }))
                                      }
                                      className="flex min-h-[44px] w-full items-center gap-2.5 px-3 py-2 text-left text-xs sm:gap-3"
                                    >
                                      <span className="grid h-5 min-w-[20px] shrink-0 place-items-center rounded bg-[#F97316]/15 font-mono text-[11px] font-semibold text-[#F97316]">
                                        {s.n}
                                      </span>
                                      <span className="min-w-0 flex-1 truncate font-medium text-zinc-200">
                                        {s.url ? s.source : prettyName(s.source)}
                                      </span>
                                      <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                                        {s.url ? "UGAC Web" : `p. ${s.page}`}
                                      </span>
                                    </button>
                                    {isOpen && (
                                      <div className="border-t border-white/[0.06] px-3 pb-3 pt-2.5">
                                        <blockquote className="border-l-2 border-[#F97316] pl-3 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
                                          {s.snippet.trim()}
                                          {s.snippet.length >= 400 ? "…" : ""}
                                        </blockquote>
                                        {s.url && /^https:\/\//.test(s.url) && (
                                          <a
                                            href={s.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="mt-2 inline-flex min-h-[36px] items-center font-mono text-[11px] text-[#F97316] hover:underline"
                                          >
                                            Open page on ugac.iitmandi.ac.in ↗
                                          </a>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </motion.article>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={endRef} />
          </main>

          {/* Floating Glass Command Dock */}
          <div className="sticky bottom-2 z-20 mt-auto pb-[env(safe-area-inset-bottom)] sm:bottom-4">
            <form
              onSubmit={handleSubmit}
              className="dock-focus-ring hud-glass-elevated flex items-end gap-2 rounded-2xl p-1.5 pl-3.5 sm:gap-3 sm:p-2 sm:pl-4"
            >
              <span className="pb-2.5 font-mono text-sm text-[#F97316]" aria-hidden="true">
                /
              </span>
              <label htmlFor="q" className="sr-only">
                Your question
              </label>
              <textarea
                ref={textareaRef}
                id="q"
                rows={1}
                maxLength={500}
                value={question}
                onChange={(e) => {
                  setQuestion(e.target.value);
                  autoGrow(e.target);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSubmit(e);
                  }
                }}
                placeholder="Ask a campus question…"
                className="max-h-36 min-h-[44px] flex-1 resize-none border-0 bg-transparent py-2.5 text-base text-white placeholder:text-zinc-500 focus:outline-none sm:text-sm"
              />
              <motion.button
                type="submit"
                disabled={busy || !question.trim()}
                whileTap={{ scale: 0.96 }}
                className="flex h-11 shrink-0 items-center gap-1.5 rounded-xl bg-[#F97316] px-3.5 font-mono text-xs font-semibold text-black transition-opacity disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:px-4"
              >
                <span>Query</span>
                <span aria-hidden="true">→</span>
              </motion.button>
            </form>
            <div className="mt-1.5 hidden justify-between px-2 font-mono text-[10px] text-zinc-500 sm:flex">
              <span>Enter to query · Shift+Enter newline</span>
              <span>Verify cited page before relying on an answer</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
