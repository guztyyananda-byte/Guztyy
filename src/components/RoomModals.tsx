import { useState, type FormEvent } from 'react';
import { Globe, Loader2, Lock, RefreshCw, Trash2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { RoomSummary, UserProfile } from '../types/chat';

interface CreateRoomModalProps {
  onClose: () => void;
  onCreated: (room: RoomSummary) => void;
}

export function CreateRoomModal({ onClose, onCreated }: CreateRoomModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (cleanName.length < 2) {
      setError('Nama ruang minimal 2 karakter.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/rooms', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          description: description.trim(),
          isPrivate,
        }),
      });
      const data = (await res.json()) as { room?: RoomSummary; error?: string };
      if (!res.ok || !data.room) {
        setError(data.error || 'Gagal membuat ruang chat.');
        return;
      }
      onCreated(data.room);
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-room-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-5 py-4">
          <h2 id="create-room-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Buat Ruang Chat Baru
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog buat ruang"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="room-name-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Nama Ruang
            </label>
            <input
              id="room-name-input"
              type="text"
              autoFocus
              maxLength={60}
              placeholder="Contoh: Proyek Nusantara"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <label htmlFor="room-desc-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Deskripsi Singkat <span className="font-normal text-slate-400">(opsional)</span>
            </label>
            <textarea
              id="room-desc-input"
              rows={2}
              maxLength={220}
              placeholder="Topik diskusi atau tujuan ruang ini..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 resize-none"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Visibilitas Ruang
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsPrivate(false)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  !isPrivate
                    ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-medium">Publik</div>
                  <div className="text-[11px] opacity-75">Terbuka untuk semua</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setIsPrivate(true)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  isPrivate
                    ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <div className="font-medium">Privat</div>
                  <div className="text-[11px] opacity-75">Pakai kode undangan</div>
                </div>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Buat Ruang
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface EditRoomModalProps {
  room: RoomSummary;
  onClose: () => void;
  onUpdated: (patch: Partial<RoomSummary> & { id: number }) => void;
  onDeleted: (roomId: number) => void;
}

export function EditRoomModal({ room, onClose, onUpdated, onDeleted }: EditRoomModalProps) {
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description);
  const [isPrivate, setIsPrivate] = useState(room.isPrivate);
  const [inviteCode, setInviteCode] = useState(room.inviteCode ?? '');
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError('Nama ruang minimal 2 karakter.');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const res = await authFetch(`/api/rooms/${room.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          isPrivate,
        }),
      });
      const data = (await res.json()) as { room?: Partial<RoomSummary> & { id: number }; error?: string };
      if (!res.ok || !data.room) {
        setError(data.error || 'Gagal menyimpan perubahan ruang.');
        return;
      }
      onUpdated(data.room);
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetInvite = async () => {
    setError(null);
    setResetting(true);
    try {
      const res = await authFetch(`/api/rooms/${room.id}/reset-invite`, {
        method: 'POST',
      });
      const data = (await res.json()) as { inviteCode?: string; error?: string };
      if (!res.ok || !data.inviteCode) {
        setError(data.error || 'Gagal mereset kode undangan.');
        return;
      }
      setInviteCode(data.inviteCode);
      onUpdated({ id: room.id, inviteCode: data.inviteCode });
    } catch {
      setError('Gagal mereset kode undangan.');
    } finally {
      setResetting(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    setDeleting(true);
    try {
      const res = await authFetch(`/api/rooms/${room.id}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error || 'Gagal menghapus ruang.');
        return;
      }
      onDeleted(room.id);
      onClose();
    } catch {
      setError('Gagal menghapus ruang.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-room-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-5 py-4">
          <h2 id="edit-room-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Kelola Ruang
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog kelola ruang"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="edit-room-name" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Nama Ruang
            </label>
            <input
              id="edit-room-name"
              type="text"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div>
            <label htmlFor="edit-room-desc" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Deskripsi
            </label>
            <textarea
              id="edit-room-desc"
              rows={2}
              maxLength={220}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20 resize-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setIsPrivate(false)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                !isPrivate
                  ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 font-medium'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              Publik
            </button>
            <button
              type="button"
              onClick={() => setIsPrivate(true)}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors cursor-pointer ${
                isPrivate
                  ? 'border-teal-700 bg-teal-50/70 dark:bg-teal-950/50 text-teal-900 dark:text-teal-200 font-medium'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Privat
            </button>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-700 pt-3">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
              Kode Undangan
            </span>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2">
              <span className="font-mono text-sm font-semibold tracking-wider text-slate-900 dark:text-slate-100 tabular-nums">
                {inviteCode || '-'}
              </span>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleResetInvite()}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} aria-hidden="true" />
                Reset Kode
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-700">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hapus Ruang
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete()}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700 cursor-pointer disabled:opacity-60"
                >
                  {deleting ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-lg px-2 py-1.5 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Simpan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

interface JoinRoomModalProps {
  onClose: () => void;
  onJoined: (roomId: number) => void;
}

export function JoinRoomModal({ onClose, onJoined }: JoinRoomModalProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = inviteCode.trim().toUpperCase();
    if (!clean) {
      setError('Masukkan kode undangan ruang.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/rooms/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode: clean }),
      });
      const data = (await res.json()) as { roomId?: number; error?: string };
      if (!res.ok || !data.roomId) {
        setError(data.error || 'Kode undangan tidak ditemukan.');
        return;
      }
      onJoined(data.roomId);
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="join-room-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-5 py-4">
          <h2 id="join-room-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Gabung dengan Kode
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog gabung ruang"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="invite-code-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Kode Undangan Ruang
            </label>
            <input
              id="invite-code-input"
              type="text"
              autoFocus
              maxLength={12}
              placeholder="Contoh: A1B2C3D4"
              value={inviteCode}
              onChange={(e) => {
                setInviteCode(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              className="w-full h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-mono uppercase tracking-widest text-slate-900 dark:text-slate-100 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Gabung
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
}

export function ProfileModal({ user, onClose, onUpdated }: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = displayName.trim();
    if (clean.length < 2) {
      setError('Nama tampilan minimal 2 karakter.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await authFetch('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: clean }),
      });
      const data = (await res.json()) as { user?: UserProfile; error?: string };
      if (!res.ok || !data.user) {
        setError(data.error || 'Gagal menyimpan profil.');
        return;
      }
      onUpdated(data.user);
      onClose();
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200/90 dark:border-slate-700/90 bg-white dark:bg-slate-900 shadow-2xl animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-5 py-4">
          <h2 id="profile-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Edit Profil
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog profil"
            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="profile-name-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
              Nama Tampilan
            </label>
            <input
              id="profile-name-input"
              type="text"
              autoFocus
              maxLength={60}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (error) setError(null);
              }}
              className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-teal-700 focus:outline-none focus:ring-2 focus:ring-teal-700/20"
            />
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div>
              Metode masuk:{' '}
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {user.authProvider === 'phone' ? 'Nomor Telepon (SMS)' : 'Akun Google'}
              </span>
            </div>
            {user.email && (
              <div className="truncate">
                Email: <span className="font-medium text-slate-900 dark:text-slate-100">{user.email}</span>
              </div>
            )}
            {user.phoneNumber && (
              <div className="font-mono tabular-nums">
                Telepon: <span className="font-medium text-slate-900 dark:text-slate-100">{user.phoneNumber}</span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-800 transition-colors disabled:opacity-60 cursor-pointer"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Simpan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
