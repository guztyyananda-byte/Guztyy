import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  BadgeCheck,
  Ban,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import {
  filterAdminUsers,
  formatAdminLastSeen,
  type AdminOverviewStats,
  type AdminStatusDTO,
  type AdminUserDTO,
  type AdminUserDetailDTO,
  type AdminUserFilter,
  type AdminUserRole,
} from '../utils/adminLogic';
import { Avatar } from './Avatar';

interface AdminPortalModalProps {
  open: boolean;
  onClose: () => void;
}

const EMPTY_STATS: AdminOverviewStats = {
  totalUsers: 0,
  onlineUsers: 0,
  adminUsers: 0,
  suspendedUsers: 0,
  totalRooms: 0,
  totalMessages: 0,
};

export function AdminPortalModal({ open, onClose }: AdminPortalModalProps) {
  const { language } = useLanguage();
  const isEn = language === 'en';

  // Admin session token held strictly in React JS memory (never stored in localStorage/sessionStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminUsername, setAdminUsername] = useState<string>('admin');
  const [status, setStatus] = useState<AdminStatusDTO | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  // Auth form state
  const [formUsername, setFormUsername] = useState('admin');
  const [formPassword, setFormPassword] = useState('');
  const [formConfirm, setFormConfirm] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Dashboard state
  const [stats, setStats] = useState<AdminOverviewStats>(EMPTY_STATS);
  const [users, setUsers] = useState<AdminUserDTO[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<AdminUserFilter>('all');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Modals: Edit / Create / Detail / Delete
  const [editingUser, setEditingUser] = useState<AdminUserDTO | null>(null);
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [detailUser, setDetailUser] = useState<AdminUserDetailDTO | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [deletingUser, setDeletingUser] = useState<AdminUserDTO | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit / Create form fields
  const [fDisplayName, setFDisplayName] = useState('');
  const [fUsername, setFUsername] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fPhone, setFPhone] = useState('');
  const [fAbout, setFAbout] = useState('');
  const [fAvatarUrl, setFAvatarUrl] = useState('');
  const [fRole, setFRole] = useState<AdminUserRole>('user');
  const [fVerified, setFVerified] = useState(false);
  const [fSuspended, setFSuspended] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/admin/status');
      const data = (await res.json()) as AdminStatusDTO & { error?: string };
      if (!res.ok) {
        setAuthError(data.error || (isEn ? 'Failed to check admin status.' : 'Gagal memeriksa status admin.'));
        return;
      }
      setStatus(data);
      if (data.usernameHint) setFormUsername(data.usernameHint);
    } catch {
      setAuthError(isEn ? 'Could not reach server.' : 'Tidak dapat terhubung ke server.');
    } finally {
      setStatusLoading(false);
    }
  }, [isEn]);

  const loadOverview = useCallback(
    async (token: string, silent = false) => {
      if (silent) setRefreshing(true);
      else setLoadingList(true);
      try {
        const res = await fetch('/api/admin/overview', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as {
          adminUsername?: string;
          stats?: AdminOverviewStats;
          users?: AdminUserDTO[];
          error?: string;
        };
        if (res.status === 401 || res.status === 403) {
          setAdminToken(null);
          setAuthError(
            data.error ||
              (isEn ? 'Admin session expired. Please sign in again.' : 'Sesi admin berakhir. Silakan masuk kembali.'),
          );
          return;
        }
        if (!res.ok) {
          showToast(data.error || (isEn ? 'Failed to load users.' : 'Gagal memuat data pengguna.'));
          return;
        }
        if (data.adminUsername) setAdminUsername(data.adminUsername);
        if (data.stats) setStats(data.stats);
        if (Array.isArray(data.users)) setUsers(data.users);
      } catch {
        if (!silent) {
          showToast(isEn ? 'Connection error while loading users.' : 'Koneksi bermasalah saat memuat pengguna.');
        }
      } finally {
        setLoadingList(false);
        setRefreshing(false);
      }
    },
    [isEn, showToast],
  );

  // Load status when modal opens
  useEffect(() => {
    if (!open) return;
    if (!adminToken) {
      void loadStatus();
    } else {
      void loadOverview(adminToken);
    }
  }, [open, adminToken, loadStatus, loadOverview]);

  // Live auto-refresh every 6s while dashboard is open so online status stays real-time
  useEffect(() => {
    if (!open || !adminToken) return;
    const id = window.setInterval(() => {
      void loadOverview(adminToken, true);
    }, 6000);
    return () => window.clearInterval(id);
  }, [open, adminToken, loadOverview]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const isSetup = status && !status.configured;

    const cleanPin = formPassword.trim();
    if (cleanPin.length < (isSetup ? 6 : 1)) {
      setAuthError(
        isSetup
          ? isEn
            ? 'Admin PIN must be at least 6 digits.'
            : 'Kode PIN admin minimal 6 digit.'
          : isEn
            ? 'Please enter the admin PIN.'
            : 'Masukkan kode PIN admin.',
      );
      return;
    }
    if (isSetup && cleanPin !== formConfirm.trim()) {
      setAuthError(isEn ? 'PIN confirmation does not match.' : 'Konfirmasi kode PIN tidak cocok.');
      return;
    }

    setAuthBusy(true);
    try {
      const endpoint = isSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          isSetup
            ? { username: formUsername.trim() || 'admin', pin: cleanPin }
            : { pin: cleanPin },
        ),
      });
      const data = (await res.json()) as {
        token?: string;
        admin?: { username: string };
        error?: string;
      };
      if (!res.ok || !data.token) {
        setAuthError(data.error || (isEn ? 'Wrong admin PIN.' : 'Kode PIN admin salah.'));
        return;
      }
      setAdminToken(data.token);
      setAdminUsername(data.admin?.username || formUsername.trim() || 'admin');
      setFormPassword('');
      setFormConfirm('');
      setShowPin(false);
      showToast(
        isSetup
          ? isEn
            ? 'Admin PIN saved & unlocked.'
            : 'PIN admin disimpan & terbuka.'
          : isEn
            ? 'Admin Panel unlocked.'
            : 'Panel Admin berhasil dibuka.',
      );
    } catch {
      setAuthError(isEn ? 'Could not reach server.' : 'Tidak dapat terhubung ke server.');
    } finally {
      setAuthBusy(false);
    }
  };

  const openEditModal = (u: AdminUserDTO) => {
    setModalError(null);
    setCreatingOpen(false);
    setDetailUser(null);
    setEditingUser(u);
    setFDisplayName(u.displayName);
    setFUsername(u.username || '');
    setFEmail(u.email || '');
    setFPhone(u.phoneNumber || '');
    setFAbout(u.about || '');
    setFAvatarUrl(u.avatarUrl || '');
    setFRole(u.role);
    setFVerified(u.isVerified);
    setFSuspended(u.isSuspended);
  };

  const openCreateModal = () => {
    setModalError(null);
    setEditingUser(null);
    setDetailUser(null);
    setCreatingOpen(true);
    setFDisplayName('');
    setFUsername('');
    setFEmail('');
    setFPhone('');
    setFAbout('Hai! Saya menggunakan Obrol.');
    setFAvatarUrl('');
    setFRole('user');
    setFVerified(false);
    setFSuspended(false);
  };

  const openDetailModal = async (u: AdminUserDTO) => {
    if (!adminToken) return;
    setDetailLoading(true);
    setEditingUser(null);
    setCreatingOpen(false);
    setDetailUser({
      user: u,
      rooms: [],
      sessions: [],
      location: null,
    });
    try {
      const res = await fetch(`/api/admin/users/${u.id}/details`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const data = (await res.json()) as AdminUserDetailDTO;
        setDetailUser(data);
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSaveUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setModalError(null);
    if (!fDisplayName.trim()) {
      setModalError(isEn ? 'Display name is required.' : 'Nama tampilan wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        displayName: fDisplayName.trim(),
        username: fUsername.trim() || null,
        email: fEmail.trim() || null,
        phoneNumber: fPhone.trim() || null,
        about: fAbout.trim(),
        avatarUrl: fAvatarUrl.trim() || null,
        role: fRole,
        isVerified: fVerified,
        isSuspended: fSuspended,
      };

      const isCreate = creatingOpen;
      const url = isCreate ? '/api/admin/users' : `/api/admin/users/${editingUser!.id}`;
      const res = await fetch(url, {
        method: isCreate ? 'POST' : 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { user?: AdminUserDTO; error?: string };
      if (!res.ok || !data.user) {
        setModalError(data.error || (isEn ? 'Failed to save account.' : 'Gagal menyimpan akun.'));
        return;
      }

      if (isCreate) {
        setCreatingOpen(false);
        showToast(isEn ? `Created account #${data.user.id}.` : `Akun #${data.user.id} berhasil dibuat.`);
      } else {
        setEditingUser(null);
        showToast(isEn ? `Saved changes for #${data.user.id}.` : `Perubahan akun #${data.user.id} disimpan.`);
      }
      await loadOverview(adminToken, true);
    } catch {
      setModalError(isEn ? 'Connection error.' : 'Gagal terhubung ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!adminToken || !deletingUser) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${deletingUser.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        showToast(data.error || (isEn ? 'Failed to delete account.' : 'Gagal menghapus akun.'));
        return;
      }
      const deletedId = deletingUser.id;
      setDeletingUser(null);
      setDetailUser(null);
      showToast(isEn ? `Deleted account #${deletedId}.` : `Akun #${deletedId} berhasil dihapus.`);
      await loadOverview(adminToken, true);
    } catch {
      showToast(isEn ? 'Connection error.' : 'Gagal terhubung ke server.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyId = async (id: number) => {
    try {
      await navigator.clipboard.writeText(String(id));
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // clipboard blocked
    }
  };

  const filteredUsers = useMemo(
    () => filterAdminUsers(users, searchQuery, filter),
    [users, searchQuery, filter],
  );

  if (!open) return null;

  const filterTabs: Array<{ key: AdminUserFilter; label: string; count: number }> = [
    { key: 'all', label: isEn ? 'All' : 'Semua', count: stats.totalUsers },
    { key: 'online', label: 'Online', count: stats.onlineUsers },
    { key: 'offline', label: 'Offline', count: Math.max(0, stats.totalUsers - stats.onlineUsers) },
    { key: 'admin', label: 'Admin', count: stats.adminUsers },
    { key: 'suspended', label: isEn ? 'Suspended' : 'Tangguh', count: stats.suspendedUsers },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Admin Portal' : 'Panel Admin'}
    >
      <div className="relative flex h-dvh sm:h-[90vh] w-full max-w-5xl flex-col overflow-hidden sm:rounded-[26px] bg-[#F2F2F7] dark:bg-black border border-black/[0.08] dark:border-white/[0.12] shadow-2xl">
        {/* Top bar */}
        <header className="ios-glass flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 border-b border-black/[0.08] dark:border-white/[0.12] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ios-accent-bg text-white shadow-xs">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-bold tracking-tight text-black dark:text-white truncate">
                {isEn ? 'Admin Panel' : 'Panel Admin'}
              </h2>
              <p className="text-[11.5px] text-[#6D6D72] dark:text-[#AEAEB2] truncate">
                {adminToken
                  ? `${isEn ? 'Signed in as' : 'Masuk sebagai'} @${adminUsername}`
                  : isEn
                    ? 'Manage users, IDs, live online status & roles'
                    : 'Kelola pengguna, ID akun, status online & peran'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {adminToken && (
              <>
                <button
                  type="button"
                  onClick={() => void loadOverview(adminToken, true)}
                  title={isEn ? 'Refresh' : 'Segarkan'}
                  aria-label={isEn ? 'Refresh users' : 'Segarkan daftar pengguna'}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-black dark:text-white hover:bg-black/[0.1] dark:hover:bg-white/[0.14] transition-colors cursor-pointer"
                >
                  <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full ios-accent-bg px-3 text-[12.5px] font-semibold text-white active:scale-95 transition-all cursor-pointer shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{isEn ? 'Add User' : 'Akun Baru'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminToken(null);
                    setUsers([]);
                    setStats(EMPTY_STATS);
                    void loadStatus();
                  }}
                  className="inline-flex h-9 items-center rounded-full bg-red-500/10 px-3 text-[12px] font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                >
                  {isEn ? 'Lock' : 'Keluar'}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? 'Close admin panel' : 'Tutup panel admin'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] text-black dark:text-white hover:bg-black/[0.12] dark:hover:bg-white/[0.16] transition-colors cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </header>

        {/* Body */}
        {!adminToken ? (
          <div className="flex-1 overflow-y-auto flex items-center justify-center p-5">
            <div className="w-full max-w-md ios-grouped-card p-6 sm:p-8 shadow-sm">
              {statusLoading ? (
                <div className="py-12 flex flex-col items-center gap-3 text-[#6D6D72] dark:text-[#AEAEB2]">
                  <Loader2 className="h-6 w-6 animate-spin ios-accent-text" />
                  <span className="text-sm">{isEn ? 'Checking admin setup...' : 'Memeriksa akses admin...'}</span>
                </div>
              ) : (
                <>
                  <div className="flex flex-col items-center text-center mb-6">
                    <span className="inline-flex h-13 w-13 items-center justify-center rounded-[16px] ios-accent-bg text-white shadow-sm mb-3">
                      {status?.configured ? <Lock className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
                    </span>
                    <h3 className="text-xl font-bold tracking-tight text-black dark:text-white">
                      {status?.configured
                        ? isEn
                          ? 'Admin PIN Lock'
                          : 'Kunci PIN Admin'
                        : isEn
                          ? 'Create Admin PIN'
                          : 'Atur PIN Admin Pertama'}
                    </h3>
                    <p className="mt-1 text-xs text-[#6D6D72] dark:text-[#AEAEB2] max-w-xs">
                      {status?.configured
                        ? isEn
                          ? 'Enter the secret admin PIN to unlock user management.'
                          : 'Masukkan kode PIN rahasia admin untuk mengelola akun & status online.'
                        : isEn
                          ? 'One-time setup. Your PIN is securely hashed on the server.'
                          : 'Pengaturan satu kali. Kode PIN dienkripsi aman di server.'}
                    </p>
                  </div>

                  {authError && (
                    <div className="mb-4 rounded-[12px] bg-red-500/10 border border-red-500/20 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:text-red-300 text-center">
                      {authError}
                    </div>
                  )}

                  <form onSubmit={handleAuthSubmit} className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="admin-pin-input"
                          className="text-xs font-semibold text-[#6D6D72] dark:text-[#AEAEB2]"
                        >
                          {isEn ? 'Admin PIN Code' : 'Kode PIN Admin'}
                        </label>
                        <span className="rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] tabular-nums">
                          {formPassword.replace(/\s+/g, '').length} digit
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          id="admin-pin-input"
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          value={formPassword}
                          onChange={(e) => {
                            setFormPassword(e.target.value.replace(/\s+/g, ''));
                            if (authError) setAuthError(null);
                          }}
                          placeholder={isEn ? 'Paste or type admin PIN...' : 'Tempel atau ketik kode PIN admin...'}
                          autoComplete={status?.configured ? 'current-password' : 'new-password'}
                          className="w-full h-12 rounded-[13px] bg-[#E5E5EA]/70 dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.1] pl-3.5 pr-11 text-sm font-mono tracking-wider text-black dark:text-white outline-none focus:ring-2 focus:ring-[var(--ios-accent)]/40"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPin((prev) => !prev)}
                          aria-label={showPin ? (isEn ? 'Hide PIN' : 'Sembunyikan PIN') : isEn ? 'Show PIN' : 'Tampilkan PIN'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-full text-[#8E8E93] hover:text-black dark:hover:text-white cursor-pointer"
                        >
                          {showPin ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {!status?.configured && (
                      <div>
                        <label className="block text-xs font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1.5">
                          {isEn ? 'Confirm PIN' : 'Konfirmasi Kode PIN'}
                        </label>
                        <input
                          type={showPin ? 'text' : 'password'}
                          inputMode="numeric"
                          value={formConfirm}
                          onChange={(e) => setFormConfirm(e.target.value.replace(/\s+/g, ''))}
                          placeholder={isEn ? 'Re-enter PIN' : 'Ulangi kode PIN'}
                          autoComplete="new-password"
                          className="w-full h-12 rounded-[13px] bg-[#E5E5EA]/70 dark:bg-[#1C1C1E] border border-black/[0.06] dark:border-white/[0.1] px-3.5 text-sm font-mono tracking-wider text-black dark:text-white outline-none focus:ring-2 focus:ring-[var(--ios-accent)]/40"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full h-12 rounded-[13px] ios-accent-bg text-sm font-semibold text-white flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 shadow-xs"
                    >
                      {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                      {status?.configured
                        ? isEn
                          ? 'Unlock Admin Panel'
                          : 'Buka Panel Admin'
                        : isEn
                          ? 'Save PIN & Open'
                          : 'Simpan PIN & Buka'}
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* Summary KPI cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="ios-grouped-card px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6D6D72] dark:text-[#AEAEB2]">
                  <Users className="h-3.5 w-3.5 ios-accent-text" />
                  {isEn ? 'Total Users' : 'Total Akun'}
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-black dark:text-white">
                  {stats.totalUsers}
                </div>
              </div>

              <div className="ios-grouped-card px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  {isEn ? 'Online Now' : 'Online Sekarang'}
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {stats.onlineUsers}
                </div>
              </div>

              <div className="ios-grouped-card px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6D6D72] dark:text-[#AEAEB2]">
                  <ShieldCheck className="h-3.5 w-3.5 text-violet-500" />
                  Admin / Mod
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-black dark:text-white">
                  {stats.adminUsers}
                </div>
              </div>

              <div className="ios-grouped-card px-3.5 py-3">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#6D6D72] dark:text-[#AEAEB2]">
                  <MessageSquare className="h-3.5 w-3.5 text-amber-500" />
                  {isEn ? 'Messages' : 'Total Pesan'}
                </div>
                <div className="mt-1 text-2xl font-bold tabular-nums text-black dark:text-white">
                  {stats.totalMessages}
                </div>
              </div>
            </div>

            {/* Search + filter bar */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E93]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Search by #ID, name, email, phone, username...'
                      : 'Cari #ID akun, nama, email, telepon, username...'
                  }
                  className="w-full h-10 rounded-[12px] bg-[#E5E5EA]/80 dark:bg-[#1C1C1E] pl-9 pr-3 text-[13.5px] text-black dark:text-white placeholder:text-[#8E8E93] outline-none focus:ring-2 focus:ring-[var(--ios-accent)]/35"
                />
              </div>
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 pb-0.5">
                {filterTabs.map((tab) => {
                  const active = filter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setFilter(tab.key)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-all cursor-pointer ${
                        active
                          ? 'ios-accent-bg text-white shadow-xs'
                          : 'bg-white dark:bg-[#1C1C1E] text-[#6D6D72] dark:text-[#AEAEB2] border border-black/[0.06] dark:border-white/[0.08]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      <span
                        className={`text-[10.5px] tabular-nums ${
                          active ? 'text-white/85' : 'text-[#8E8E93]'
                        }`}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Users list */}
            {loadingList ? (
              <div className="py-16 flex flex-col items-center gap-3 text-[#6D6D72] dark:text-[#AEAEB2]">
                <Loader2 className="h-6 w-6 animate-spin ios-accent-text" />
                <span className="text-sm">{isEn ? 'Loading accounts...' : 'Memuat daftar akun...'}</span>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="ios-grouped-card py-14 px-6 text-center">
                <Users className="h-8 w-8 mx-auto text-[#8E8E93] mb-2" />
                <p className="text-sm font-semibold text-black dark:text-white">
                  {isEn ? 'No matching users found' : 'Tidak ada pengguna yang cocok'}
                </p>
                <p className="text-xs text-[#6D6D72] dark:text-[#AEAEB2] mt-1">
                  {isEn
                    ? 'Try another search term or switch filters.'
                    : 'Coba kata kunci lain atau ubah filter status.'}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 pb-6">
                {filteredUsers.map((u) => {
                  const roleBadgeClass =
                    u.role === 'admin'
                      ? 'bg-violet-500/12 text-violet-700 dark:text-violet-300'
                      : u.role === 'moderator'
                        ? 'bg-sky-500/12 text-sky-700 dark:text-sky-300'
                        : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#6D6D72] dark:text-[#AEAEB2]';
                  return (
                    <div
                      key={u.id}
                      className="ios-grouped-card p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 transition-colors"
                    >
                      <div className="flex items-start sm:items-center gap-3 flex-1 min-w-0">
                        <div className="relative shrink-0">
                          <Avatar name={u.displayName} avatarUrl={u.avatarUrl} size="md" />
                          <span
                            title={u.isOnline ? 'Online' : 'Offline'}
                            className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white dark:border-[#1C1C1E] ${
                              u.isOnline ? 'bg-emerald-500' : 'bg-[#8E8E93]/60'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[14.5px] font-semibold text-black dark:text-white truncate max-w-[200px]">
                              {u.displayName}
                            </span>
                            {u.isVerified && (
                              <BadgeCheck
                                className="h-4 w-4 text-[#007AFF] shrink-0"
                                aria-label={isEn ? 'Verified' : 'Terverifikasi'}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => void handleCopyId(u.id)}
                              title={isEn ? 'Copy Account ID' : 'Salin ID Akun'}
                              className="inline-flex items-center gap-1 rounded-md bg-black/[0.05] dark:bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] hover:bg-black/[0.1] cursor-pointer"
                            >
                              #{u.id}
                              {copiedId === u.id ? (
                                <Check className="h-2.5 w-2.5 text-emerald-500" />
                              ) : (
                                <Copy className="h-2.5 w-2.5 opacity-60" />
                              )}
                            </button>
                            <span
                              className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold capitalize ${roleBadgeClass}`}
                            >
                              {u.role}
                            </span>
                            {u.isSuspended && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-red-500/12 px-1.5 py-0.5 text-[10.5px] font-semibold text-red-600 dark:text-red-400">
                                <Ban className="h-2.5 w-2.5" />
                                {isEn ? 'Suspended' : 'Ditangguhkan'}
                              </span>
                            )}
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-[#6D6D72] dark:text-[#AEAEB2]">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${
                                u.isOnline ? 'text-emerald-600 dark:text-emerald-400' : ''
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  u.isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-[#8E8E93]/60'
                                }`}
                              />
                              {formatAdminLastSeen(u.lastSeenAt, u.isOnline, language)}
                            </span>
                            {u.username && <span>@{u.username}</span>}
                            {u.phoneNumber && <span className="font-mono text-[11.5px]">{u.phoneNumber}</span>}
                            {u.email && <span className="truncate max-w-[200px]">{u.email}</span>}
                          </div>

                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[11px] text-[#8E8E93]">
                            <span className="uppercase font-medium">{u.authProvider}</span>
                            <span>·</span>
                            <span>
                              {u.roomCount} {isEn ? 'rooms' : 'ruang'}
                            </span>
                            <span>·</span>
                            <span>
                              {u.messageCount} {isEn ? 'messages' : 'pesan'}
                            </span>
                            {u.about && (
                              <>
                                <span>·</span>
                                <span className="truncate max-w-[210px] italic">“{u.about}”</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 sm:pl-2">
                        <button
                          type="button"
                          onClick={() => void openDetailModal(u)}
                          className="inline-flex h-8.5 items-center gap-1 rounded-[10px] bg-black/[0.05] dark:bg-white/[0.08] px-2.5 text-[12px] font-semibold text-black dark:text-white hover:bg-black/[0.1] cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          {isEn ? 'Info' : 'Detail'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex h-8.5 items-center gap-1 rounded-[10px] ios-accent-bg px-2.5 text-[12px] font-semibold text-white active:scale-95 transition-all cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingUser(u)}
                          aria-label={`${isEn ? 'Delete' : 'Hapus'} ${u.displayName}`}
                          className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-[10px] bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Toast pill */}
        {toast && (
          <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 z-50 inline-flex items-center gap-1.5 rounded-full ios-accent-bg px-4 py-2 text-xs font-semibold text-white shadow-lg whitespace-nowrap">
            <Check className="h-3.5 w-3.5" />
            {toast}
          </div>
        )}

        {/* Edit / Create User Sheet */}
        {(editingUser || creatingOpen) && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
            <form
              onSubmit={handleSaveUser}
              className="w-full max-w-lg max-h-[90%] overflow-y-auto ios-grouped-card p-5 sm:p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-black dark:text-white">
                    {creatingOpen
                      ? isEn
                        ? 'Create New Account'
                        : 'Buat Akun Pengguna Baru'
                      : `${isEn ? 'Edit Account' : 'Edit Akun'} #${editingUser?.id}`}
                  </h3>
                  {editingUser && (
                    <p className="text-[11.5px] font-mono text-[#8E8E93] truncate max-w-[300px]">
                      UID: {editingUser.uid}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setCreatingOpen(false);
                  }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {modalError && (
                <div className="rounded-[10px] bg-red-500/10 border border-red-500/20 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {modalError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                    {isEn ? 'Display Name *' : 'Nama Tampilan *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={fDisplayName}
                    onChange={(e) => setFDisplayName(e.target.value)}
                    className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={fUsername}
                    onChange={(e) => setFUsername(e.target.value)}
                    placeholder="nama_pengguna"
                    className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={fEmail}
                    onChange={(e) => setFEmail(e.target.value)}
                    placeholder="user@email.com"
                    className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                    {isEn ? 'Phone Number' : 'Nomor Telepon'}
                  </label>
                  <input
                    type="text"
                    value={fPhone}
                    onChange={(e) => setFPhone(e.target.value)}
                    placeholder="+6281234567890"
                    className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                  {isEn ? 'Bio / About' : 'Info / Bio'}
                </label>
                <input
                  type="text"
                  value={fAbout}
                  onChange={(e) => setFAbout(e.target.value)}
                  className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1">
                  {isEn ? 'Avatar URL (https://...)' : 'URL Foto Profil (https://...)'}
                </label>
                <input
                  type="url"
                  value={fAvatarUrl}
                  onChange={(e) => setFAvatarUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-10 rounded-[11px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] px-3 text-sm text-black dark:text-white outline-none"
                />
              </div>

              <div>
                <label className="block text-[11.5px] font-semibold text-[#6D6D72] dark:text-[#AEAEB2] mb-1.5">
                  {isEn ? 'Account Role' : 'Peran Akun'}
                </label>
                <div className="grid grid-cols-3 gap-1.5 rounded-[12px] bg-[#E5E5EA]/70 dark:bg-[#2C2C2E] p-1">
                  {(['user', 'moderator', 'admin'] as AdminUserRole[]).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setFRole(r)}
                      className={`h-8 rounded-[9px] text-xs font-semibold capitalize transition-all cursor-pointer ${
                        fRole === r
                          ? 'bg-white dark:bg-[#48484A] text-black dark:text-white shadow-xs'
                          : 'text-[#6D6D72] dark:text-[#AEAEB2]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <label className="flex-1 flex items-center justify-between gap-2 rounded-[12px] bg-[#E5E5EA]/50 dark:bg-[#2C2C2E] px-3 py-2.5 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-black dark:text-white">
                    <BadgeCheck className="h-4 w-4 text-[#007AFF]" />
                    {isEn ? 'Verified Badge' : 'Centang Verifikasi'}
                  </span>
                  <input
                    type="checkbox"
                    checked={fVerified}
                    onChange={(e) => setFVerified(e.target.checked)}
                    className="h-4 w-4 accent-[#007AFF]"
                  />
                </label>

                <label className="flex-1 flex items-center justify-between gap-2 rounded-[12px] bg-red-500/8 px-3 py-2.5 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 dark:text-red-400">
                    <Ban className="h-4 w-4" />
                    {isEn ? 'Suspend Account' : 'Tangguhkan Akun'}
                  </span>
                  <input
                    type="checkbox"
                    checked={fSuspended}
                    onChange={(e) => setFSuspended(e.target.checked)}
                    className="h-4 w-4 accent-red-500"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingUser(null);
                    setCreatingOpen(false);
                  }}
                  className="h-10 rounded-[12px] bg-black/[0.06] dark:bg-white/[0.1] px-4 text-xs font-semibold text-black dark:text-white cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Batal'}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 rounded-[12px] ios-accent-bg px-5 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {creatingOpen
                    ? isEn
                      ? 'Create Account'
                      : 'Buat Akun'
                    : isEn
                      ? 'Save Changes'
                      : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Account Detail Inspector */}
        {detailUser && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
            <div className="w-full max-w-lg max-h-[88%] overflow-y-auto ios-grouped-card p-5 sm:p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar name={detailUser.user.displayName} avatarUrl={detailUser.user.avatarUrl} size="lg" />
                  <div className="min-w-0">
                    <h3 className="text-base font-bold text-black dark:text-white truncate flex items-center gap-1.5">
                      {detailUser.user.displayName}
                      {detailUser.user.isVerified && <BadgeCheck className="h-4 w-4 text-[#007AFF]" />}
                    </h3>
                    <p className="text-xs font-mono text-[#8E8E93]">ID #{detailUser.user.id}</p>
                    <p
                      className={`text-xs font-semibold mt-0.5 ${
                        detailUser.user.isOnline
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#8E8E93]'
                      }`}
                    >
                      {formatAdminLastSeen(detailUser.user.lastSeenAt, detailUser.user.isOnline, language)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailUser(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.06] dark:bg-white/[0.1] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-[14px] bg-black/[0.03] dark:bg-white/[0.05] p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[#8E8E93]">UID</span>
                  <span className="font-mono text-black dark:text-white break-all text-right">
                    {detailUser.user.uid}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8E8E93]">{isEn ? 'Provider' : 'Login Via'}</span>
                  <span className="uppercase font-semibold text-black dark:text-white">
                    {detailUser.user.authProvider}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8E8E93]">{isEn ? 'Phone' : 'Telepon'}</span>
                  <span className="font-mono text-black dark:text-white">
                    {detailUser.user.phoneNumber || '-'}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8E8E93]">Email</span>
                  <span className="text-black dark:text-white truncate">{detailUser.user.email || '-'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#8E8E93]">{isEn ? 'Joined' : 'Bergabung'}</span>
                  <span className="text-black dark:text-white">
                    {new Date(detailUser.user.createdAt).toLocaleString(isEn ? 'en-US' : 'id-ID')}
                  </span>
                </div>
              </div>

              {detailLoading ? (
                <div className="py-6 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin ios-accent-text" />
                </div>
              ) : (
                <>
                  {detailUser.location && (
                    <div className="rounded-[14px] bg-emerald-500/8 border border-emerald-500/20 p-3 text-xs flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-emerald-600 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-semibold text-emerald-700 dark:text-emerald-300">
                          {detailUser.location.label || (isEn ? 'Shared location' : 'Lokasi aktif')}
                        </div>
                        <div className="font-mono text-[11px] text-[#6D6D72] dark:text-[#AEAEB2]">
                          {detailUser.location.lat.toFixed(5)}, {detailUser.location.lng.toFixed(5)}
                        </div>
                      </div>
                    </div>
                  )}

                  <div>
                    <h4 className="text-[11.5px] font-semibold uppercase tracking-wide text-[#8E8E93] mb-1.5">
                      {isEn ? `Rooms Joined (${detailUser.rooms.length})` : `Ruang Diikuti (${detailUser.rooms.length})`}
                    </h4>
                    {detailUser.rooms.length === 0 ? (
                      <p className="text-xs text-[#8E8E93] italic">
                        {isEn ? 'Not in any room yet.' : 'Belum tergabung di ruang chat.'}
                      </p>
                    ) : (
                      <div className="space-y-1 max-h-36 overflow-y-auto">
                        {detailUser.rooms.map((r) => (
                          <div
                            key={r.id}
                            className="flex items-center justify-between rounded-[10px] bg-black/[0.03] dark:bg-white/[0.05] px-3 py-1.5 text-xs"
                          >
                            <span className="font-medium text-black dark:text-white truncate">
                              #{r.id} · {r.name}
                            </span>
                            <span className="text-[10.5px] text-[#8E8E93] capitalize shrink-0 ml-2">
                              {r.role}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {detailUser.sessions.length > 0 && (
                    <div>
                      <h4 className="text-[11.5px] font-semibold uppercase tracking-wide text-[#8E8E93] mb-1.5">
                        {isEn ? 'Devices / Sessions' : 'Perangkat / Sesi'}
                      </h4>
                      <div className="space-y-1 max-h-28 overflow-y-auto">
                        {detailUser.sessions.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center gap-2 rounded-[10px] bg-black/[0.03] dark:bg-white/[0.05] px-3 py-1.5 text-xs"
                          >
                            <Smartphone className="h-3.5 w-3.5 text-[#8E8E93] shrink-0" />
                            <span className="truncate flex-1 text-black dark:text-white">{s.deviceLabel}</span>
                            <span className="text-[10.5px] text-[#8E8E93] shrink-0">
                              {formatAdminLastSeen(s.lastActiveAt, false, language)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingUser(detailUser.user)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[11px] bg-red-500/10 px-3 text-xs font-semibold text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isEn ? 'Delete' : 'Hapus'}
                </button>
                <button
                  type="button"
                  onClick={() => openEditModal(detailUser.user)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[11px] ios-accent-bg px-4 text-xs font-semibold text-white cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  {isEn ? 'Edit Account' : 'Edit Akun'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Delete confirmation modal */}
        {deletingUser && (
          <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm ios-grouped-card p-5 shadow-2xl space-y-3 text-center">
              <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-red-500/12 text-red-600 dark:text-red-400">
                <Trash2 className="h-5 w-5" />
              </span>
              <h3 className="text-base font-bold text-black dark:text-white">
                {isEn ? `Delete #${deletingUser.id}?` : `Hapus Akun #${deletingUser.id}?`}
              </h3>
              <p className="text-xs text-[#6D6D72] dark:text-[#AEAEB2]">
                {isEn
                  ? `Account "${deletingUser.displayName}" and its messages will be permanently deleted.`
                  : `Akun "${deletingUser.displayName}" beserta riwayat pesannya akan dihapus permanen.`}
              </p>
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingUser(null)}
                  className="flex-1 h-10 rounded-[12px] bg-black/[0.06] dark:bg-white/[0.1] text-xs font-semibold text-black dark:text-white cursor-pointer"
                >
                  {isEn ? 'Cancel' : 'Batal'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleConfirmDelete()}
                  className="flex-1 h-10 rounded-[12px] bg-red-600 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isEn ? 'Delete' : 'Hapus Permanen'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
