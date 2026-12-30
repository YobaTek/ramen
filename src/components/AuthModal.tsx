import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  RefreshCw,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { formatFirebaseAuthError } from '../hooks/useAuth';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  authBusy: boolean;
  pendingEmailLink: boolean;
  onSignInGoogle: () => Promise<User>;
  onSignInEmail: (email: string, password: string) => Promise<User>;
  onRegisterEmail: (email: string, password: string, displayName: string) => Promise<User>;
  onSendEmailLink: (email: string) => Promise<void>;
  onCompleteEmailLink: (email: string) => Promise<User>;
  onCancelEmailLink: () => void;
  onResetPassword: (email: string) => Promise<void>;
  onResendVerification: () => Promise<void>;
  onRefreshVerification: () => Promise<boolean>;
  onSignOut: () => Promise<void>;
}

type AuthMode = 'login' | 'link' | 'register' | 'reset';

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

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  user,
  authBusy,
  pendingEmailLink,
  onSignInGoogle,
  onSignInEmail,
  onRegisterEmail,
  onSendEmailLink,
  onCompleteEmailLink,
  onCancelEmailLink,
  onResetPassword,
  onResendVerification,
  onRefreshVerification,
  onSignOut,
}) => {
  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setInfoMsg(null);
      setPassword('');
    }
  }, [open, mode, pendingEmailLink]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;

  const needsVerification = Boolean(user && !user.emailVerified);

  const handleGoogleClick = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const signedUser = await onSignInGoogle();
      if (signedUser.emailVerified) {
        onClose();
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const handleCompletePendingLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Введите корректный адрес электронной почты.');
      return;
    }

    try {
      await onCompleteEmailLink(trimmedEmail);
      onClose();
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMsg('Введите корректный адрес электронной почты.');
      return;
    }

    try {
      if (mode === 'link') {
        await onSendEmailLink(trimmedEmail);
        setInfoMsg(
          `Ссылка для входа отправлена на ${trimmedEmail}. Откройте письмо и перейдите по ссылке (проверьте также папку «Спам»).`
        );
        return;
      }

      if (mode === 'reset') {
        await onResetPassword(trimmedEmail);
        setInfoMsg('Письмо со ссылкой для сброса пароля отправлено на вашу почту.');
        return;
      }

      if (password.length < 6) {
        setErrorMsg('Пароль должен содержать минимум 6 символов.');
        return;
      }

      if (mode === 'login') {
        const signedUser = await onSignInEmail(trimmedEmail, password);
        if (signedUser.emailVerified) {
          onClose();
        }
      } else {
        await onRegisterEmail(trimmedEmail, password, displayName);
        setInfoMsg('Письмо для подтверждения отправлено на почту.');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const handleCheckVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const verified = await onRefreshVerification();
      if (verified) {
        onClose();
      } else {
        setErrorMsg('Почта пока не подтверждена. Перейдите по ссылке из письма и нажмите снова.');
      }
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  const handleResend = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      await onResendVerification();
      setInfoMsg('Письмо отправлено повторно. Проверьте также папку «Спам».');
    } catch (err) {
      setErrorMsg(formatFirebaseAuthError(err));
    }
  };

  return (
    <div
      className="animate-overlay-fade fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Авторизация"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-in max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#E4E7EC] bg-white shadow-2xl dark:border-[#262B35] dark:bg-[#15181E]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E4E7EC] px-4 py-3.5 sm:px-6 sm:py-4 dark:border-[#232832]">
          <div>
            <h2 className="text-base font-bold text-[#111318] dark:text-[#F3F5F8]">
              {pendingEmailLink
                ? 'Завершение входа по ссылке'
                : needsVerification
                  ? 'Подтверждение почты'
                  : mode === 'login'
                    ? 'Вход в аккаунт'
                    : mode === 'link'
                      ? 'Вход без пароля'
                      : mode === 'register'
                        ? 'Регистрация'
                        : 'Восстановление пароля'}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#646B7A] dark:text-[#8B93A3]">
              {pendingEmailLink
                ? 'Укажите почту, на которую пришло письмо со ссылкой'
                : needsVerification
                  ? 'Подтвердите адрес, чтобы включить синхронизацию'
                  : 'Синхронизация коллекции, оценок и профиля в облаке'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] sm:h-auto sm:w-auto sm:rounded-md sm:p-1.5 dark:hover:bg-[#222731] dark:hover:text-[#F3F5F8]"
          >
            <X className="h-5 w-5 sm:h-4 sm:w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {pendingEmailLink ? (
            <form onSubmit={handleCompletePendingLink} className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-[#E4E7EC] bg-[#F8F9FA] p-4 text-[13px] leading-relaxed text-[#525866] dark:border-[#262B35] dark:bg-[#0F1217] dark:text-[#949BA8]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#D93829] dark:text-[#F05243]" />
                <div>
                  Вы открыли ссылку входа на новом устройстве или в другом браузере. Для
                  безопасности подтвердите ваш email, чтобы завершить вход.
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                  Электронная почта
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  autoComplete="email"
                  className="h-11 w-full rounded-lg border border-[#D8DCE3] bg-white px-3 text-base text-[#111318] focus:border-[#D93829] focus:outline-none sm:h-9 sm:text-sm dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-[#D93829]/30 bg-[#D93829]/8 px-3 py-2.5 text-[13px] leading-relaxed text-[#B42318] dark:border-[#F05243]/35 dark:bg-[#F05243]/12 dark:text-[#FCA5A5]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#D93829] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#BF2F22] disabled:opacity-60 dark:bg-[#E54536] dark:hover:bg-[#D93829]"
              >
                {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Завершить вход</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onCancelEmailLink();
                  setErrorMsg(null);
                }}
                className="w-full text-center text-[13px] font-medium text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                Отмена
              </button>
            </form>
          ) : needsVerification && user ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-[#F59E0B]/35 bg-[#FEF3C7]/60 p-4 text-[13px] leading-relaxed text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[#451A03]/35 dark:text-[#FDE68A]">
                <Mail className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  Мы отправили письмо со ссылкой подтверждения на{' '}
                  <strong className="font-semibold">{user.email}</strong>. После перехода по ссылке
                  нажмите кнопку ниже.
                </div>
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-[#D93829]/30 bg-[#D93829]/8 px-3 py-2.5 text-[13px] text-[#B42318] dark:border-[#F05243]/35 dark:bg-[#F05243]/12 dark:text-[#FCA5A5]">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="flex items-start gap-2 rounded-lg border border-[#15803D]/30 bg-[#15803D]/8 px-3 py-2.5 text-[13px] text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/12 dark:text-[#86EFAC]">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{infoMsg}</span>
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={handleCheckVerification}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#D93829] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#BF2F22] disabled:opacity-60 dark:bg-[#E54536] dark:hover:bg-[#D93829]"
                >
                  {authBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>Я подтвердил почту — проверить</span>
                </button>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleResend}
                    className="text-[13px] font-medium text-[#525866] transition-colors hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
                  >
                    Отправить письмо снова
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={async () => {
                      await onSignOut();
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="text-[13px] font-medium text-[#D93829] hover:underline dark:text-[#F05243]"
                  >
                    Выйти
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Mode Switch Tabs */}
              {mode !== 'reset' && (
                <div className="grid grid-cols-3 rounded-lg border border-[#E4E7EC] bg-[#F4F5F7] p-1 dark:border-[#262B35] dark:bg-[#0F1217]">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className={`rounded-md py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                      mode === 'login'
                        ? 'bg-white text-[#111318] shadow-xs dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                        : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    Вход
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('link')}
                    className={`rounded-md py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                      mode === 'link'
                        ? 'bg-white text-[#111318] shadow-xs dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                        : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    По ссылке
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className={`rounded-md py-1.5 text-[13px] font-semibold transition-colors whitespace-nowrap ${
                      mode === 'register'
                        ? 'bg-white text-[#111318] shadow-xs dark:bg-[#1B1F27] dark:text-[#F3F5F8]'
                        : 'text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    Регистрация
                  </button>
                </div>
              )}

              {/* Google Sign-In Button */}
              {mode !== 'reset' && (
                <>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleClick}
                    className="flex h-10 w-full items-center justify-center gap-2.5 rounded-lg border border-[#D8DCE3] bg-white px-4 text-[13px] font-semibold text-[#111318] transition-colors hover:bg-[#F4F5F7] disabled:opacity-60 dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8] dark:hover:bg-[#232832]"
                  >
                    {authBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleLogo />}
                    <span>Продолжить через Google</span>
                  </button>

                  <div className="relative flex items-center">
                    <div className="flex-1 border-t border-[#E4E7EC] dark:border-[#232832]" />
                    <span className="px-3 text-xs text-[#646B7A] dark:text-[#8B93A3]">
                      {mode === 'link' ? 'или ссылка на почту' : 'или по почте'}
                    </span>
                    <div className="flex-1 border-t border-[#E4E7EC] dark:border-[#232832]" />
                  </div>
                </>
              )}

              {/* Email Form */}
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                      Имя в профиле
                    </label>
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      maxLength={80}
                      placeholder="Например, Дмитрий"
                      autoComplete="name"
                      className="h-11 w-full rounded-lg border border-[#D8DCE3] bg-white px-3 text-base text-[#111318] focus:border-[#D93829] focus:outline-none sm:h-9 sm:text-sm dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]"
                    />
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                    Электронная почта
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="h-11 w-full rounded-lg border border-[#D8DCE3] bg-white px-3 text-base text-[#111318] focus:border-[#D93829] focus:outline-none sm:h-9 sm:text-sm dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]"
                  />
                </div>

                {mode === 'link' && (
                  <p className="text-[13px] leading-relaxed text-[#525866] dark:text-[#949BA8]">
                    Пришлём одноразовую ссылку на почту — сможете войти или создать аккаунт без
                    пароля.
                  </p>
                )}

                {(mode === 'login' || mode === 'register') && (
                  <div>
                    <div className="mb-1 flex items-center justify-between">
                      <label className="block text-[13px] font-medium text-[#525866] dark:text-[#949BA8]">
                        Пароль
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => setMode('reset')}
                          className="text-xs font-medium text-[#D93829] hover:underline dark:text-[#F05243]"
                        >
                          Забыли пароль?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Минимум 6 символов"
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        className="h-11 w-full rounded-lg border border-[#D8DCE3] bg-white pr-10 pl-3 text-base text-[#111318] focus:border-[#D93829] focus:outline-none sm:h-9 sm:pr-9 sm:text-sm dark:border-[#2A303C] dark:bg-[#1B1F27] dark:text-[#F3F5F8]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#646B7A] transition-colors hover:text-[#111318] dark:hover:text-[#F3F5F8]"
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

                {errorMsg && (
                  <div className="flex items-start gap-2 rounded-lg border border-[#D93829]/30 bg-[#D93829]/8 px-3 py-2.5 text-[13px] leading-relaxed text-[#B42318] dark:border-[#F05243]/35 dark:bg-[#F05243]/12 dark:text-[#FCA5A5]">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {infoMsg && (
                  <div className="flex items-start gap-2 rounded-lg border border-[#15803D]/30 bg-[#15803D]/8 px-3 py-2.5 text-[13px] leading-relaxed text-[#15803D] dark:border-[#22C55E]/35 dark:bg-[#22C55E]/12 dark:text-[#86EFAC]">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{infoMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#111318] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#2A2F3B] disabled:opacity-60 dark:bg-[#F3F5F8] dark:text-[#111318] dark:hover:bg-white"
                >
                  {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {mode === 'login'
                      ? 'Войти'
                      : mode === 'link'
                        ? 'Отправить ссылку для входа'
                        : mode === 'register'
                          ? 'Создать аккаунт'
                          : 'Отправить ссылку для сброса'}
                  </span>
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="w-full text-center text-[13px] font-medium text-[#525866] hover:text-[#111318] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
                  >
                    Вернуться ко входу
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
