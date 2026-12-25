import { useState, type FormEvent } from 'react';
import { BarChart3, CalendarDays, Check, MapPin, Plus, Trash2, X } from 'lucide-react';
import type { GroupEventDTO, PollDTO } from '../types/chat';

export function PollCard({
  poll,
  isMine,
  onVote,
}: {
  poll: PollDTO;
  isMine: boolean;
  onVote: (pollId: number, optionId: number) => void;
}) {
  return (
    <div className="min-w-[230px] max-w-[300px] space-y-2.5">
      <div className="flex items-start gap-2">
        <BarChart3 className={`h-4 w-4 mt-0.5 shrink-0 ${isMine ? 'text-teal-100' : 'text-teal-700 dark:text-teal-400'}`} />
        <div>
          <div className="text-sm font-semibold leading-snug">{poll.question}</div>
          <div className={`text-[10px] mt-0.5 ${isMine ? 'text-teal-100/80' : 'text-slate-500 dark:text-slate-400'}`}>
            {poll.allowMultiple ? 'Pilih satu atau lebih' : 'Pilih salah satu'} · {poll.totalVotes} suara
          </div>
        </div>
      </div>
      <div className="space-y-1.5">
        {poll.options.map((opt) => {
          const pct = poll.totalVotes > 0 ? Math.round((opt.voteCount / poll.totalVotes) * 100) : 0;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onVote(poll.id, opt.id)}
              className={`relative w-full overflow-hidden rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                isMine
                  ? opt.votedByMe
                    ? 'border-white/70 bg-teal-800/70 text-white'
                    : 'border-white/25 bg-teal-800/35 text-white hover:bg-teal-800/55'
                  : opt.votedByMe
                    ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-100'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-200 hover:border-teal-500'
              }`}
            >
              <div
                className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                  isMine ? 'bg-white/20' : 'bg-teal-500/15 dark:bg-teal-400/20'
                }`}
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-medium truncate">
                  {opt.votedByMe && <Check className="h-3.5 w-3.5 shrink-0" />}
                  <span className="truncate">{opt.label}</span>
                </span>
                <span className="font-mono tabular-nums text-[11px] opacity-85 shrink-0">
                  {opt.voteCount}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function EventCard({
  event,
  isMine,
  onRsvp,
}: {
  event: GroupEventDTO;
  isMine: boolean;
  onRsvp: (eventId: number, status: 'going' | 'maybe' | 'declined') => void;
}) {
  const goingCount = event.rsvps.filter((r) => r.status === 'going').length;
  const dateLabel = new Date(event.eventAt).toLocaleString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="min-w-[235px] max-w-[300px] space-y-2.5">
      <div className="flex items-start gap-2.5">
        <span
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            isMine ? 'bg-white/15 text-white' : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400'
          }`}
        >
          <CalendarDays className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0">
          <div className="text-sm font-semibold leading-snug">{event.title}</div>
          <div className={`text-[11px] font-medium mt-0.5 ${isMine ? 'text-teal-100' : 'text-teal-700 dark:text-teal-400'}`}>
            {dateLabel}
          </div>
          {event.location && (
            <div className={`flex items-center gap-1 text-[11px] mt-0.5 opacity-85`}>
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="truncate">{event.location}</span>
            </div>
          )}
        </div>
      </div>

      {event.description && (
        <p className="text-xs opacity-90 leading-relaxed">{event.description}</p>
      )}

      <div className={`text-[10px] ${isMine ? 'text-teal-100/80' : 'text-slate-500 dark:text-slate-400'}`}>
        {goingCount} orang hadir
      </div>

      <div className="grid grid-cols-3 gap-1">
        {(
          [
            { key: 'going', label: 'Hadir' },
            { key: 'maybe', label: 'Mungkin' },
            { key: 'declined', label: 'Tidak' },
          ] as const
        ).map((item) => {
          const active = event.myStatus === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onRsvp(event.id, item.key)}
              className={`rounded-lg py-1.5 text-[11px] font-medium border transition-colors cursor-pointer ${
                isMine
                  ? active
                    ? 'bg-white text-teal-800 border-white'
                    : 'bg-teal-800/40 text-white border-white/25 hover:bg-teal-800/65'
                  : active
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-teal-500'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CreatePollModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (payload: { question: string; options: string[]; allowMultiple: boolean }) => Promise<void>;
}) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 2 || cleanOpts.length < 2) return;
    setSaving(true);
    try {
      await onSubmit({ question: question.trim(), options: cleanOpts, allowMultiple });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-fade-in">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4 animate-modal-in"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Buat Polling</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Pertanyaan</label>
          <input
            required
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Contoh: Makan siang bareng di mana?"
            className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">Pilihan Jawaban</label>
          {options.map((opt, idx) => (
            <div key={idx} className="flex items-center gap-2">
              <input
                value={opt}
                onChange={(e) => {
                  const next = [...options];
                  next[idx] = e.target.value;
                  setOptions(next);
                }}
                placeholder={`Opsi ${idx + 1}`}
                className="flex-1 h-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
              />
              {options.length > 2 && (
                <button
                  type="button"
                  onClick={() => setOptions(options.filter((_, i) => i !== idx))}
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && (
            <button
              type="button"
              onClick={() => setOptions([...options, ''])}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Tambah opsi
            </button>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={allowMultiple}
            onChange={(e) => setAllowMultiple(e.target.checked)}
            className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
          />
          Izinkan memilih lebih dari satu jawaban
        </label>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || question.trim().length < 2 || options.filter((o) => o.trim()).length < 2}
            className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Mengirim...' : 'Kirim Polling'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function CreateEventModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (payload: { title: string; description: string; location: string; eventAt: string }) => Promise<void>;
}) {
  const defaultDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [eventAt, setEventAt] = useState(defaultDate);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2 || !eventAt) return;
    setSaving(true);
    try {
      await onSubmit({
        title: title.trim(),
        description: description.trim(),
        location: location.trim(),
        eventAt: new Date(eventAt).toISOString(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-fade-in">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3.5 animate-modal-in"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Buat Acara Grup</h2>
          <button type="button" onClick={onClose} aria-label="Tutup" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Judul Acara</label>
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Contoh: Ngopi Santai Akhir Pekan"
            className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Waktu & Tanggal</label>
          <input
            required
            type="datetime-local"
            value={eventAt}
            onChange={(e) => setEventAt(e.target.value)}
            className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Lokasi (opsional)</label>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Contoh: Kafe Sudut Kota / Tautan panggilan"
            className="w-full h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Catatan (opsional)</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Detail tambahan untuk peserta..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-teal-700 focus:outline-none resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            Batal
          </button>
          <button
            type="submit"
            disabled={saving || title.trim().length < 2}
            className="h-9 rounded-lg bg-teal-700 px-4 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Buat Acara'}
          </button>
        </div>
      </form>
    </div>
  );
}
