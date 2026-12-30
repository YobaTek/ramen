import { useCallback, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPopup,
  signOut,
  updateProfile as updateAuthProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

const EMAIL_LINK_STORAGE_KEY = 'ramen_email_link_pending_v1';
let handledEmailLinkHref: string | null = null;

function cleanAuthLinkParamsFromUrl(): void {
  try {
    const cleanUrl = `${window.location.origin}${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  } catch {
    // ignore history errors in sandboxed iframes
  }
}

export function formatFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Неверная почта или пароль.';
    case 'auth/invalid-email':
      return 'Укажите корректный адрес электронной почты.';
    case 'auth/email-already-in-use':
      return 'Аккаунт с этой почтой уже зарегистрирован. Попробуйте войти.';
    case 'auth/weak-password':
      return 'Пароль слишком простой — используйте минимум 6 символов.';
    case 'auth/expired-action-code':
      return 'Ссылка для входа устарела. Запросите новую ссылку на почту.';
    case 'auth/invalid-action-code':
      return 'Ссылка для входа недействительна или уже была использована.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return 'Текущий домен сайта не добавлен в Authorized domains в настройках Firebase Authentication.';
    case 'auth/too-many-requests':
      return 'Слишком много попыток. Подождите пару минут и попробуйте снова.';
    case 'auth/popup-closed-by-user':
      return 'Окно входа через Google было закрыто.';
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно. Разрешите всплывающие окна для сайта.';
    case 'auth/cancelled-popup-request':
      return 'Запрос входа был отменён. Попробуйте ещё раз.';
    case 'auth/operation-not-allowed':
      return 'Этот способ входа не включён в консоли Firebase (Authentication → Sign-in method).';
    case 'auth/network-request-failed':
      return 'Ошибка сети. Проверьте подключение к интернету.';
    case 'auth/user-disabled':
      return 'Этот аккаунт отключён администратором.';
    default:
      return 'Не удалось выполнить вход. Попробуйте ещё раз.';
  }
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  // Incremented after user.reload() so consumers re-read user.emailVerified
  const [verificationTick, setVerificationTick] = useState(0);
  const [pendingEmailLinkUrl, setPendingEmailLinkUrl] = useState<string | null>(null);
  const [emailLinkNotice, setEmailLinkNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Automatically detect and complete Firebase Email Link sign-in on redirect back to app
  useEffect(() => {
    const currentHref = window.location.href;
    if (!isSignInWithEmailLink(auth, currentHref)) return;
    if (handledEmailLinkHref === currentHref) return;
    handledEmailLinkHref = currentHref;

    let savedEmail: string | null = null;
    try {
      savedEmail = window.localStorage.getItem(EMAIL_LINK_STORAGE_KEY);
    } catch {
      savedEmail = null;
    }

    if (!savedEmail) {
      // Opened on a different browser/device: prompt for email in AuthModal
      setPendingEmailLinkUrl(currentHref);
      return;
    }

    let active = true;
    setAuthBusy(true);
    void signInWithEmailLink(auth, savedEmail, currentHref)
      .then(async (cred) => {
        try {
          window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
        } catch {
          // ignore
        }
        cleanAuthLinkParamsFromUrl();
        try {
          await cred.user.getIdToken(true);
        } catch {
          // token refresh best-effort
        }
        if (!active) return;
        setUser(cred.user);
        setVerificationTick((n) => n + 1);
        setEmailLinkNotice({
          type: 'success',
          message: 'Вход по ссылке из письма выполнен',
        });
      })
      .catch((err) => {
        try {
          window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
        } catch {
          // ignore
        }
        cleanAuthLinkParamsFromUrl();
        if (!active) return;
        setEmailLinkNotice({
          type: 'error',
          message: formatFirebaseAuthError(err),
        });
      })
      .finally(() => {
        if (active) setAuthBusy(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const clearEmailLinkNotice = useCallback(() => {
    setEmailLinkNotice(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setUser(cred.user);
      return cred.user;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      setUser(cred.user);
      return cred.user;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthBusy(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const trimmedName = displayName.trim().slice(0, 80);
        if (trimmedName) {
          await updateAuthProfile(cred.user, { displayName: trimmedName });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // User can resend verification email from the verification banner
        }
        setUser(cred.user);
        setVerificationTick((n) => n + 1);
        return cred.user;
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const sendEmailSignInLink = useCallback(async (email: string) => {
    const trimmedEmail = email.trim();
    setAuthBusy(true);
    try {
      await sendSignInLinkToEmail(auth, trimmedEmail, {
        url: `${window.location.origin}${window.location.pathname}`,
        handleCodeInApp: true,
      });
      try {
        window.localStorage.setItem(EMAIL_LINK_STORAGE_KEY, trimmedEmail);
      } catch {
        // ignore storage errors
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const completeEmailLinkSignIn = useCallback(
    async (email: string) => {
      const linkUrl = pendingEmailLinkUrl || window.location.href;
      const trimmedEmail = email.trim();
      setAuthBusy(true);
      try {
        const cred = await signInWithEmailLink(auth, trimmedEmail, linkUrl);
        try {
          window.localStorage.removeItem(EMAIL_LINK_STORAGE_KEY);
        } catch {
          // ignore
        }
        cleanAuthLinkParamsFromUrl();
        try {
          await cred.user.getIdToken(true);
        } catch {
          // best-effort token refresh
        }
        setPendingEmailLinkUrl(null);
        setUser(cred.user);
        setVerificationTick((n) => n + 1);
        return cred.user;
      } finally {
        setAuthBusy(false);
      }
    },
    [pendingEmailLinkUrl]
  );

  const cancelPendingEmailLink = useCallback(() => {
    setPendingEmailLinkUrl(null);
    cleanAuthLinkParamsFromUrl();
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) return;
    setAuthBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshVerificationStatus = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setAuthBusy(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const verified = Boolean(auth.currentUser.emailVerified);
      setUser(auth.currentUser);
      setVerificationTick((n) => n + 1);
      return verified;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setUser(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const isCloudVerified = Boolean(user && user.emailVerified);

  return {
    user,
    authReady,
    authBusy,
    isCloudVerified,
    verificationTick,
    pendingEmailLinkUrl,
    emailLinkNotice,
    clearEmailLinkNotice,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendEmailSignInLink,
    completeEmailLinkSignIn,
    cancelPendingEmailLink,
    resetPassword,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
  };
}
