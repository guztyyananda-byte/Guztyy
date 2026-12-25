import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Loader2, SendHorizontal, ShieldCheck, Sparkles, Trash2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { AiMessageDTO } from '../types/chat';

interface AiAssistantModalProps {
  activeRoomId: number | null;
  activeRoomName?: string;
  onClose: () => void;
  onConsentChanged?: (consent: boolean) => void;
}

export function AiAssistantModal({
  activeRoomId,
  activeRoomName,
  onClose,
  onConsentChanged,
}: AiAssistantModalProps) {
  const [consent, setConsent] = useState<boolean | null>(null);
  const [messages, setMessages] = useState<AiMessageDTO[]>([]);
  const [prompt, setPrompt] = useState('');
  const [sending, setSending] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await authFetch('/api/ai/history');
        const data = (await res.json()) as { consent?: boolean; messages?: AiMessageDTO[] };
        if (res.ok) {
          setConsent(Boolean(data.consent));
          setMessages(data.messages ?? []);
        }
      } catch {
        setError('Gagal memuat status Asisten AI.');
      }
    };
    void load();
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleEnableConsent = async () => {
    setError(null);
    const res = await authFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify({ aiConsent: true }),
    });
    if (res.ok) {
      setConsent(true);
      onConsentChanged?.(true);
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const clean = prompt.trim();
    if (!clean || sending) return;
    setSending(true);
    setError(null);
    setPrompt('');
    try {
      const res = await authFetch('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ prompt: clean }),
      });
      const data = (await res.json()) as {
        userMessage?: AiMessageDTO;
        assistantMessage?: AiMessageDTO;
        error?: string;
      };
      if (!res.ok || !data.assistantMessage) {
        setError(data.error || 'Gagal mendapatkan balasan dari Asisten AI.');
        return;
      }
      setMessages((prev) => [
        ...prev,
        ...(data.userMessage ? [data.userMessage] : []),
        data.assistantMessage!,
      ]);
    } catch {
      setError('Tidak dapat terhubung ke layanan Asisten AI.');
    } finally {
      setSending(false);
    }
  };

  const handleSummarizeRoom = async () => {
    if (!activeRoomId || summarizing) return;
    setSummarizing(true);
    setError(null);
    try {
      const res = await authFetch('/api/ai/summarize', {
        method: 'POST',
        body: JSON.stringify({ roomId: activeRoomId }),
      });
      const data = (await res.json()) as { summary?: string; error?: string };
      if (!res.ok || !data.summary) {
        setError(data.error || 'Gagal merangkum percakapan.');
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: -Date.now(),
          role: 'assistant',
          content: `Ringkasan "${activeRoomName || 'Ruang Aktif'}":\n\n${data.summary}`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setError('Gagal merangkum percakapan.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleClear = async () => {
    await authFetch('/api/ai/history', { method: 'DELETE' });
    setMessages([]);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl animate-drawer-in">
      <div className="flex h-16 items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Asisten AI</h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Opsional · Berbasis persetujuan Anda</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {consent && messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleClear()}
              title="Hapus riwayat"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-red-600 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup Asisten AI"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {consent === null ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-500 gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Memuat...
        </div>
      ) : !consent ? (
        <div className="flex flex-1 flex-col items-center justify-center p-6 text-center space-y-4">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div className="space-y-2 max-w-xs">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white">
              Privasi Anda Diutamakan
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Obrol tidak pernah mengirim isi obrolan pribadi Anda ke AI tanpa izin. Aktifkan fitur ini hanya jika Anda ingin meminta bantuan menulis, menerjemahkan, atau merangkum ruang secara eksplisit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleEnableConsent()}
            className="h-10 rounded-xl bg-teal-700 px-5 text-sm font-medium text-white hover:bg-teal-800 cursor-pointer"
          >
            Aktifkan Asisten AI
          </button>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto chat-scrollbar p-4 space-y-3">
            {messages.length === 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                <p className="font-semibold text-slate-900 dark:text-white">Yang bisa dibantu:</p>
                <p>• Susun balasan pesan yang sopan atau ringkas</p>
                <p>• Terjemahkan pesan ke bahasa lain</p>
                <p>• Rangkum percakapan ruang yang Anda pilih secara eksplisit</p>
                {activeRoomId && (
                  <button
                    type="button"
                    disabled={summarizing}
                    onClick={() => void handleSummarizeRoom()}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                  >
                    {summarizing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    Rangkum "{activeRoomName || 'Ruang Ini'}"
                  </button>
                )}
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-teal-700 text-white rounded-tr-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-tl-sm'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))}

            {sending && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-100 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Menyiapkan jawaban...
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {error && (
            <div className="mx-3 mb-2 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/60 px-3 py-2 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {activeRoomId && messages.length > 0 && (
            <div className="px-3 pb-1 flex justify-start">
              <button
                type="button"
                disabled={summarizing}
                onClick={() => void handleSummarizeRoom()}
                className="inline-flex items-center gap-1 rounded-full border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 px-3 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-300 hover:opacity-85 cursor-pointer"
              >
                {summarizing ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                Rangkum {activeRoomName || 'Ruang Aktif'}
              </button>
            </div>
          )}

          <form onSubmit={(e) => void handleSend(e)} className="border-t border-slate-200 dark:border-slate-800 p-3 flex items-center gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tanyakan sesuatu..."
              className="flex-1 h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!prompt.trim() || sending}
              aria-label="Kirim pertanyaan ke AI"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </form>
        </>
      )}
    </div>
  );
}
