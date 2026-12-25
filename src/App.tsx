import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Loader2, MessageSquare } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import {
  auth,
  authFetch,
  getPhoneSessionToken,
  logOut,
  setPhoneSessionToken,
} from './lib/firebase';
import type { UserProfile } from './types/chat';
import {
  applyIosPreferencesToDom,
  loadIosPreferences,
} from './utils/iosPreferences';
import {
  applyTheme,
  getInitialTheme,
  resolveEffectiveTheme,
  type ThemeMode,
} from './utils/theme';
import { useLanguage } from './contexts/LanguageContext';

export default function App() {
  const { t } = useLanguage();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  useEffect(() => {
    applyTheme(theme);
    applyIosPreferencesToDom(loadIosPreferences());

    if (theme === 'system' && typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = () => applyTheme('system');
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }
    return undefined;
  }, [theme]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (getPhoneSessionToken() && !fbUser) {
        setAuthReady(true);
        return;
      }

      if (!fbUser) {
        setUser(null);
        setAuthReady(true);
        return;
      }

      try {
        setAuthError(null);
        setPhoneSessionToken(null);
        const res = await authFetch('/api/me');
        const data = (await res.json()) as { user?: UserProfile; error?: string };
        if (!res.ok || !data.user) {
          setAuthError(data.error || 'Gagal menyinkronkan akun.');
          setUser(null);
        } else {
          setUser(data.user);
        }
      } catch {
        setAuthError('Tidak dapat terhubung ke server.');
        setUser(null);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => (resolveEffectiveTheme(prev) === 'dark' ? 'light' : 'dark'));
  };

  const handleLogout = async () => {
    await logOut();
    setUser(null);
    setAuthError(null);
  };

  if (!authReady) {
    return (
      <div className="min-h-dvh w-full flex flex-col items-center justify-center bg-[#F2F2F7] dark:bg-black gap-3">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-[18px] ios-accent-bg text-white shadow-lg">
          <MessageSquare className="h-7 w-7" aria-hidden="true" />
        </span>
        <div className="flex items-center gap-2 text-[14px] text-[#8E8E93]">
          <Loader2 className="h-4 w-4 animate-spin ios-accent-text" aria-hidden="true" />
          <span>{t('app.loading')}</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onPhoneAuthenticated={(phoneUser) => {
          setAuthError(null);
          setUser(phoneUser);
        }}
        externalError={authError}
      />
    );
  }

  return (
    <ChatWorkspace
      user={user}
      theme={theme}
      onToggleTheme={handleToggleTheme}
      onSetTheme={setTheme}
      onUserUpdated={setUser}
      onLogout={() => void handleLogout()}
    />
  );
}
