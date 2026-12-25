import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Loader2, MessageSquare, Moon, Phone, ShieldCheck, Sun } from 'lucide-react';
import { setPhoneSessionToken, signInWithGoogle } from '../lib/firebase';
import type { UserProfile } from '../types/chat';
import { isValidPhoneNumber, maskPhoneNumber, normalizePhoneNumber } from '../utils/chatLogic';
import { unlockAudio } from '../utils/sound';
import type { ThemeMode } from '../utils/theme';
import { useLanguage } from '../contexts/LanguageContext';
import { AdminPortalModal } from './AdminPortalModal';

interface AuthScreenProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onPhoneAuthenticated: (user: UserProfile) => void;
  externalError?: string | null;
}

type PhoneStep = 'enter-phone' | 'enter-otp';

export function AuthScreen({
  theme,
  onToggleTheme,
  onPhoneAuthenticated,
  externalError,
}: AuthScreenProps) {
  const { language, setLanguage, t } = useLanguage();
  const [adminOpen, setAdminOpen] = useState(false);
  const [phoneStep, setPhoneStep] = useState<PhoneStep>('enter-phone');
  const [phoneInput, setPhoneInput] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [smsDelivered, setSmsDelivered] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [error, setError] = useState<string | null>(externalError ?? null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const otpRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (externalError) setError(externalError);
  }, [externalError]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  useEffect(() => {
    if (phoneStep === 'enter-otp') otpRef.current?.focus();
  }, [phoneStep]);

  const handleGoogleSignIn = async () => {
    unlockAudio();
    setError(null);
    setInfoMessage(null);
    setGoogleLoading(true);
    try {
      setPhoneSessionToken(null);
      await signInWithGoogle();
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setError('Jendela login Google ditutup sebelum selesai.');
      } else if (code === 'auth/popup-blocked') {
        setError('Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini.');
      } else {
        setError('Gagal masuk dengan akun Google. Silakan coba lagi.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const requestOtp = async (targetPhone: string) => {
    setError(null);
    setInfoMessage(null);
    setPhoneLoading(true);
    try {
      const res = await fetch('/api/auth/phone/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: targetPhone }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        phoneNumber?: string;
        smsDelivered?: boolean;
        previewCode?: string;
        resendAfterSec?: number;
        retryAfterSec?: number;
      };
      if (!res.ok) {
        if (data.retryAfterSec) setResendSeconds(data.retryAfterSec);
        setError(data.error || 'Gagal mengirim kode SMS verifikasi.');
        return;
      }

      const finalPhone = data.phoneNumber || normalizePhoneNumber(targetPhone);
      setNormalizedPhone(finalPhone);
      setSmsDelivered(Boolean(data.smsDelivered));
      setPreviewCode(data.previewCode ?? null);
      setResendSeconds(data.resendAfterSec ?? 30);
      setPhoneStep('enter-otp');
      setOtpInput('');
      setInfoMessage(
        data.smsDelivered
          ? `Kode verifikasi 6 digit telah dikirim via SMS ke ${maskPhoneNumber(finalPhone)}.`
          : `Kode verifikasi 6 digit telah dibuat untuk ${maskPhoneNumber(finalPhone)}.`,
      );
    } catch {
      setError('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    } finally {
      setPhoneLoading(false);
    }
  };

  const handleSendOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (!isValidPhoneNumber(phoneInput)) {
      setError('Masukkan nomor telepon yang valid. Contoh: 081234567890 atau +6281234567890.');
      return;
    }
    await requestOtp(phoneInput);
  };

  const handleVerifyOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    unlockAudio();
    const cleanCode = otpInput.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setError('Masukkan 6 digit kode OTP SMS dengan lengkap.');
      return;
    }
    setError(null);
    setPhoneLoading(true);
    try {
      const res = await fetch('/api/auth/phone/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phoneNumber: normalizedPhone,
          code: cleanCode,
          displayName: displayName.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        token?: string;
        user?: UserProfile;
      };
      if (!res.ok || !data.token || !data.user) {
        setError(data.error || 'Kode verifikasi tidak valid.');
        return;
      }
      setPhoneSessionToken(data.token);
      onPhoneAuthenticated(data.user);
    } catch {
      setError('Gagal memverifikasi kode. Silakan coba lagi.');
    } finally {
      setPhoneLoading(false);
    }
  };

  return (
    <main className="min-h-dvh w-full bg-[#F2F2F7] dark:bg-black flex flex-col lg:flex-row relative overflow-hidden">
      <div className="absolute right-4 top-4 z-20 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setAdminOpen(true)}
          aria-label={language === 'en' ? 'Open Admin Panel' : 'Buka Panel Admin'}
          className="inline-flex h-10 items-center gap-1.5 rounded-full ios-glass border border-black/[0.08] dark:border-white/[0.12] px-3.5 text-[12px] font-semibold text-black dark:text-white active:scale-95 transition-all cursor-pointer shadow-xs hover:bg-white/90 dark:hover:bg-white/[0.12]"
        >
          <ShieldCheck className="h-4 w-4 ios-accent-text" aria-hidden="true" />
          <span>Admin</span>
        </button>
        <div
          role="group"
          aria-label="Language"
          className="inline-flex h-10 items-center rounded-full ios-glass border border-black/[0.08] dark:border-white/[0.12] p-0.5 shadow-xs"
        >
          {(['id', 'en'] as const).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              aria-pressed={language === code}
              className={`h-8 rounded-full px-2.5 text-[11px] font-semibold uppercase transition-all cursor-pointer ${
                language === code
                  ? 'ios-accent-bg text-white shadow-xs'
                  : 'text-[#6D6D72] dark:text-[#AEAEB2]'
              }`}
            >
              {code}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          title={theme === 'dark' ? 'Mode Terang / Light' : 'Mode Gelap / Dark'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-full ios-glass border border-black/[0.08] dark:border-white/[0.12] ios-accent-text active:scale-95 transition-all cursor-pointer shadow-xs"
        >
          {theme === 'dark' ? <Sun className="h-4.5 w-4.5" aria-hidden="true" /> : <Moon className="h-4.5 w-4.5" aria-hidden="true" />}
        </button>
      </div>

      {/* Left studio panel */}
      <div className="hidden lg:flex lg:w-[48%] xl:w-[50%] relative overflow-hidden bg-slate-100 dark:bg-slate-900">
        <img
          src="/src/assets/images/auth_chat_panel_1797870745984.jpg"
          alt="Ruang kerja minimalis modern dengan cahaya pagi"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover animate-ambient-zoom"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/20 to-slate-950/55"
        />
        <div className="relative z-10 flex flex-col justify-between p-10 xl:p-14 w-full text-white">
          <div className="flex items-center gap-2.5 animate-hero-rise">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] bg-white/95 ios-accent-text shadow-sm">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-xl font-bold tracking-tight whitespace-nowrap">Obrol</span>
          </div>

          <div className="max-w-md animate-hero-rise-delay-1">
            <h1 className="text-3xl xl:text-4xl font-bold tracking-[-0.025em] leading-tight text-balance">
              Pesan yang jernih, cepat, dan tenang.
            </h1>
            <p className="mt-4 text-sm xl:text-base text-white/85 leading-relaxed">
              Masuk dengan akun Google atau nomor telepon melalui verifikasi SMS, lalu mulai obrolan grup maupun pesan pribadi lengkap dengan balasan, reaksi emoji, lampiran file, status baca, dan notifikasi suara.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-2.5 text-xs text-white/80">
              <span>Ruang WebSocket Real-Time</span>
              <span aria-hidden="true">·</span>
              <span>Pesan Langsung</span>
              <span aria-hidden="true">·</span>
              <span>Status Baca</span>
            </div>
          </div>
        </div>
      </div>

      {/* Auth form */}
      <div className="flex-1 flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-16 xl:px-24 bg-[#F2F2F7] dark:bg-black lg:border-l lg:border-black/[0.08] dark:lg:border-white/[0.1]">
        <div className="mx-auto w-full max-w-[420px] ios-grouped-card p-6 sm:p-8 shadow-xs animate-hero-rise-delay-2">
          <div className="flex lg:hidden items-center gap-2.5 mb-6">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] ios-accent-bg text-white shadow-sm">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="text-2xl font-bold tracking-tight text-black dark:text-white">Obrol</span>
          </div>

          {phoneStep === 'enter-phone' ? (
            <>
              <div className="mb-7">
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  {t('auth.title')}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {t('auth.subtitle')}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-5 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || phoneLoading}
                className="w-full h-12 inline-flex items-center justify-center gap-3 rounded-[14px] border border-black/[0.12] dark:border-white/[0.16] bg-[#F9F9FB] dark:bg-[#2C2C2E] px-4 text-[15px] font-medium text-black dark:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.08] active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                {googleLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-slate-600" aria-hidden="true" />
                ) : (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                )}
                <span>{googleLoading ? 'Google...' : t('auth.googleBtn')}</span>
              </button>

              <div className="my-6 flex items-center gap-3">
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t('auth.orPhone')}
                </span>
                <span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              </div>

              <form onSubmit={handleSendOtpSubmit} className="space-y-4">
                <div>
                  <label htmlFor="phone-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    {t('auth.phoneLabel')}
                  </label>
                  <div className="relative">
                    <Phone
                      className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="phone-input"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="0812 3456 7890"
                      value={phoneInput}
                      onChange={(e) => {
                        setPhoneInput(e.target.value);
                        if (error) setError(null);
                      }}
                      className="w-full h-11 rounded-[12px] border border-black/[0.12] dark:border-white/[0.14] bg-[#F2F2F7]/70 dark:bg-[#2C2C2E] pl-10 pr-3.5 text-[15px] font-mono tabular-nums text-black dark:text-white placeholder:font-sans placeholder:text-[#8E8E93] ios-accent-ring"
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-[#8E8E93]">
                    Format lokal Indonesia (08xx) otomatis dikonversi ke +62.
                  </p>
                </div>

                <div>
                  <label htmlFor="display-name-input" className="block text-[13px] font-medium text-black dark:text-white mb-1.5">
                    {t('auth.nameLabel')} <span className="font-normal text-[#8E8E93]">{t('auth.optional')}</span>
                  </label>
                  <input
                    id="display-name-input"
                    type="text"
                    maxLength={60}
                    placeholder="Contoh: Raka Pratama"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full h-11 rounded-[12px] border border-black/[0.12] dark:border-white/[0.14] bg-[#F2F2F7]/70 dark:bg-[#2C2C2E] px-3.5 text-[15px] text-black dark:text-white placeholder:text-[#8E8E93] ios-accent-ring"
                  />
                </div>

                <button
                  type="submit"
                  disabled={phoneLoading || googleLoading}
                  className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-[14px] ios-accent-bg px-4 text-[15px] font-semibold text-white active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {phoneLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{phoneLoading ? t('auth.sendingOtp') : t('auth.sendOtp')}</span>
                </button>
              </form>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setPhoneStep('enter-phone');
                  setError(null);
                  setInfoMessage(null);
                  setPreviewCode(null);
                }}
                className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Ubah nomor telepon
              </button>

              <div className="mb-6">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 mb-3">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  Verifikasi kode SMS
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  Masukkan 6 digit kode OTP untuk nomor{' '}
                  <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                    {normalizedPhone}
                  </span>
                  .
                </p>
              </div>

              {infoMessage && (
                <div className="mb-4 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3.5 py-2.5 text-xs text-teal-900 dark:text-teal-200 leading-relaxed">
                  {infoMessage}
                  {previewCode && !smsDelivered && (
                    <div className="mt-2 pt-2 border-t border-teal-200/80 dark:border-teal-800/80 flex items-center justify-between gap-3">
                      <span className="text-teal-800 dark:text-teal-300">
                        SMS gateway belum aktif · Kode verifikasi lokal:
                      </span>
                      <button
                        type="button"
                        onClick={() => setOtpInput(previewCode)}
                        title="Klik untuk mengisi kode otomatis"
                        className="font-mono tabular-nums text-sm font-semibold tracking-widest text-teal-900 dark:text-teal-200 underline underline-offset-2 cursor-pointer"
                      >
                        {previewCode}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mb-4 rounded-lg border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleVerifyOtpSubmit} className="space-y-4">
                <div>
                  <label htmlFor="otp-input" className="block text-sm font-medium text-slate-800 dark:text-slate-200 mb-1.5">
                    Kode OTP (6 Digit)
                  </label>
                  <input
                    ref={otpRef}
                    id="otp-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    placeholder="000000"
                    value={otpInput}
                    onChange={(e) => {
                      setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (error) setError(null);
                    }}
                    className="w-full h-12 rounded-[12px] border border-black/[0.12] dark:border-white/[0.14] bg-[#F2F2F7]/70 dark:bg-[#2C2C2E] px-4 text-center text-xl font-mono tabular-nums tracking-[0.35em] text-black dark:text-white placeholder:text-[#8E8E93] ios-accent-ring"
                  />
                </div>

                <button
                  type="submit"
                  disabled={phoneLoading}
                  className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-[14px] ios-accent-bg px-4 text-[15px] font-semibold text-white active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer shadow-xs"
                >
                  {phoneLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>{phoneLoading ? 'Memverifikasi...' : 'Verifikasi & Masuk'}</span>
                </button>

                <div className="pt-1 flex items-center justify-between text-xs text-[#8E8E93]">
                  <span>Tidak menerima kode?</span>
                  <button
                    type="button"
                    disabled={resendSeconds > 0 || phoneLoading}
                    onClick={() => void requestOtp(normalizedPhone)}
                    className="font-semibold ios-accent-text hover:opacity-80 disabled:text-[#8E8E93] disabled:cursor-not-allowed cursor-pointer tabular-nums"
                  >
                    {resendSeconds > 0 ? `Kirim ulang (${resendSeconds}d)` : 'Kirim ulang kode SMS'}
                  </button>
                </div>
              </form>
            </>
          )}

          <p className="mt-8 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Pesan dan ruang obrolan tersimpan secara permanen di database dan tersinkronisasi instan melalui WebSocket.
          </p>
          <div className="mt-6 pt-5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-slate-500 dark:text-slate-400">
              {language === 'en' ? 'Manage accounts & online users' : 'Kelola akun & status online'}
            </span>
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="inline-flex items-center gap-1 text-[12px] font-semibold ios-accent-text hover:opacity-80 cursor-pointer whitespace-nowrap"
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {language === 'en' ? 'Admin Panel' : 'Panel Admin'}
            </button>
          </div>
        </div>
      </div>

      <AdminPortalModal open={adminOpen} onClose={() => setAdminOpen(false)} />
    </main>
  );
}
