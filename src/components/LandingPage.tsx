import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpDown,
  Bookmark,
  BookOpen,
  Building2,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  Home,
  Layers,
  Library,
  Loader2,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  Users,
} from 'lucide-react';
import { formatFirebaseAuthError } from '../hooks/useAuth';
import type { MangaVolume } from '../types';
import { formatVolumeBadge, getVolumeNumberValue } from '../utils/manga';
import { MangaCover } from './CoverImage';

interface LandingPageProps {
  volumes: MangaVolume[];
  totalSeries: number;
  totalAuthors: number;
  totalPublishers: number;
  catalogLoading: boolean;
  theme: 'light' | 'dark';
  authBusy: boolean;
  onToggleTheme: () => void;
  onOpenAuthModal: () => void;
  onSignInGoogle: () => Promise<User>;
  onSignInEmail: (email: string, password: string) => Promise<User>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<User>;
  onSendEmailLink: (email: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
}

type InlineAuthMode = 'login' | 'link' | 'register' | 'reset';

const GoogleLogo: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3a7.17 7.17 0 0 1-10.69-3.76H1.39v3.09A12 12 0 0 0 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.39 14.33a7.2 7.2 0 0 1 0-4.66V6.58H1.39a12 12 0 0 0 0 10.84l4-3.09Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.23 0 12 0 7.31 0 3.26 2.69 1.39 6.58l4 3.09A7.17 7.17 0 0 1 12 4.75Z"
    />
  </svg>
);

export const LandingPage: React.FC<LandingPageProps> = ({
  volumes,
  totalSeries,
  totalAuthors,
  totalPublishers,
  catalogLoading,
  theme,
  authBusy,
  onToggleTheme,
  onOpenAuthModal,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onSendEmailLink,
  onResetPassword,
}) => {
  // Inline auth card state
  const [mode, setMode] = useState<InlineAuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // 8 curated series for the live theme-aware Hero workspace preview
  const heroShelfSeries = useMemo(() => {
    const specs: Array<{ needle: string; label: string; owned: number; total: number; done?: boolean }> = [
      { needle: 'Волейбол', label: 'Волейбол!', owned: 6, total: 6, done: true },
      { needle: 'Атака на титанов', label: 'Атака на титанов', owned: 6, total: 17 },
      { needle: 'Берсерк', label: 'Берсерк', owned: 10, total: 15 },
      { needle: 'Кайдзю', label: 'Кайдзю № 8', owned: 1, total: 1, done: true },
      { needle: 'Человек-бензопила', label: 'Человек-бензопила', owned: 16, total: 18 },
      { needle: 'Семья шпиона', label: 'Семья шпиона', owned: 7, total: 14 },
      { needle: 'Монолог фармацевта', label: 'Монолог фармацевта', owned: 9, total: 12 },
      { needle: 'Созданный в бездне', label: 'Созданный в бездне', owned: 8, total: 11 },
    ];

    const picked: Array<{
      vol: MangaVolume;
      title: string;
      owned: number;
      total: number;
      done: boolean;
    }> = [];
    const usedSeries = new Set<string>();

    for (const spec of specs) {
      const match = volumes.find(
        (v) =>
          v.c &&
          (v.series || v.t).toLowerCase().includes(spec.needle.toLowerCase()) &&
          getVolumeNumberValue(v) === 1
      );
      if (match) {
        const key = (match.series || match.t).toLowerCase();
        if (!usedSeries.has(key)) {
          usedSeries.add(key);
          picked.push({
            vol: match,
            title: match.series || spec.label,
            owned: spec.owned,
            total: spec.total,
            done: Boolean(spec.done),
          });
        }
      }
    }

    if (picked.length < 8) {
      const fallbackCounts = [
        { owned: 4, total: 6, done: false },
        { owned: 5, total: 5, done: true },
        { owned: 3, total: 9, done: false },
        { owned: 7, total: 10, done: false },
      ];
      let fbIdx = 0;
      for (const v of volumes) {
        if (picked.length >= 8) break;
        if (!v.c) continue;
        const key = (v.series || v.t).toLowerCase();
        if (usedSeries.has(key)) continue;
        usedSeries.add(key);
        const fb = fallbackCounts[fbIdx % fallbackCounts.length];
        fbIdx += 1;
        picked.push({
          vol: v,
          title: v.series || v.t,
          owned: fb.owned,
          total: fb.total,
          done: fb.done,
        });
      }
    }

    return picked.slice(0, 8);
  }, [volumes]);

  // Curated 6 volumes from distinct series for the live catalog strip
  const showcaseVolumes = useMemo(() => {
    const preferred = [
      'Человек-бензопила',
      'Монолог фармацевта',
      'Атака на титанов',
      'Созданный в бездне',
      'Берсерк',
      'Магическая битва',
    ];
    const picked: MangaVolume[] = [];
    const usedSeries = new Set<string>();

    for (const needle of preferred) {
      const match = volumes.find(
        (v) =>
          v.c &&
          (v.series || v.t).toLowerCase().includes(needle.toLowerCase()) &&
          getVolumeNumberValue(v) === 1
      );
      if (match) {
        const key = (match.series || match.t).toLowerCase();
        if (!usedSeries.has(key)) {
          usedSeries.add(key);
          picked.push(match);
        }
      }
    }

    for (const v of volumes) {
      if (picked.length >= 6) break;
      if (!v.c) continue;
      const key = (v.series || v.t).toLowerCase();
      if (usedSeries.has(key)) continue;
      usedSeries.add(key);
      picked.push(v);
    }

    return picked.slice(0, 6);
  }, [volumes]);

  // Real 4-volume sequential series preview for Bento card 01
  const sampleSeriesVols = useMemo(() => {
    const bySeries = new Map<string, MangaVolume[]>();
    for (const v of volumes) {
      if (!v.c || !v.series) continue;
      const key = v.series.trim();
      const arr = bySeries.get(key) || [];
      arr.push(v);
      bySeries.set(key, arr);
    }
    const preferred = ['Человек-бензопила', 'Атака на титанов', 'Монолог фармацевта'];
    for (const name of preferred) {
      for (const [k, list] of bySeries.entries()) {
        if (k.toLowerCase().includes(name.toLowerCase()) && list.length >= 4) {
          return [...list]
            .sort((a, b) => getVolumeNumberValue(a) - getVolumeNumberValue(b))
            .slice(0, 4);
        }
      }
    }
    for (const list of bySeries.values()) {
      if (list.length >= 4) {
        return [...list]
          .sort((a, b) => getVolumeNumberValue(a) - getVolumeNumberValue(b))
          .slice(0, 4);
      }
    }
    return showcaseVolumes.slice(0, 4);
  }, [volumes, showcaseVolumes]);

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onSignInGoogle();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Введите корректный адрес электронной почты.');
      return;
    }

    try {
      if (mode === 'reset') {
        await onResetPassword(trimmedEmail);
        setInfoMsg('Письмо для сброса пароля отправлено. Проверьте почту.');
        return;
      }

      if (mode === 'link') {
        await onSendEmailLink(trimmedEmail);
        setInfoMsg(
          `Ссылка для входа отправлена на ${trimmedEmail}. Откройте письмо и перейдите по ссылке (проверьте также папку «Спам»).`
        );
        return;
      }

      if (password.length < 6) {
        setErrorMsg('Пароль должен содержать минимум 6 символов.');
        return;
      }

      if (mode === 'login') {
        await onSignInEmail(trimmedEmail, password);
      } else {
        await onRegisterEmail(trimmedEmail, password, displayName.trim());
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111318] transition-colors duration-150 dark:bg-[#0D0F12] dark:text-[#F3F5F8]">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E4E7EC] bg-[#F8F9FA]/92 backdrop-blur-md dark:border-[#232832] dark:bg-[#0D0F12]/92">
        <div className="mx-auto flex h-14 max-w-[1260px] items-center justify-between gap-4 px-4 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-xl font-bold tracking-tight text-[#111318] transition-colors hover:text-[#D93829] whitespace-nowrap shrink-0 dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
          >
            ramen
          </a>

          {/* Zone 2: Concise on-page section links */}
          <nav
            aria-label="Разделы страницы"
            className="hidden items-center gap-7 text-sm font-medium text-[#525866] md:flex dark:text-[#949BA8]"
          >
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="transition-colors hover:text-[#111318] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#F3F5F8]"
            >
              Возможности
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('catalog-preview')}
              className="transition-colors hover:text-[#111318] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#F3F5F8]"
            >
              База изданий
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('auth-section')}
              className="transition-colors hover:text-[#111318] hover:underline hover:underline-offset-4 whitespace-nowrap shrink-0 dark:hover:text-[#F3F5F8]"
            >
              Личный кабинет
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-[#111318] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#232832] whitespace-nowrap shrink-0 sm:min-h-0 dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
            >
              Войти
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="mx-auto max-w-[1260px] px-4 sm:px-6 lg:px-8">
        {/* Hero Split */}
        <section className="pt-7 pb-10 sm:pt-14 sm:pb-12 lg:pt-18 lg:pb-16">
          <div className="grid grid-cols-1 items-center gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-10">
            {/* Editorial Copy Column */}
            <div className="flex flex-col justify-between lg:col-span-5">
              <div>
                <p className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                  <span>Каталог печатной манги</span>
                  <span aria-hidden="true">·</span>
                  <span>Онлайн-коллекция</span>
                </p>

                <h1 className="mt-4 text-[clamp(1.75rem,6.5vw,2.2rem)] leading-[1.08] font-bold tracking-tight text-[#111318] [text-wrap:balance] sm:mt-5 sm:text-[clamp(2.2rem,3.6vw,3.35rem)] sm:leading-[1.06] dark:text-[#F3F5F8]">
                  Вся ваша печатная манга — в одном каталоге
                </h1>

                <p className="mt-4 max-w-[50ch] text-[15px] leading-relaxed text-[#525866] sm:mt-5 sm:text-base dark:text-[#949BA8]">
                  Отмечайте собранные тома, находите недостающие выпуски серий, ведите журнал
                  прочтения с оценками и синхронизируйте полку между устройствами.
                </p>

                <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToSection('auth-section')}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-[#D93829] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#BD2B1D] whitespace-nowrap shrink-0 sm:w-auto dark:bg-[#F05243] dark:hover:bg-[#D93829]"
                  >
                    <span>Войти в аккаунт</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSection('features')}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#D8DCE3] bg-white px-5 py-3 text-sm font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] whitespace-nowrap shrink-0 sm:w-auto dark:border-[#2A303C] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:hover:bg-[#1B1F27]"
                  >
                    <span>О возможностях</span>
                  </button>
                </div>
              </div>

              <div className="mt-6 border-t border-[#E4E7EC] pt-4 text-xs text-[#646B7A] sm:mt-8 sm:pt-5 dark:border-[#232832] dark:text-[#8B93A3]">
                <p>
                  Вход через Google или электронную почту · Доступно в светлой и тёмной теме ·
                  Без рекламы
                </p>
              </div>
            </div>

            {/* Live Theme-Reactive Workspace Preview */}
            <div className="lg:col-span-7">
              <div
                aria-label="Интерактивный макет интерфейса коллекции ramen"
                className="overflow-hidden rounded-2xl border border-[#E4E7EC] bg-[#F8F9FA] shadow-[0_14px_38px_-22px_rgba(17,19,24,0.18)] transition-colors duration-200 dark:border-[#232832] dark:bg-[#0D0F12] dark:shadow-[0_18px_44px_-22px_rgba(0,0,0,0.65)]"
              >
                <div className="flex min-h-0 sm:min-h-[430px]">
                  {/* Miniature Sidebar */}
                  <aside className="hidden w-[144px] shrink-0 flex-col justify-between border-r border-[#E4E7EC] bg-white transition-colors duration-200 sm:flex dark:border-[#232832] dark:bg-[#15181E]">
                    <div>
                      <div className="flex h-10 items-center px-3.5">
                        <span className="text-[13px] font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                          ramen
                        </span>
                      </div>

                      <div className="space-y-3 p-2 text-[10.5px] select-none">
                        <div className="flex items-center gap-2 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                          <Home className="h-3 w-3 shrink-0 opacity-75" />
                          <span className="truncate">Главная</span>
                        </div>

                        <div className="space-y-0.5">
                          <p className="px-2 pb-0.5 text-[9px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                            Каталог
                          </p>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <BookOpen className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Произведения</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              {catalogLoading ? '—' : volumes.length}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Users className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Авторы</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              {catalogLoading ? '—' : totalAuthors}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Building2 className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Издательства</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              {catalogLoading ? '—' : totalPublishers}
                            </span>
                          </div>
                        </div>

                        <div className="space-y-0.5">
                          <p className="px-2 pb-0.5 text-[9px] font-medium text-[#646B7A] dark:text-[#8B93A3]">
                            Моя полка
                          </p>
                          <div className="flex items-center justify-between gap-1 rounded-md bg-[#111318] px-2 py-1 font-medium text-white dark:bg-[#F3F5F8] dark:text-[#111318]">
                            <span className="flex items-center gap-2 truncate">
                              <Check className="h-3 w-3 shrink-0" />
                              <span className="truncate">Коллекция</span>
                            </span>
                            <span className="font-mono text-[9.5px] tabular-nums opacity-85">
                              60
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Bookmark className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Прочитанное</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              24
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Heart className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Желаемое</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              12
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Layers className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Докупить</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              18
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 rounded-md px-2 py-1 text-[#525866] dark:text-[#949BA8]">
                            <span className="flex items-center gap-2 truncate">
                              <Library className="h-3 w-3 shrink-0 opacity-75" />
                              <span className="truncate">Карта серий</span>
                            </span>
                            <span className="font-mono text-[9.5px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              8
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 px-2.5 py-2.5 select-none">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#D93829]/12 text-[10px] font-bold text-[#D93829] dark:bg-[#F05243]/15 dark:text-[#F05243]">
                        R
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[10px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                          Коллекционер
                        </p>
                        <p className="truncate font-mono text-[9px] text-[#646B7A] dark:text-[#8B93A3]">
                          @collector
                        </p>
                      </div>
                    </div>
                  </aside>

                  {/* Miniature Main Workspace */}
                  <div className="flex min-w-0 flex-1 flex-col">
                    {/* Top Mini Header with real theme toggle */}
                    <div className="flex h-10 items-center justify-between gap-3 border-b border-[#E4E7EC] bg-white px-3.5 transition-colors duration-200 dark:border-[#232832] dark:bg-[#15181E]">
                      <span className="text-[13px] font-bold tracking-tight text-[#111318] sm:hidden dark:text-[#F3F5F8]">
                        ramen
                      </span>
                      <div className="hidden max-w-[230px] flex-1 items-center justify-between rounded-md border border-[#E4E7EC] bg-[#F8F9FA] px-2.5 py-1 text-[10px] text-[#646B7A] select-none sm:flex dark:border-[#232832] dark:bg-[#0D0F12] dark:text-[#8B93A3]">
                        <span className="flex items-center gap-1.5 truncate">
                          <Search className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">Поиск манги, авторов, ISBN...</span>
                        </span>
                        <span className="rounded border border-[#E4E7EC] px-1 font-mono text-[8.5px] dark:border-[#2A303C]">
                          /
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={onToggleTheme}
                        title={
                          theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'
                        }
                        aria-label={
                          theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'
                        }
                        className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#E4E7EC] bg-[#F8F9FA] px-2 text-[10px] font-medium text-[#525866] transition-colors hover:border-[#CFD5DF] hover:text-[#111318] whitespace-nowrap shrink-0 dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#949BA8] dark:hover:border-[#3A4150] dark:hover:text-[#F3F5F8]"
                      >
                        {theme === 'dark' ? (
                          <>
                            <Sun className="h-3 w-3" />
                            <span>Светлая</span>
                          </>
                        ) : (
                          <>
                            <Moon className="h-3 w-3" />
                            <span>Тёмная</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Shelf Content Area */}
                    <div className="flex-1 p-3.5 sm:p-4">
                      <div className="flex items-end justify-between gap-2 border-b border-[#ECEEF2] pb-2.5 select-none dark:border-[#232832]">
                        <div>
                          <div className="flex items-baseline gap-1.5">
                            <p className="text-sm font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                              Коллекция
                            </p>
                            <span className="font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                              60
                            </span>
                          </div>
                          <p className="text-[10px] text-[#646B7A] dark:text-[#8B93A3]">
                            Тома и серии на вашей физической полке
                          </p>
                        </div>

                        <div className="hidden items-center gap-1.5 text-[9.5px] text-[#525866] md:flex dark:text-[#949BA8]">
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#E4E7EC] bg-white px-2 py-1 dark:border-[#232832] dark:bg-[#15181E]">
                            <SlidersHorizontal className="h-2.5 w-2.5" />
                            <span>Фильтры</span>
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-[#E4E7EC] bg-white px-2 py-1 dark:border-[#232832] dark:bg-[#15181E]">
                            <ArrowUpDown className="h-2.5 w-2.5" />
                            <span>А–Я</span>
                          </span>
                        </div>
                      </div>

                      {/* Real Manga Series Grid */}
                      <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                        {catalogLoading || heroShelfSeries.length === 0
                          ? Array.from({ length: 8 }).map((_, i) => (
                              <div key={i} className="space-y-1.5">
                                <div className="aspect-[2/3] w-full animate-pulse rounded-lg bg-[#E4E7EC] dark:bg-[#1B1F27]" />
                                <div className="h-2.5 w-3/4 rounded bg-[#E4E7EC] dark:bg-[#1B1F27]" />
                              </div>
                            ))
                          : heroShelfSeries.map((item, idx) => (
                              <div
                                key={item.vol.id}
                                className={idx >= 6 ? 'hidden sm:block' : ''}
                              >
                                <div className="relative aspect-[2/3] overflow-hidden rounded-lg border border-[#E4E7EC] bg-[#ECEEF2] dark:border-[#232832] dark:bg-[#1B1F27]">
                                  <MangaCover
                                    volume={item.vol}
                                    variant="strip"
                                    priority
                                    className="h-full w-full"
                                  />
                                  <div
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
                                  />
                                  {item.done && (
                                    <span
                                      aria-hidden="true"
                                      className="absolute bottom-1.5 left-1.5 flex h-4 w-4 items-center justify-center rounded bg-[#16A34A] text-white"
                                    >
                                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                                    </span>
                                  )}
                                  <span className="absolute right-1.5 bottom-1.5 font-mono text-[9.5px] font-semibold text-white tabular-nums drop-shadow-sm">
                                    {item.owned}/{item.total}
                                  </span>
                                </div>
                                <p className="mt-1 truncate text-[10px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                                  {item.title}
                                </p>
                                <p className="text-[9px] text-[#646B7A] dark:text-[#8B93A3]">
                                  Серия
                                </p>
                              </div>
                            ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-Column Quantitative Proof Strip */}
          <dl className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 border-y border-[#E4E7EC] py-6 sm:mt-10 sm:gap-x-6 sm:gap-y-6 sm:py-7 lg:grid-cols-4 dark:border-[#232832]">
            <div>
              <dt className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Печатных изданий
              </dt>
              <dd className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#111318] tabular-nums sm:text-3xl dark:text-[#F3F5F8]">
                {catalogLoading ? '—' : volumes.length}
              </dd>
              <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                с ISBN, переплётом и числом страниц
              </p>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Серий и ваншотов
              </dt>
              <dd className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#111318] tabular-nums sm:text-3xl dark:text-[#F3F5F8]">
                {catalogLoading ? '—' : totalSeries}
              </dd>
              <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                автоматический учёт пропущенных томов
              </p>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Авторов и художников
              </dt>
              <dd className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#111318] tabular-nums sm:text-3xl dark:text-[#F3F5F8]">
                {catalogLoading ? '—' : totalAuthors}
              </dd>
              <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                библиография с группировкой по сериям
              </p>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Издательств
              </dt>
              <dd className="mt-1.5 font-mono text-2xl font-bold tracking-tight text-[#111318] tabular-nums sm:text-3xl dark:text-[#F3F5F8]">
                {catalogLoading ? '—' : totalPublishers}
              </dd>
              <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                актуальные российские печатные линейки
              </p>
            </div>
          </dl>
        </section>

        {/* Section 2: Asymmetric Bento Capabilities */}
        <section id="features" className="scroll-mt-20 py-8 sm:py-10 lg:py-14">
          <div className="mb-6 sm:mb-8">
            <p className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
              Возможности сервиса
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#111318] sm:text-3xl dark:text-[#F3F5F8]">
              Спроектировано для бумажных коллекций
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-12">
            {/* 01: Wide card with real series cover strip */}
            <article className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-5 sm:p-8 lg:col-span-7 dark:border-[#232832] dark:bg-[#15181E]">
              <div>
                <p className="font-mono text-xs font-semibold text-[#D93829] dark:text-[#F05243]">
                  01
                </p>
                <h3 className="mt-2 text-lg font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                  Умная полка и список «Докупить»
                </h3>
                <p className="mt-2 max-w-[54ch] text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  Добавляйте книги в коллекцию или в «Желаемое» одним кликом. Как только вы начали
                  собирать серию, ramen сам подскажет, каких томов не хватает до полного комплекта.
                </p>
              </div>

              {sampleSeriesVols.length > 0 && (
                <div className="grid grid-cols-4 gap-2 pt-2 sm:gap-3">
                  {sampleSeriesVols.map((vol, idx) => {
                    const isMissingPreview = idx === 3;
                    return (
                      <div key={vol.id} className="text-left">
                        <div
                          className={`relative aspect-[2/3] overflow-hidden rounded-lg bg-[#ECEEF2] dark:bg-[#1B1F27] ${
                            isMissingPreview ? 'opacity-55' : ''
                          }`}
                        >
                          <MangaCover
                            volume={vol}
                            variant="card"
                            className="h-full w-full"
                          />
                        </div>
                        <p className="mt-2 truncate font-mono text-xs text-[#525866] dark:text-[#949BA8]">
                          {isMissingPreview ? 'Докупить' : formatVolumeBadge(vol) || `Том ${idx + 1}`}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>

            {/* 02: Shelf Statistics */}
            <article className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-6 sm:p-8 lg:col-span-5 dark:border-[#232832] dark:bg-[#15181E]">
              <div>
                <p className="font-mono text-xs font-semibold text-[#D93829] dark:text-[#F05243]">
                  02
                </p>
                <h3 className="mt-2 text-lg font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                  Подробная статистика полки
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  Следите за прогрессом по каждой серии, объёмом коллекции в страницах, метрах
                  корешков и весе, а также распределением по жанрам и издательствам.
                </p>
              </div>

              <div className="space-y-4 border-t border-[#ECEEF2] pt-5 dark:border-[#232832]">
                {/* Compact physical shelf metrics example */}
                <div className="grid grid-cols-2 gap-4 border-b border-[#ECEEF2] pb-4 dark:border-[#232832]">
                  <div>
                    <p className="text-xs text-[#646B7A] dark:text-[#8B93A3]">Физическая полка</p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                      60 томов
                    </p>
                    <p className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                      ≈ 1.3 м · 24.8 кг
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#646B7A] dark:text-[#8B93A3]">Объём страниц</p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[#111318] tabular-nums dark:text-[#F3F5F8]">
                      14280 стр.
                    </p>
                    <p className="font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                      68% собрано в сериях
                    </p>
                  </div>
                </div>

                {/* Series completion progress bars example */}
                <div className="space-y-2.5">
                  {[
                    { name: 'Волейбол!', ratio: '6/6', pct: 100, done: true },
                    { name: 'Человек-бензопила', ratio: '16/18', pct: 89, done: false },
                    { name: 'Берсерк', ratio: '10/15', pct: 67, done: false },
                    { name: 'Семья шпиона', ratio: '7/14', pct: 50, done: false },
                  ].map((item) => (
                    <div key={item.name} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2 text-[13px]">
                        <span className="truncate font-medium text-[#111318] dark:text-[#F3F5F8]">
                          {item.name}
                        </span>
                        <span className="shrink-0 font-mono text-xs text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                          {item.ratio} · {item.pct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#ECEEF2] dark:bg-[#222731]">
                        <div
                          className={`h-full rounded-full ${
                            item.done
                              ? 'bg-[#15803D] dark:bg-[#22C55E]'
                              : 'bg-[#D93829] dark:bg-[#F05243]'
                          }`}
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </article>

            {/* 03: Reading Log & Ratings */}
            <article className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-6 sm:p-8 lg:col-span-5 dark:border-[#232832] dark:bg-[#15181E]">
              <div>
                <p className="font-mono text-xs font-semibold text-[#D93829] dark:text-[#F05243]">
                  03
                </p>
                <h3 className="mt-2 text-lg font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                  Журнал прочтения и личные оценки
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  Ставьте томам оценки по десятибалльной шкале, фиксируйте даты прочтения и
                  собирайте визуальную историю чтения в профиле.
                </p>
              </div>

              <div className="flex h-24 items-end justify-between gap-1.5 border-t border-[#ECEEF2] pt-5 dark:border-[#232832]">
                {[12, 16, 12, 22, 28, 38, 56, 76, 94, 84].map((h, i) => (
                  <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                    <div
                      className={`w-full rounded-t-sm ${
                        i >= 8
                          ? 'bg-[#D93829] dark:bg-[#F05243]'
                          : 'bg-[#111318]/80 dark:bg-[#949BA8]'
                      }`}
                      style={{ height: `${h}%` }}
                    />
                    <span className="font-mono text-[10px] text-[#646B7A] dark:text-[#8B93A3] tabular-nums">
                      {i + 1}
                    </span>
                  </div>
                ))}
              </div>
            </article>

            {/* 04: Cloud Sync */}
            <article className="flex flex-col justify-between gap-6 rounded-2xl border border-[#E4E7EC] bg-white p-6 sm:p-8 lg:col-span-7 dark:border-[#232832] dark:bg-[#15181E]">
              <div>
                <p className="font-mono text-xs font-semibold text-[#D93829] dark:text-[#F05243]">
                  04
                </p>
                <h3 className="mt-2 text-lg font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
                  Онлайн-профиль с мгновенной синхронизацией
                </h3>
                <p className="mt-2 max-w-[56ch] text-sm leading-relaxed text-[#525866] dark:text-[#949BA8]">
                  Отмечайте покупки в книжном магазине прямо с телефона — изменения сразу появятся
                  на компьютере. Все данные профиля привязаны к вашему защищённому аккаунту.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-[#ECEEF2] pt-5 sm:grid-cols-3 dark:border-[#232832]">
                <div>
                  <p className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Google и почта
                  </p>
                  <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                    Удобный вход без лишних шагов
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Облачное хранение
                  </p>
                  <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                    Полка не пропадёт при смене браузера
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Личный доступ
                  </p>
                  <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">
                    Коллекцией управляете только вы
                  </p>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* Section 3: Live Catalog Preview */}
        {showcaseVolumes.length > 0 && (
          <section id="catalog-preview" className="scroll-mt-20 py-8 sm:py-10 lg:py-14">
            <div className="mb-6 flex flex-col items-start gap-2 border-b border-[#E4E7EC] pb-4 sm:flex-row sm:items-end sm:justify-between sm:gap-4 dark:border-[#232832]">
              <div>
                <p className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                  Из базы изданий
                </p>
                <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[#111318] sm:text-2xl dark:text-[#F3F5F8]">
                  Тысячи печатных томов внутри каталога
                </h2>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection('auth-section')}
                className="inline-flex items-center gap-1.5 py-1 text-xs font-semibold text-[#D93829] hover:underline whitespace-nowrap shrink-0 sm:py-0 dark:text-[#F05243]"
              >
                <span>Открыть после входа</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-6">
              {showcaseVolumes.map((vol) => (
                <div key={vol.id} className="flex flex-col text-left">
                  <div className="aspect-[2/3] w-full overflow-hidden rounded-lg bg-[#ECEEF2] dark:bg-[#181C23]">
                    <MangaCover
                      volume={vol}
                      variant="card"
                      className="h-full w-full"
                    />
                  </div>
                  <p className="mt-2.5 line-clamp-2 text-[13px] font-semibold leading-snug text-[#111318] dark:text-[#F3F5F8]">
                    {vol.t}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    {vol.pub || vol.a}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Section 4: Direct Sign-In / Registration Band */}
        <section
          id="auth-section"
          className="scroll-mt-20 border-t border-[#E4E7EC] py-10 sm:py-14 lg:py-20 dark:border-[#232832]"
        >
          <div className="grid grid-cols-1 items-start gap-8 sm:gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Left Value Summary */}
            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                Личный кабинет
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#111318] [text-wrap:balance] sm:text-4xl dark:text-[#F3F5F8]">
                Войдите и начните собирать свою полку
              </h2>
              <p className="mt-4 max-w-[48ch] text-sm leading-relaxed text-[#525866] sm:text-base dark:text-[#949BA8]">
                После входа откроются личная полка, список «Докупить», история прочтения, оценки и
                подробная статистика.
              </p>

              <dl className="mt-8 divide-y divide-[#E4E7EC] border-y border-[#E4E7EC] dark:divide-[#232832] dark:border-[#232832]">
                <div className="py-4">
                  <dt className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Мгновенный старт через Google
                  </dt>
                  <dd className="mt-1 text-xs leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    Профиль создаётся автоматически, а синхронизация включается сразу после входа.
                  </dd>
                </div>
                <div className="py-4">
                  <dt className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Вход по почте — с паролем или по ссылке
                  </dt>
                  <dd className="mt-1 text-xs leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    Войдите по одноразовой ссылке из письма без пароля или зарегистрируйтесь с
                    паролем.
                  </dd>
                </div>
                <div className="py-4">
                  <dt className="text-sm font-semibold text-[#111318] dark:text-[#F3F5F8]">
                    Полный каталог после авторизации
                  </dt>
                  <dd className="mt-1 text-xs leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    Произведения, авторы, издательства, поиск по ISBN и ваша личная полка доступны
                    сразу после входа в аккаунт.
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Inline Auth Card */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-[#E4E7EC] bg-white p-5 sm:p-8 dark:border-[#232832] dark:bg-[#15181E]">
                {mode !== 'reset' ? (
                  <div className="mb-6 grid grid-cols-3 rounded-lg bg-[#F2F4F7] p-1 dark:bg-[#1B1F27]">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`min-h-[38px] rounded-md px-1.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-0 sm:px-2 sm:text-[13px] ${
                        mode === 'login'
                          ? 'bg-white text-[#111318] shadow-xs dark:bg-[#15181E] dark:text-[#F3F5F8]'
                          : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                      }`}
                    >
                      Вход
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('link');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`min-h-[38px] rounded-md px-1.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-0 sm:px-2 sm:text-[13px] ${
                        mode === 'link'
                          ? 'bg-white text-[#111318] shadow-xs dark:bg-[#15181E] dark:text-[#F3F5F8]'
                          : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                      }`}
                    >
                      По ссылке
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className={`min-h-[38px] rounded-md px-1.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-0 sm:px-2 sm:text-[13px] ${
                        mode === 'register'
                          ? 'bg-white text-[#111318] shadow-xs dark:bg-[#15181E] dark:text-[#F3F5F8]'
                          : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                      }`}
                    >
                      Регистрация
                    </button>
                  </div>
                ) : (
                  <div className="mb-5">
                    <h3 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
                      Восстановление пароля
                    </h3>
                    <p className="mt-1 text-[13px] text-[#525866] dark:text-[#949BA8]">
                      Укажите почту аккаунта — отправим ссылку для сброса пароля.
                    </p>
                  </div>
                )}

                {mode !== 'reset' && (
                  <>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={handleGoogleClick}
                      className="flex w-full min-h-[44px] items-center justify-center gap-2.5 rounded-lg border border-[#D8DCE3] bg-white px-4 py-2.5 text-sm font-semibold text-[#111318] transition-colors hover:bg-[#F2F4F7] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                    >
                      {authBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <GoogleLogo className="h-4 w-4" />
                      )}
                      <span>Продолжить через Google</span>
                    </button>

                    <div className="my-5 flex items-center gap-3">
                      <span className="h-px flex-1 bg-[#E4E7EC] dark:bg-[#232832]" />
                      <span className="text-xs font-medium text-[#646B7A] dark:text-[#8B93A3]">
                        {mode === 'link' ? 'или ссылка на почту' : 'или по почте'}
                      </span>
                      <span className="h-px flex-1 bg-[#E4E7EC] dark:bg-[#232832]" />
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-[#D93829]/30 bg-[#D93829]/8 p-3 text-[13px] text-[#B42318] dark:text-[#FCA5A5]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div className="mb-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-[13px] text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <form onSubmit={handleFormSubmit} className="space-y-4">
                  {mode === 'register' && (
                    <div>
                      <label
                        htmlFor="landing-name"
                        className="mb-1.5 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]"
                      >
                        Имя в профиле
                      </label>
                      <input
                        id="landing-name"
                        type="text"
                        maxLength={80}
                        autoComplete="name"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Например, Алексей"
                        className="w-full rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3.5 py-2.5 text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="landing-email"
                      className="mb-1.5 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]"
                    >
                      Электронная почта
                    </label>
                    <input
                      id="landing-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] px-3.5 py-2.5 text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                    />
                    {mode === 'link' && (
                      <p className="mt-2 text-[13px] leading-relaxed text-[#525866] dark:text-[#949BA8]">
                        Пришлём одноразовую ссылку на почту — сможете войти или создать аккаунт без
                        пароля.
                      </p>
                    )}
                  </div>

                  {(mode === 'login' || mode === 'register') && (
                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="landing-password"
                          className="text-[13px] font-medium text-[#525866] dark:text-[#949BA8]"
                        >
                          Пароль
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMode('reset');
                              setErrorMsg(null);
                              setInfoMsg(null);
                            }}
                            className="py-1 text-xs font-medium text-[#D93829] hover:underline sm:py-0 dark:text-[#F05243]"
                          >
                            Забыли пароль?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="landing-password"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Минимум 6 символов"
                          className="w-full rounded-lg border border-[#D8DCE3] bg-[#F8F9FA] py-2.5 pr-11 pl-3.5 text-base text-[#111318] focus:border-[#D93829] focus:bg-white focus:outline-none sm:pr-10 sm:text-sm dark:border-[#2A303C] dark:bg-[#0D0F12] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((s) => !s)}
                          aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                          className="absolute top-1/2 right-1.5 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded text-[#646B7A] hover:text-[#111318] sm:right-2.5 sm:h-auto sm:w-auto sm:p-1 dark:hover:text-[#F3F5F8]"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[#D93829] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#BD2B1D] disabled:opacity-60 dark:bg-[#F05243] dark:hover:bg-[#D93829]"
                  >
                    {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>
                      {mode === 'login'
                        ? 'Войти'
                        : mode === 'link'
                          ? 'Отправить ссылку для входа'
                          : mode === 'register'
                            ? 'Создать аккаунт'
                            : 'Отправить письмо'}
                    </span>
                  </button>

                  {mode === 'reset' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setErrorMsg(null);
                        setInfoMsg(null);
                      }}
                      className="w-full py-1.5 text-center text-xs font-medium text-[#525866] hover:text-[#111318] sm:py-0 dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
                    >
                      Вернуться ко входу
                    </button>
                  )}
                </form>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-[#E4E7EC] dark:border-[#232832]">
        <div className="mx-auto flex max-w-[1260px] flex-col items-start justify-between gap-4 px-4 pt-7 pb-[calc(1.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:items-center sm:px-6 sm:py-7 lg:px-8">
          <div className="flex items-center gap-3 text-xs text-[#646B7A] dark:text-[#8B93A3]">
            <span className="text-sm font-bold tracking-tight text-[#111318] dark:text-[#F3F5F8]">
              ramen
            </span>
            <span aria-hidden="true">·</span>
            <span>© 2026 YobaTek Systems Corp.</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#525866] dark:text-[#949BA8]">
            <button
              type="button"
              onClick={() => scrollToSection('features')}
              className="py-1 transition-colors hover:text-[#111318] sm:py-0 dark:hover:text-[#F3F5F8]"
            >
              Возможности
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('catalog-preview')}
              className="py-1 transition-colors hover:text-[#111318] sm:py-0 dark:hover:text-[#F3F5F8]"
            >
              База изданий
            </button>
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="py-1 transition-colors hover:text-[#111318] sm:py-0 dark:hover:text-[#F3F5F8]"
            >
              Войти
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 py-1 transition-colors hover:text-[#111318] sm:py-0 dark:hover:text-[#F3F5F8]"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
