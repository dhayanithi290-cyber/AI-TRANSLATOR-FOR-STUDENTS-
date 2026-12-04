import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Mic, Square, Volume2, ArrowLeftRight, Trash2, Download, Copy, FileDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { translateText } from "@/lib/translate.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Duet — Two-way Voice Translator" },
      { name: "description", content: "Talk naturally across languages: each person speaks, Duet translates aloud." },
      { property: "og:title", content: "Duet — Two-way Voice Translator" },
      { property: "og:description", content: "Talk naturally across languages: each person speaks, Duet translates aloud." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const LANGS = [
  { name: "English", code: "en-US" }, { name: "Tamil", code: "ta-IN" }, { name: "Hindi", code: "hi-IN" },
  { name: "Telugu", code: "te-IN" }, { name: "Malayalam", code: "ml-IN" }, { name: "Kannada", code: "kn-IN" },
  { name: "Spanish", code: "es-ES" }, { name: "French", code: "fr-FR" }, { name: "German", code: "de-DE" },
  { name: "Japanese", code: "ja-JP" }, { name: "Chinese", code: "zh-CN" }, { name: "Arabic", code: "ar-SA" },
  { name: "Korean", code: "ko-KR" }, { name: "Russian", code: "ru-RU" }, { name: "Portuguese", code: "pt-BR" },
];
type Side = "a" | "b";
type Msg = { id: number; side: Side; original: string; translated: string; from: string; to: string; time: string };

function speak(text: string, code: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = code;
  const v = window.speechSynthesis.getVoices().find((x) => x.lang.startsWith((code.split("-")[0] ?? code)));
  if (v) u.voice = v;
  window.speechSynthesis.speak(u);
}

function Index() {
  const [langA, setLangA] = useState("en-US");
  const [langB, setLangB] = useState("ta-IN");
  const [active, setActive] = useState<Side | null>(null);
  const [interim, setInterim] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [supported, setSupported] = useState(true);
  const recRef = useRef<any>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [stamp, setStamp] = useState("");
  const [askPdf, setAskPdf] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setSupported(!!SR);
    window.speechSynthesis?.getVoices();
  }, []);
  useEffect(() => {
    // Some browsers return a Promise from scrolling; it is not a React cleanup.
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, interim]);
  useEffect(() => { setStamp(new Date().toLocaleString([], { dateStyle: "full", timeStyle: "short" })); }, []);
  useEffect(() => { if (msgs.length) setAskPdf(true); }, [msgs.length]);

  const nameOf = (c: string) => LANGS.find((l) => l.code === c)?.name ?? c;

  async function handle(side: Side, text: string) {
    const from = side === "a" ? langA : langB;
    const to = side === "a" ? langB : langA;
    setBusy(true); setError("");
    try {
      const r = await translateText({ data: { text, from: nameOf(from), to: nameOf(to) } });
      if (!r.ok) { setError(r.error); return; }
      setMsgs((m) => [...m, { id: Date.now(), side, original: text, translated: r.text, from: nameOf(from), to: nameOf(to), time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }]);
      speak(r.text, to);
    } catch { setError("Couldn't reach the translator. Try again."); }
    finally { setBusy(false); }
  }

  function start(side: Side) {
    if (active) { recRef.current?.stop(); return; }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) return;
    const rec = new SR();
    rec.lang = side === "a" ? langA : langB;
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = "";
    rec.onresult = (e: any) => {
      let t = "";
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      if (e.results[e.results.length - 1].isFinal) finalText = t;
      setInterim(t);
    };
    rec.onerror = (e: any) => setError(e.error === "not-allowed" ? "Microphone access was blocked." : `Mic error: ${e.error}`);
    rec.onend = () => {
      setActive(null); setInterim("");
      if (finalText.trim()) handle(side, finalText.trim());
    };
    recRef.current = rec;
    setActive(side); setError("");
    rec.start();
  }

  const transcriptText = () =>
    msgs.map((m) => `[${m.time}] ${m.side === "a" ? "Teacher" : "Student"} (${m.from}): ${m.original}\n→ ${m.to}: ${m.translated}`).join("\n\n");
  function download() {
    const blob = new Blob([transcriptText()], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = "duet-transcript.txt"; a.click();
    URL.revokeObjectURL(a.href);
  }

  function savePdf() {
    setAskPdf(false);
    window.setTimeout(() => window.print(), 60);
  }

  // Build the .pdf file in the browser from the same sheet the print window uses.
  async function savePdfFile() {
    if (!msgs.length) return;
    setPdfBusy(true); setError("");
    const sheet = document.getElementById("print-sheet");
    try {
      if (!sheet) throw new Error("Transcript sheet is missing");
      sheet.classList.add("ps-capture");
      await document.fonts?.ready;
      const { default: html2canvas } = await import("html2canvas-pro");
      const canvas = await html2canvas(sheet, { scale: 2, backgroundColor: "#ffffff", logging: false });
      const { jsPDF } = await import("jspdf");
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const pageW = 210, pageH = 297;
      const imgH = (canvas.height * pageW) / canvas.width;
      const img = canvas.toDataURL("image/jpeg", 0.95);
      let top = 0;
      pdf.addImage(img, "JPEG", 0, top, pageW, imgH);
      top -= pageH;
      while (top > -imgH) {
        pdf.addPage();
        pdf.addImage(img, "JPEG", 0, top, pageW, imgH);
        top -= pageH;
      }
      pdf.save("duet-transcript.pdf");
    } catch {
      setError("Couldn't create the PDF file. Please try again.");
    } finally {
      sheet?.classList.remove("ps-capture");
      setPdfBusy(false);
    }
  }

  return (
    <>
    <main className="screen-only mx-auto max-w-5xl px-4 py-8 md:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
        <div><p className="mb-1 text-sm font-medium text-primary">Duet</p><h1 className="font-display text-3xl font-bold">Two-Way Voice Bridge</h1></div>
        <span className="text-sm text-muted-foreground">Teacher ↔ Student</span>
      </header>

      {!supported && <p className="mb-4 rounded-md bg-destructive/10 p-3 text-sm">Voice input needs Chrome or Edge. Please switch browsers.</p>}

      <section aria-label="Two-Way Voice Bridge" className="border-y border-secondary/30 bg-secondary/10 p-5 md:p-8">
        <div className="mx-auto max-w-xl">
          <div className="flex items-center justify-between gap-2"><h2 className="font-display text-xl font-bold">Teacher ↔ Student</h2>
            <Button variant="ghost" size="icon" title="Swap languages" aria-label="Swap languages" disabled={!!active} onClick={() => { setLangA(langB); setLangB(langA); }}><ArrowLeftRight /></Button>
          </div>
          <div className="mt-5 grid gap-3">
            <label className="flex items-center justify-between gap-3 text-sm font-medium">Teacher Language
              <select aria-label="Teacher Language" value={langA} disabled={!!active} onChange={(e) => setLangA(e.target.value)} className="h-10 w-36 rounded-md border border-input bg-card px-2">{LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
            </label>
            <label className="flex items-center justify-between gap-3 text-sm font-medium">Student Language
              <select aria-label="Student Language" value={langB} disabled={!!active} onChange={(e) => setLangB(e.target.value)} className="h-10 w-36 rounded-md border border-input bg-card px-2">{LANGS.map(l => <option key={l.code} value={l.code}>{l.name}</option>)}</select>
            </label>
          </div>
          <div className="mt-4 grid gap-3">
            <Button variant="secondary" className="h-11" onClick={() => start("a")} disabled={!supported || busy || !!active}><Mic />Start Teacher Voice</Button>
            <Button variant="outline" className="h-11" onClick={() => start("b")} disabled={!supported || busy || !!active}><Mic />Start Student Reply</Button>
            <Button variant="outline" className="h-11" onClick={() => recRef.current?.stop()} disabled={!active}><Square />Stop Recording</Button>
          </div>
          <p className="mt-5 min-h-6 text-center text-sm font-medium" role="status">{active ? `${active === "a" ? "Teacher" : "Student"} is speaking…` : busy ? "Translating captured speech…" : "Ready to capture speech"}</p>
        </div>
      </section>

      <section className="mt-8 border-t border-border py-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-xl">Conversation</h2>
          {msgs.length > 0 && <Button variant="ghost" onClick={() => setMsgs([])} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><Trash2 className="h-4 w-4" />Clear</Button>}
        </div>
        <div className="flex max-h-[45vh] flex-col gap-3 overflow-y-auto pr-1">
          {msgs.length === 0 && !interim && <p className="py-10 text-center text-muted-foreground">Tap a microphone and start talking.</p>}
          {msgs.map((m) => {
            const to = m.side === "a" ? langB : langA;
            return (
              <div key={m.id} className={`max-w-[90%] rounded-lg p-4 ${m.side === "a" ? "self-start rounded-tl-sm bg-primary/15 border border-primary/30" : "self-end rounded-tr-sm bg-secondary/15 border border-secondary/30"}`}>
                <p className="text-sm text-muted-foreground">{m.original}</p>
                <div className="mt-1 flex items-start gap-2">
                  <p className="text-lg font-medium">{m.translated}</p>
                  <Button variant="ghost" onClick={() => speak(m.translated, to)} aria-label="Play again" className="mt-1 text-muted-foreground hover:text-foreground"><Volume2 className="h-4 w-4" /></Button>
                </div>
              </div>
            );
          })}
          {interim && <p className={`italic text-muted-foreground ${active === "b" ? "self-end" : "self-start"}`}>{interim}…</p>}
          {busy && <p className="self-center text-sm text-muted-foreground animate-pulse">Translating…</p>}
          {error && <p className="self-center text-sm text-destructive">{error}</p>}
          <div ref={endRef} />
        </div>
      </section>

      <section className="mt-2 border-t border-border py-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl">Full Transcript</h2>
          <div className="flex gap-2">
            <Button variant="ghost" disabled={!msgs.length} onClick={() => navigator.clipboard.writeText(transcriptText())} className="flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted"><Copy className="h-4 w-4" />Copy</Button>
            <Button variant="ghost" disabled={!msgs.length} onClick={download} className="flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted"><Download className="h-4 w-4" />Text file</Button>
            <Button variant="ghost" disabled={!msgs.length || pdfBusy} onClick={savePdfFile} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"><FileDown className="h-4 w-4" />{pdfBusy ? "Preparing PDF…" : "Download PDF"}</Button>
            <Button variant="ghost" disabled={!msgs.length} onClick={savePdf} className="flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted"><Printer className="h-4 w-4" />Print</Button>
          </div>
        </div>
        {msgs.length === 0 ? (
          <p className="py-6 text-center text-muted-foreground">Your spoken words and their translations will be listed here.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted-foreground">
                <tr className="border-b border-border"><th className="py-2 pr-3">Time</th><th className="py-2 pr-3">Speaker</th><th className="py-2 pr-3">Spoken</th><th className="py-2">Translated</th></tr>
              </thead>
              <tbody>
                {msgs.map((m) => (
                  <tr key={m.id} className="border-b border-border/50 align-top">
                    <td className="py-3 pr-3 text-muted-foreground">{m.time}</td>
                    <td className={`py-3 pr-3 font-medium ${m.side === "a" ? "text-primary" : "text-secondary"}`}>{m.side === "a" ? "Teacher" : "Student"}</td>
                    <td className="py-3 pr-3"><span className="block text-xs text-muted-foreground">{m.from}</span>{m.original}</td>
                    <td className="py-3"><span className="block text-xs text-muted-foreground">{m.to}</span>{m.translated}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {msgs.length > 0 && askPdf && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-primary/40 bg-primary/10 p-4">
            <div>
              <p className="font-display text-lg">That's the end of the transcript.</p>
              <p className="text-sm text-muted-foreground">Want to keep it? Save the whole conversation as a PDF file.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setAskPdf(false)} className="rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted">Not now</Button>
              <Button variant="ghost" disabled={pdfBusy} onClick={savePdfFile} className="flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm text-primary-foreground hover:opacity-90"><FileDown className="h-4 w-4" />{pdfBusy ? "Preparing PDF…" : "Download PDF"}</Button>
              <Button variant="ghost" onClick={savePdf} className="flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted"><Printer className="h-4 w-4" />Print</Button>
            </div>
          </div>
        )}
      </section>
    </main>

    <div id="print-sheet" aria-hidden="true">
      <div className="ps-head">
        <h1>Duet — Conversation Transcript</h1>
        <p>{stamp}</p>
      </div>
      <div className="ps-meta">
        <span><b>Teacher:</b> {nameOf(langA)}</span>
        <span><b>Student:</b> {nameOf(langB)}</span>
        <span><b>Turns:</b> {msgs.length}</span>
      </div>
      {msgs.length === 0 ? (
        <p className="ps-empty">No conversation recorded.</p>
      ) : (
        <table>
          <thead>
            <tr><th style={{ width: "12%" }}>Time</th><th style={{ width: "9%" }}>Speaker</th><th style={{ width: "39.5%" }}>Spoken</th><th style={{ width: "39.5%" }}>Translated</th></tr>
          </thead>
          <tbody>
            {msgs.map((m) => (
              <tr key={m.id}>
                <td>{m.time}</td>
                <td className={m.side === "a" ? "ps-a" : "ps-b"}>{m.side === "a" ? "Teacher" : "Student"}</td>
                <td><span className="ps-lang">{m.from}</span>{m.original}</td>
                <td><span className="ps-lang">{m.to}</span>{m.translated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="ps-foot">Saved from Duet — two people, two languages, one conversation.</p>
    </div>
    </>
  );
}
