import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  FilePlus2,
  Loader2,
  MessageSquareText,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiRequest } from '../../lib/api-client.ts';

type CaptionStyle = 'many' | 'promo' | 'feature' | 'short' | 'story';
type CaptionLanguage = 'taglish' | 'tagalog' | 'english';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface AdminCaptionChatProps {
  siteName?: string;
  onUseForNotice: (suggestedTitle: string, suggestedBody: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const STYLE_OPTIONS: Array<{ id: CaptionStyle; label: string }> = [
  { id: 'many', label: 'Many Captions' },
  { id: 'promo', label: 'Promo / Sale' },
  { id: 'feature', label: 'New Features' },
  { id: 'short', label: 'Short / Reels' },
  { id: 'story', label: 'App Notice' },
];

const LANGUAGE_OPTIONS: Array<{ id: CaptionLanguage; label: string }> = [
  { id: 'taglish', label: 'Taglish' },
  { id: 'tagalog', label: 'Tagalog' },
  { id: 'english', label: 'English' },
];

const QUICK_PROMPTS: Array<{ label: string; style: CaptionStyle; prompt: string }> = [
  {
    label: 'New Features (Maraming Caption)',
    style: 'many',
    prompt:
      'Gumawa ng maraming Facebook caption tungkol sa mga bagong features ng app namin: instant zero-uninstall updates (1-100%), animated Christmas at Spider-Man themes, ₱1 flash sale mode, at mabilis na boosting orders.',
  },
  {
    label: '₱1 Flash Sale Promo',
    style: 'promo',
    prompt:
      'Gumawa ng maraming nakaka-hype na promo caption para sa ₱1 flash sale namin sa lahat ng boosting services (100 min/max qty, limited time lang).',
  },
  {
    label: 'Christmas & Spider-Man Theme',
    style: 'feature',
    prompt:
      'Gumawa ng captions para ipost ang bagong animated Christmas theme (snowfall & garland lights) at Spider-Man theme (corner webs & spider animation) sa dashboard ng app.',
  },
  {
    label: 'No Monthly Fee APK Sale (₱500)',
    style: 'many',
    prompt:
      'Bigyan ako ng maraming ready-to-post caption para ibenta ang APK app namin for ₱500 one-time payment lang, walang monthly fee, APK only, rush at mura, kumpleto na ang features.',
  },
  {
    label: 'New Service Added',
    style: 'short',
    prompt:
      'Gumawa ng short at punchy captions para sa bagong added boosting services sa Facebook, TikTok, Instagram, at YouTube.',
  },
  {
    label: 'Maintenance / Update Notice',
    style: 'story',
    prompt:
      'Gumawa ng malinaw at polite na app notice para sa mabilis na system update—walang kailangang i-uninstall, may 1-100% update progress lang pagbukas ng app.',
  },
];

function extractSuggestedTitle(text: string): string {
  const firstLine = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) return 'Panel Update';
  const cleaned = firstLine
    .replace(/^caption\s*\d+\s*[:.-]\s*/i, '')
    .replace(/^#+\s*/, '')
    .trim();
  return cleaned.slice(0, 72) || 'Panel Update';
}

export function AdminCaptionChat({
  siteName = 'CHOCOPH',
  onUseForNotice,
  onNotify,
}: AdminCaptionChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [style, setStyle] = useState<CaptionStyle>('many');
  const [language, setLanguage] = useState<CaptionLanguage>('taglish');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (messages.length > 0 || loading) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [messages.length, loading]);

  async function sendPrompt(rawPrompt: string, overrideStyle?: CaptionStyle) {
    const text = rawPrompt.trim();
    if (!text || loading) return;

    const chosenStyle = overrideStyle ?? style;
    if (overrideStyle) {
      setStyle(overrideStyle);
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'user',
      text,
    };

    const nextHistory = [...messages, userMsg].slice(-20);
    setMessages(nextHistory);
    setInput('');
    setErrorMsg(null);
    setLoading(true);

    try {
      const res = await apiRequest<{ reply: string }>('/api/admin/ai-captions', {
        method: 'POST',
        body: JSON.stringify({
          siteName,
          style: chosenStyle,
          language,
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
        }),
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role: 'assistant',
        text: res.reply,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate captions right now.';
      setErrorMsg(message);
      onNotify(message, true);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendPrompt(input);
  }

  async function handleCopy(msg: ChatMessage) {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      onNotify('Caption copied to clipboard.');
      setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev));
      }, 2000);
    } catch {
      onNotify('Unable to copy automatically. Please select and copy the text.', true);
    }
  }

  function handleUseNotice(msg: ChatMessage) {
    const title = extractSuggestedTitle(msg.text);
    onUseForNotice(title, msg.text);
    onNotify('Copied into the announcement form below. Edit if needed, then click Publish.');
  }

  function handleClear() {
    setMessages([]);
    setErrorMsg(null);
  }

  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4 bg-slate-50/70 dark:bg-slate-950/40">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              AI Caption & Post Chat
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Chat for ready-to-post {siteName} captions, new features, promos, and notices.
            </p>
          </div>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={handleClear}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Chat</span>
          </button>
        )}
      </div>

      <div className="p-5 space-y-4">
        {/* Style & Language controls */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {STYLE_OPTIONS.map((opt) => {
              const active = style === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyle(opt.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-blue-400'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {LANGUAGE_OPTIONS.map((lang) => {
              const active = language === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  onClick={() => setLanguage(lang.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:border-slate-400'
                  }`}
                >
                  {lang.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick-tap starter prompts */}
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              disabled={loading}
              onClick={() => void sendPrompt(chip.prompt, chip.style)}
              className="rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 px-2.5 py-1.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors disabled:opacity-50"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Chat transcript */}
        <div className="max-h-[420px] min-h-[160px] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-3">
          {messages.length === 0 && !loading ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <MessageSquareText className="h-7 w-7 text-slate-400 mb-2" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Ready to write captions for {siteName}
              </p>
              <p className="mt-1 max-w-md text-[11px] text-slate-500 dark:text-slate-400">
                Tap a quick prompt above or type what you want to post—like new features, flash sale,
                Christmas theme, or custom promo offers.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[92%] sm:max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-xs'
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.text}</p>
                  {msg.role === 'assistant' && (
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/80 dark:border-slate-800 pt-2">
                      <button
                        type="button"
                        onClick={() => void handleCopy(msg)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedId === msg.id ? (
                          <>
                            <Check className="h-3 w-3 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUseNotice(msg)}
                        className="inline-flex items-center gap-1 rounded-md bg-blue-600/10 dark:bg-blue-500/20 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 dark:hover:bg-blue-500/30"
                      >
                        <FilePlus2 className="h-3 w-3" />
                        <span>Use as Notice</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                <span>Writing captions...</span>
              </div>
            </div>
          )}

          <div ref={endRef} />
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="rounded-lg border border-rose-300/70 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {/* Composer */}
        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(input);
              }
            }}
            placeholder="Halimbawa: Gumawa ng 10 caption para sa bagong TikTok followers promo..."
            className="flex-1 resize-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-[54px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </section>
  );
}
