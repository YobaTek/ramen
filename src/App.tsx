import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Bookmark,
  BookOpen,
  BookPlus,
  Building2,
  Check,
  Heart,
  Home,
  Info,
  Layers,
  LayoutGrid,
  Library,
  Mail,
  Menu,
  Moon,
  Search,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import {
  CatalogAdminModal,
  type CatalogAdminInitialMode,
} from './components/CatalogAdminModal';
import { CatalogView } from './components/CatalogView';
import { AvatarImage } from './components/CoverImage';
import {
  AuthorDetailView,
  AuthorsDirectoryView,
  PublisherDetailView,
  PublishersDirectoryView,
} from './components/DirectoryViews';
import { HomeView } from './components/HomeView';
import { LandingPage } from './components/LandingPage';
import {
  AboutModal,
  ProfileEditModal,
  ToastStack,
  VolumeContextMenu,
} from './components/ModalsAndOverlays';
import { ProfileView } from './components/ProfileView';
import { SearchView } from './components/SearchView';
import { SeriesDetailView } from './components/SeriesDetailView';
import { ShelfView } from './components/ShelfView';
import { VolumeDetailView } from './components/VolumeDetailView';
import { useAuth } from './hooks/useAuth';
import { useLibraryState } from './hooks/useLibraryState';
import type {
  CatalogFilters,
  CatalogMode,
  ContextMenuState,
  MangaVolume,
  NavTab,
  ShelfTab,
  SortOption,
  ViewStyle,
} from './types';
import {
  buildAppShareUrl,
  getCanonicalAuthorName,
  groupVolumesIntoSeries,
  isOneshotVolume,
} from './utils/manga';

const EMPTY_FILTERS: CatalogFilters = {
  type: '',
  publisher: '',
  genre: '',
  ageRating: '',
  binding: '',
  status: '',
};

type CatalogScope = 'catalog' | 'owned' | 'read' | 'wishlist';

const INITIAL_FILTERS_BY_SCOPE: Record<CatalogScope, CatalogFilters> = {
  catalog: { ...EMPTY_FILTERS },
  owned: { ...EMPTY_FILTERS },
  read: { ...EMPTY_FILTERS },
  wishlist: { ...EMPTY_FILTERS },
};

const INITIAL_MODE_BY_SCOPE: Record<CatalogScope, CatalogMode> = {
  catalog: 'volumes',
  owned: 'volumes',
  read: 'volumes',
  wishlist: 'volumes',
};

const INITIAL_SORT_BY_SCOPE: Record<CatalogScope, SortOption> = {
  catalog: 'title',
  owned: 'title',
  read: 'title',
  wishlist: 'title',
};

type DetailRoute =
  | { kind: 'volume'; id: string }
  | { kind: 'series'; name: string }
  | { kind: 'author'; name: string }
  | { kind: 'publisher'; name: string }
  | null;

export default function App() {
  const authState = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const openAuthModal = useCallback(() => setAuthModalOpen(true), []);

  const {
    volumes,
    authors,
    publishers,
    seriesDb,
    baseVolumeIds,
    cloudVolumes,
    cloudSeries,
    isAdmin,
    saveCatalogVolume,
    deleteCatalogVolume,
    saveCatalogSeries,
    deleteCatalogSeries,
    loading,
    error,
    cloudSyncing,
    collection,
    activities,
    profile,
    setProfile,
    theme,
    toggleTheme,
    counts,
    toasts,
    pushToast,
    dismissToast,
    toggleOwned,
    toggleRead,
    toggleWishlist,
    setVolumeRating,
    updateReadDate,
    batchUpdateSeries,
    clearLibrary,
  } = useLibraryState({
    authUser: authState.user,
    authReady: authState.authReady,
    isCloudVerified: authState.isCloudVerified,
    onRequireAuth: openAuthModal,
  });

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [shelfTab, setShelfTab] = useState<ShelfTab>('owned');
  const [detailStack, setDetailStack] = useState<DetailRoute[]>([]);
  const [modeByScope, setModeByScope] = useState<Record<CatalogScope, CatalogMode>>(
    INITIAL_MODE_BY_SCOPE
  );
  const [sortByScope, setSortByScope] = useState<Record<CatalogScope, SortOption>>(
    INITIAL_SORT_BY_SCOPE
  );
  const [filtersByScope, setFiltersByScope] = useState<Record<CatalogScope, CatalogFilters>>(
    INITIAL_FILTERS_BY_SCOPE
  );
  const [viewStyle, setViewStyle] = useState<ViewStyle>('cards');
  const [searchQuery, setSearchQuery] = useState('');

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [aboutModalOpen, setAboutModalOpen] = useState(false);
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminModalMode, setAdminModalMode] = useState<CatalogAdminInitialMode>({ tab: 'volume' });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const openAdminModal = useCallback((mode: CatalogAdminInitialMode) => {
    setAdminModalMode(mode);
    setAdminModalOpen(true);
    setMobileMenuOpen(false);
  }, []);

  const handleSignOut = useCallback(async () => {
    setProfileModalOpen(false);
    setMobileMenuOpen(false);
    setDetailStack([]);
    setActiveTab('home');
    await authState.signOutUser();
    pushToast('Вы вышли из аккаунта');
  }, [authState, pushToast]);

  const handleSignInGoogle = useCallback(async () => {
    const signedIn = await authState.signInWithGoogle();
    pushToast('Вход выполнен через Google', { tone: 'success' });
    return signedIn;
  }, [authState, pushToast]);

  const handleSignInEmail = useCallback(
    async (email: string, password: string) => {
      const signedIn = await authState.signInWithEmail(email, password);
      pushToast(
        signedIn.emailVerified ? 'Вход выполнен' : 'Подтвердите почту по ссылке из письма',
        { tone: signedIn.emailVerified ? 'success' : 'info' }
      );
      if (!signedIn.emailVerified) {
        setAuthModalOpen(true);
      }
      return signedIn;
    },
    [authState, pushToast]
  );

  const handleRegisterEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      const created = await authState.registerWithEmail(email, password, displayName);
      setAuthModalOpen(true);
      pushToast('Аккаунт создан — проверьте почту', { tone: 'success' });
      return created;
    },
    [authState, pushToast]
  );

  const handleSendEmailLink = useCallback(
    async (email: string) => {
      await authState.sendEmailSignInLink(email);
      pushToast('Ссылка для входа отправлена на почту', { tone: 'success' });
    },
    [authState, pushToast]
  );

  const handleCompleteEmailLink = useCallback(
    async (email: string) => {
      const signedIn = await authState.completeEmailLinkSignIn(email);
      pushToast('Вход по ссылке выполнен', { tone: 'success' });
      return signedIn;
    },
    [authState, pushToast]
  );

  useEffect(() => {
    if (authState.pendingEmailLinkUrl) {
      setAuthModalOpen(true);
    }
  }, [authState.pendingEmailLinkUrl]);

  useEffect(() => {
    if (!authState.emailLinkNotice) return;
    pushToast(authState.emailLinkNotice.message, {
      tone: authState.emailLinkNotice.type === 'success' ? 'success' : 'neutral',
    });
    authState.clearEmailLinkNotice();
  }, [authState, pushToast]);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const preSearchStateRef = useRef<{ tab: NavTab; detailStack: DetailRoute[] } | null>(null);
  const deepLinkHandledRef = useRef(false);

  const currentDetail = detailStack.length > 0 ? detailStack[detailStack.length - 1] : null;

  const seriesGroups = useMemo(
    () => groupVolumesIntoSeries(volumes, collection, seriesDb, authors),
    [volumes, collection, seriesDb, authors]
  );

  // Open ?volume=<id> once on initial deep-link if present
  useEffect(() => {
    if (deepLinkHandledRef.current || volumes.length === 0) return;
    deepLinkHandledRef.current = true;
    const params = new URLSearchParams(window.location.search);
    const volId = params.get('volume');
    if (volId && volumes.some((v) => v.id === volId)) {
      setDetailStack([{ kind: 'volume', id: volId }]);
    }
  }, [volumes]);

  // Keep ?volume=<id> query param synchronized and clear it when navigating away
  useEffect(() => {
    if (!deepLinkHandledRef.current) return;
    const url = new URL(window.location.href);
    const currentParam = url.searchParams.get('volume');
    if (currentDetail?.kind === 'volume') {
      if (currentParam !== currentDetail.id) {
        url.searchParams.set('volume', currentDetail.id);
        window.history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } else if (currentParam !== null) {
      url.searchParams.delete('volume');
      const nextSearch = url.searchParams.toString();
      window.history.replaceState(
        null,
        '',
        url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash
      );
    }
  }, [currentDetail]);

  // Unified single Escape & '/' search shortcut handler (never hijacks Ctrl+F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          return;
        }
        if (authModalOpen) {
          setAuthModalOpen(false);
          return;
        }
        if (profileModalOpen) {
          setProfileModalOpen(false);
          return;
        }
        if (aboutModalOpen) {
          setAboutModalOpen(false);
          return;
        }
        if (detailStack.length > 0) {
          setDetailStack((s) => s.slice(0, -1));
          return;
        }
        if (activeTab === 'search' || mobileSearchOpen) {
          e.preventDefault();
          const prev = preSearchStateRef.current;
          preSearchStateRef.current = null;
          setSearchQuery('');
          setMobileSearchOpen(false);
          searchInputRef.current?.blur();
          mobileSearchInputRef.current?.blur();
          if (activeTab === 'search') {
            if (prev) {
              setActiveTab(prev.tab);
              setDetailStack(prev.detailStack);
            } else {
              setActiveTab('home');
            }
          }
          return;
        }
      }

      if (
        e.key === '/' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextMenu,
    mobileMenuOpen,
    mobileSearchOpen,
    authModalOpen,
    profileModalOpen,
    aboutModalOpen,
    detailStack.length,
    activeTab,
  ]);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 420);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Lock background scroll while the mobile navigation drawer is open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  // Auto-focus mobile search input when user taps the mobile search button
  useEffect(() => {
    if (!mobileSearchOpen) return;
    const raf = window.requestAnimationFrame(() => {
      mobileSearchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [mobileSearchOpen]);

  const enterSearch = useCallback(() => {
    if (activeTab !== 'search' || detailStack.length > 0) {
      if (activeTab !== 'search') {
        preSearchStateRef.current = { tab: activeTab, detailStack };
      }
      setActiveTab('search');
      setDetailStack([]);
    }
  }, [activeTab, detailStack]);

  const exitSearch = useCallback(() => {
    const prev = preSearchStateRef.current;
    preSearchStateRef.current = null;
    setSearchQuery('');
    setMobileSearchOpen(false);
    searchInputRef.current?.blur();
    mobileSearchInputRef.current?.blur();
    if (prev) {
      setActiveTab(prev.tab);
      setDetailStack(prev.detailStack);
    } else {
      setActiveTab('home');
      setDetailStack([]);
    }
  }, []);

  const openMobileSearch = useCallback(() => {
    setMobileMenuOpen(false);
    setContextMenu(null);
    enterSearch();
    setMobileSearchOpen(true);
  }, [enterSearch]);

  const navigateTab = useCallback((tab: NavTab) => {
    if (tab !== 'search') {
      preSearchStateRef.current = null;
      setMobileSearchOpen(false);
    }
    setActiveTab(tab);
    setDetailStack([]);
    setContextMenu(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const navigateShelf = useCallback((tab: ShelfTab) => {
    preSearchStateRef.current = null;
    setMobileSearchOpen(false);
    setShelfTab(tab);
    setActiveTab('shelf');
    setDetailStack([]);
    setContextMenu(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const pushDetail = useCallback((route: NonNullable<DetailRoute>) => {
    setContextMenu(null);
    setMobileSearchOpen(false);
    setDetailStack((prev) => [...prev.slice(-12), route]);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const popDetail = useCallback(() => {
    setDetailStack((prev) => prev.slice(0, -1));
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleOpenVolume = useCallback(
    (vol: MangaVolume) => pushDetail({ kind: 'volume', id: vol.id }),
    [pushDetail]
  );

  const handleOpenSeries = useCallback(
    (seriesName: string) => {
      const normalized = seriesName.trim().toLowerCase();
      const matchedSeries = seriesGroups.find(
        (s) => s.name.toLowerCase() === normalized
      );
      if (matchedSeries) {
        pushDetail({ kind: 'series', name: matchedSeries.name });
        return;
      }
      const matchedOneshot = volumes.find(
        (v) =>
          isOneshotVolume(v) &&
          ((v.series || '').trim().toLowerCase() === normalized ||
            v.t.trim().toLowerCase() === normalized)
      );
      if (matchedOneshot) {
        pushDetail({ kind: 'volume', id: matchedOneshot.id });
      }
    },
    [pushDetail, seriesGroups, volumes]
  );

  const handleOpenAuthor = useCallback(
    (authorName: string) => pushDetail({ kind: 'author', name: authorName }),
    [pushDetail]
  );

  const handleOpenPublisher = useCallback(
    (publisherName: string) => pushDetail({ kind: 'publisher', name: publisherName }),
    [pushDetail]
  );

  const handleFilterByFacet = useCallback((patch: Partial<CatalogFilters>) => {
    setFiltersByScope((prev) => ({ ...prev, catalog: { ...EMPTY_FILTERS, ...patch } }));
    setModeByScope((prev) => ({ ...prev, catalog: 'volumes' }));
    setActiveTab('catalog');
    setDetailStack([]);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleOpenCatalogMode = useCallback((mode: CatalogMode) => {
    setFiltersByScope((prev) => ({ ...prev, catalog: { ...EMPTY_FILTERS } }));
    setModeByScope((prev) => ({ ...prev, catalog: mode }));
    setActiveTab('catalog');
    setDetailStack([]);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const handleContextMenu = useCallback((e: React.MouseEvent, volume: MangaVolume) => {
    e.preventDefault();
    setContextMenu({ volume, x: e.clientX, y: e.clientY });
  }, []);

  const handleCopyText = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).then(
          () => pushToast(label, { tone: 'info' }),
          () => pushToast('Не удалось скопировать в буфер')
        );
      } else {
        pushToast(label, { tone: 'info' });
      }
    },
    [pushToast]
  );

  const handleCopyVolumeLink = useCallback(
    (vol: MangaVolume) => {
      handleCopyText(buildAppShareUrl(`volume=${vol.id}`), 'Ссылка на том скопирована');
    },
    [handleCopyText]
  );

  // Resolve current detail target
  const activeVolume =
    currentDetail?.kind === 'volume'
      ? volumes.find((v) => v.id === currentDetail.id) || null
      : null;

  const activeSeries =
    currentDetail?.kind === 'series'
      ? seriesGroups.find(
          (s) => s.name.toLowerCase() === currentDetail.name.trim().toLowerCase()
        ) || null
      : null;

  const totalUniqueAuthors = useMemo(() => {
    const s = new Set<string>();
    volumes.forEach((v) =>
      (v.a || []).forEach((raw) => {
        const canonical = getCanonicalAuthorName(raw, authors);
        if (canonical) s.add(canonical.toLowerCase());
      })
    );
    return s.size;
  }, [volumes, authors]);

  const totalUniquePublishers = useMemo(() => {
    const s = new Set<string>();
    volumes.forEach((v) => {
      if (v.pub) s.add(v.pub.trim().toLowerCase());
    });
    return s.size;
  }, [volumes]);

  const totalMissingCount = useMemo(() => {
    let missing = 0;
    for (const s of seriesGroups) {
      if (s.ownedCount > 0 && s.ownedCount < s.totalCount) {
        missing += s.totalCount - s.ownedCount;
      }
    }
    return missing;
  }, [seriesGroups]);

  const startedSeriesCount = useMemo(
    () => seriesGroups.filter((s) => s.ownedCount > 0).length,
    [seriesGroups]
  );

  type SidebarNavItem =
    | {
        key: string;
        kind: 'tab';
        tab: NavTab;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
        badge?: string;
      }
    | {
        key: string;
        kind: 'shelf';
        shelf: ShelfTab;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
        badge?: string;
      };

  const navSections: Array<{
    key: string;
    title?: string;
    items: SidebarNavItem[];
  }> = [
    {
      key: 'main',
      items: [{ key: 'home', kind: 'tab', tab: 'home', label: 'Главная', icon: Home }],
    },
    {
      key: 'catalog',
      title: 'Каталог',
      items: [
        {
          key: 'catalog',
          kind: 'tab',
          tab: 'catalog',
          label: 'Произведения',
          icon: BookOpen,
          badge: volumes.length ? String(volumes.length) : undefined,
        },
        {
          key: 'authors',
          kind: 'tab',
          tab: 'authors',
          label: 'Авторы',
          icon: Users,
          badge: totalUniqueAuthors ? String(totalUniqueAuthors) : undefined,
        },
        {
          key: 'publishers',
          kind: 'tab',
          tab: 'publishers',
          label: 'Издательства',
          icon: Building2,
          badge: totalUniquePublishers ? String(totalUniquePublishers) : undefined,
        },
      ],
    },
    {
      key: 'shelf',
      title: 'Моя полка',
      items: [
        {
          key: 'shelf-owned',
          kind: 'shelf',
          shelf: 'owned',
          label: 'Коллекция',
          icon: Check,
          badge: counts.owned ? String(counts.owned) : undefined,
        },
        {
          key: 'shelf-read',
          kind: 'shelf',
          shelf: 'read',
          label: 'Прочитанное',
          icon: Bookmark,
          badge: counts.read ? String(counts.read) : undefined,
        },
        {
          key: 'shelf-wishlist',
          kind: 'shelf',
          shelf: 'wishlist',
          label: 'Желаемое',
          icon: Heart,
          badge: counts.wishlist ? String(counts.wishlist) : undefined,
        },
        {
          key: 'shelf-missing',
          kind: 'shelf',
          shelf: 'missing',
          label: 'Докупить',
          icon: Layers,
          badge: totalMissingCount ? String(totalMissingCount) : undefined,
        },
        {
          key: 'shelf-series-map',
          kind: 'shelf',
          shelf: 'series_map',
          label: 'Карта серий',
          icon: Library,
          badge: startedSeriesCount ? String(startedSeriesCount) : undefined,
        },
      ],
    },
  ];

  // Keep mobile (< lg) drawer items unchanged
  const mobileDrawerSections = navSections.map((section) =>
    section.key === 'shelf'
      ? {
          ...section,
          items: section.items.filter((item) => item.key !== 'shelf-series-map'),
        }
      : section
  );

  // Mobile bottom navigation bar (4 tabs, >= 44px targets, <= 15% mobile viewport height)
  const mobileNavTabs: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'home', label: 'Главная', icon: Home },
    { id: 'catalog', label: 'Каталог', icon: BookOpen },
    { id: 'shelf', label: 'Полка', icon: LayoutGrid },
    { id: 'profile', label: 'Профиль', icon: User },
  ];

  const mobileSearchActive = mobileSearchOpen || (activeTab === 'search' && !currentDetail);

  const authModalElement = (
    <AuthModal
      open={authModalOpen}
      onClose={() => setAuthModalOpen(false)}
      user={authState.user}
      authBusy={authState.authBusy}
      pendingEmailLink={Boolean(authState.pendingEmailLinkUrl)}
      onSignInGoogle={handleSignInGoogle}
      onSignInEmail={handleSignInEmail}
      onRegisterEmail={handleRegisterEmail}
      onSendEmailLink={handleSendEmailLink}
      onCompleteEmailLink={handleCompleteEmailLink}
      onCancelEmailLink={authState.cancelPendingEmailLink}
      onResetPassword={authState.resetPassword}
      onResendVerification={authState.resendVerificationEmail}
      onRefreshVerification={async () => {
        const verified = await authState.refreshVerificationStatus();
        if (verified) {
          pushToast('Почта подтверждена, синхронизация включена', { tone: 'success' });
        }
        return verified;
      }}
      onSignOut={handleSignOut}
    />
  );

  // Brief clean splash while checking existing Firebase Auth session
  if (!authState.authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8F9FA] text-[#111318] dark:bg-[#0D0F12] dark:text-[#F3F5F8]">
        <span className="text-2xl font-bold tracking-tight">ramen</span>
      </div>
    );
  }

  // Unauthenticated visitors see strictly the showcase landing page with sign-in
  if (!authState.user) {
    return (
      <>
        <LandingPage
          volumes={volumes}
          totalSeries={seriesGroups.length}
          totalAuthors={totalUniqueAuthors}
          totalPublishers={totalUniquePublishers}
          catalogLoading={loading}
          theme={theme}
          authBusy={authState.authBusy}
          onToggleTheme={toggleTheme}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignInGoogle={handleSignInGoogle}
          onSignInEmail={handleSignInEmail}
          onRegisterEmail={handleRegisterEmail}
          onSendEmailLink={handleSendEmailLink}
          onResetPassword={authState.resetPassword}
        />
        {authModalElement}
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#111318] transition-colors duration-150 dark:bg-[#0D0F12] dark:text-[#F3F5F8]">
      {/* Desktop Left Navigation Rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[244px] flex-col border-r border-[#E4E7EC] bg-white lg:flex dark:border-[#232832] dark:bg-[#12151B]">
        {/* Brand Wordmark */}
        <div className="flex h-16 items-center px-5">
          <button
            type="button"
            onClick={() => setAboutModalOpen(true)}
            title="О проекте ramen"
            className="text-xl font-bold tracking-tight text-[#111318] transition-colors hover:text-[#D93829] whitespace-nowrap shrink-0 dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
          >
            ramen
          </button>
        </div>

        {/* Navigation Groups */}
        <nav
          aria-label="Основная навигация"
          className="thin-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4"
        >
          {navSections.map((section) => (
            <div key={section.key} className="space-y-0.5">
              {section.title && (
                <div className="px-3 pb-1 text-xs font-semibold text-[#646B7A] dark:text-[#8B93A3]">
                  {section.title}
                </div>
              )}
              {section.items.map((item) => {
                const Icon = item.icon;
                const isActive =
                  !currentDetail &&
                  (item.kind === 'shelf'
                    ? activeTab === 'shelf' && shelfTab === item.shelf
                    : activeTab === item.tab);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      item.kind === 'shelf'
                        ? navigateShelf(item.shelf)
                        : navigateTab(item.tab)
                    }
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                      isActive
                        ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                        : 'text-[#525866] hover:bg-[#F2F4F7] hover:text-[#111318] dark:text-[#949BA8] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`font-mono text-xs tabular-nums ${
                          isActive
                            ? 'text-white/80 dark:text-[#111318]/75'
                            : 'text-[#646B7A] dark:text-[#8B93A3]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Bottom Online Profile Block */}
        <div className="space-y-2 p-3">
          {isAdmin && (
            <button
              type="button"
              onClick={() => openAdminModal({ tab: 'volume' })}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#E4E7EC] bg-[#F8F9FA] px-3 py-2 text-xs font-semibold text-[#111318] transition-colors hover:border-[#D93829]/40 hover:text-[#D93829] dark:border-[#232832] dark:bg-[#171B22] dark:text-[#F3F5F8] dark:hover:border-[#F05243]/40 dark:hover:text-[#F05243]"
            >
              <span className="flex items-center gap-2 truncate">
                <BookPlus className="h-3.5 w-3.5 shrink-0 text-[#D93829] dark:text-[#F05243]" />
                <span className="truncate">Управление базой</span>
              </span>
              {cloudVolumes.length + cloudSeries.length > 0 && (
                <span className="shrink-0 font-mono text-[11px] text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                  +{cloudVolumes.length + cloudSeries.length}
                </span>
              )}
            </button>
          )}
          {profile ? (
            <>
              <button
                type="button"
                onClick={() => navigateTab('profile')}
                className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors ${
                  !currentDetail && activeTab === 'profile'
                    ? 'bg-[#F2F4F7] dark:bg-[#1B1F27]'
                    : 'hover:bg-[#F2F4F7] dark:hover:bg-[#1B1F27]'
                }`}
              >
                <AvatarImage
                  src={profile.avatarUrl}
                  name={profile.displayName}
                  className="h-9 w-9"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-[13px] font-semibold text-[#111318] dark:text-[#F3F5F8]">
                      {profile.displayName}
                    </p>
                    {authState.isCloudVerified && counts.owned > 0 && (
                      <span className="shrink-0 font-mono text-[11px] font-medium text-[#646B7A] tabular-nums dark:text-[#8B93A3]">
                        {counts.owned} т.
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs text-[#646B7A] dark:text-[#8B93A3]">
                    {authState.isCloudVerified
                      ? profile.username
                        ? `@${profile.username}`
                        : 'Профиль'
                      : 'Ожидает подтверждения'}
                  </p>
                </div>
              </button>

              {!authState.isCloudVerified && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[13px] font-semibold text-amber-800 transition-colors hover:bg-amber-500/15 dark:text-amber-300"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Подтвердите почту</span>
                </button>
              )}
            </>
          ) : (
            <div className="flex items-center gap-3 px-2.5 py-2">
              <div className="h-9 w-9 shrink-0 animate-pulse rounded-full bg-[#ECEEF2] dark:bg-[#1B1F27]" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-3 w-24 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1B1F27]" />
                <div className="h-2.5 w-16 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#1B1F27]" />
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer (< lg) — Progress section excluded on mobile */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Меню навигации"
        >
          <div
            className="animate-overlay-fade fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="animate-drawer-in relative z-10 flex h-full w-[280px] max-w-[84vw] flex-col border-r border-[#E4E7EC] bg-white shadow-2xl dark:border-[#232832] dark:bg-[#12151B]">
            <div className="flex h-14 items-center justify-between border-b border-[#E4E7EC] px-4 dark:border-[#232832]">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAboutModalOpen(true);
                }}
                className="text-xl font-bold tracking-tight text-[#111318] transition-colors hover:text-[#D93829] dark:text-[#F3F5F8] dark:hover:text-[#F05243]"
              >
                ramen
              </button>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Закрыть меню"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-[#646B7A] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>

            <nav className="thin-scrollbar flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {mobileDrawerSections.map((section) => (
                <div key={section.key} className="space-y-1">
                  {section.title && (
                    <div className="px-3 pb-1 text-xs font-semibold text-[#646B7A] dark:text-[#8B93A3]">
                      {section.title}
                    </div>
                  )}
                  {section.items.map((item) => {
                    const Icon = item.icon;
                    const isActive =
                      !currentDetail &&
                      (item.kind === 'shelf'
                        ? activeTab === 'shelf' && shelfTab === item.shelf
                        : activeTab === item.tab);
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() =>
                          item.kind === 'shelf'
                            ? navigateShelf(item.shelf)
                            : navigateTab(item.tab)
                        }
                        className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                          isActive
                            ? 'bg-[#111318] text-white dark:bg-[#F3F5F8] dark:text-[#111318]'
                            : 'text-[#525866] hover:bg-[#F2F4F7] hover:text-[#111318] dark:text-[#949BA8] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 truncate">
                          <Icon className="h-4 w-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={`font-mono text-xs tabular-nums ${
                              isActive
                                ? 'text-white/80 dark:text-[#111318]/75'
                                : 'text-[#646B7A] dark:text-[#8B93A3]'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>

            <div className="space-y-1 border-t border-[#E4E7EC] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] dark:border-[#232832]">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => openAdminModal({ tab: 'volume' })}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold text-[#D93829] transition-colors hover:bg-[#F2F4F7] dark:text-[#F05243] dark:hover:bg-[#1B1F27]"
                >
                  <span className="flex items-center gap-2.5">
                    <BookPlus className="h-4 w-4 shrink-0" />
                    <span>Управление базой</span>
                  </span>
                  {cloudVolumes.length + cloudSeries.length > 0 && (
                    <span className="font-mono text-xs tabular-nums">
                      +{cloudVolumes.length + cloudSeries.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAboutModalOpen(true);
                }}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-[#525866] transition-colors hover:bg-[#F2F4F7] hover:text-[#111318] dark:text-[#949BA8] dark:hover:bg-[#1B1F27] dark:hover:text-[#F3F5F8]"
              >
                <Info className="h-4 w-4 shrink-0" />
                <span>О проекте ramen</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen flex-col lg:pl-[244px]">
        {/* Top Utility Bar — Dedicated isolated mobile row (< lg) + untouched desktop row (lg:) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#E4E7EC] bg-[#F8F9FA]/92 px-4 backdrop-blur-md sm:px-6 lg:h-16 lg:px-8 dark:border-[#232832] dark:bg-[#0D0F12]/92">
          {/* Mobile Header (< lg): Clean 3-zone bar or full-width 16px search bar */}
          <div className="flex w-full items-center justify-between gap-2 lg:hidden">
            {mobileSearchActive ? (
              <>
                <div className="relative min-w-0 flex-1">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#646B7A]"
                    aria-hidden="true"
                  />
                  <input
                    ref={mobileSearchInputRef}
                    type="search"
                    enterKeyHint="search"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      enterSearch();
                    }}
                    placeholder="Поиск манги, авторов, ISBN..."
                    aria-label="Поиск по каталогу"
                    className="h-10 w-full rounded-lg border border-[#D8DCE3] bg-white pr-9 pl-9.5 text-base text-[#111318] placeholder:text-[#646B7A] focus:border-[#D93829] focus:outline-none dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        mobileSearchInputRef.current?.focus();
                      }}
                      aria-label="Очистить поиск"
                      className="absolute top-1/2 right-1.5 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#646B7A] active:bg-[#F2F4F7] dark:active:bg-[#222731]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={exitSearch}
                  className="shrink-0 rounded-lg px-2.5 py-2 text-sm font-medium text-[#525866] active:text-[#111318] dark:text-[#949BA8] dark:active:text-[#F3F5F8]"
                >
                  Отмена
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(true)}
                    aria-label="Открыть меню навигации"
                    title="Меню"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors active:bg-[#F2F4F7] dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#949BA8] dark:active:bg-[#1E222B]"
                  >
                    <Menu className="h-4.5 w-4.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateTab('home')}
                    className="text-xl font-bold tracking-tight text-[#111318] whitespace-nowrap shrink-0 dark:text-[#F3F5F8]"
                  >
                    ramen
                  </button>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={openMobileSearch}
                    aria-label="Открыть поиск"
                    title="Поиск"
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors active:bg-[#F2F4F7] dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#949BA8] dark:active:bg-[#1E222B]"
                  >
                    <Search className="h-4.5 w-4.5" />
                  </button>
                  {!authState.isCloudVerified && (
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      title="Подтвердите электронную почту для синхронизации"
                      aria-label="Подтвердите электронную почту"
                      className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 transition-colors active:bg-amber-500/20 dark:text-amber-300"
                    >
                      <Mail className="h-4.5 w-4.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={toggleTheme}
                    title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
                    aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
                    className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors active:bg-[#F2F4F7] dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#949BA8] dark:active:bg-[#1E222B]"
                  >
                    {theme === 'dark' ? <Sun className="h-4.5 w-4.5" /> : <Moon className="h-4.5 w-4.5" />}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Desktop Header (lg:): 100% untouched original layout */}
          <div className="hidden w-full items-center justify-between gap-3 lg:flex">
            <div className="h-9 w-9 shrink-0" aria-hidden="true" />

            {/* Centered Global Search Input */}
            <div className="relative mx-auto w-full max-w-lg flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#646B7A]"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={enterSearch}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  enterSearch();
                }}
                placeholder="Поиск манги, авторов, ISBN..."
                aria-label="Поиск по каталогу"
                className="h-9 w-full rounded-lg border border-[#D8DCE3] bg-white pr-8 pl-9 text-sm text-[#111318] placeholder:text-[#646B7A] focus:border-[#D93829] focus:outline-none dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#F3F5F8] dark:focus:border-[#F05243]"
              />
              {searchQuery || (activeTab === 'search' && !currentDetail) ? (
                <button
                  type="button"
                  onClick={() => {
                    if (searchQuery) {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    } else {
                      exitSearch();
                    }
                  }}
                  title={searchQuery ? 'Очистить поиск' : 'Закрыть поиск'}
                  aria-label={searchQuery ? 'Очистить поиск' : 'Закрыть поиск'}
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-[#646B7A] transition-colors hover:text-[#111318] dark:hover:text-[#F3F5F8]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : (
                <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-[#E4E7EC] px-1.5 py-0.5 font-mono text-[11px] text-[#646B7A] sm:inline-block dark:border-[#2A303C] dark:text-[#8B93A3]">
                  /
                </kbd>
              )}
            </div>

            {/* Verification & Theme Controls */}
            <div className="flex items-center gap-2 shrink-0">
              {!authState.isCloudVerified && (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  title="Подтвердите электронную почту для синхронизации"
                  aria-label="Подтвердите электронную почту"
                  className="flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                >
                  <Mail className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleTheme}
                title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
                aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D8DCE3] bg-white text-[#525866] transition-colors hover:text-[#111318] dark:border-[#262B35] dark:bg-[#15181E] dark:text-[#949BA8] dark:hover:text-[#F3F5F8]"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Container */}
        <main className="mx-auto w-full max-w-[1260px] flex-1 px-4 pt-6 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:pb-10">
          {loading ? (
            <div className="space-y-6">
              <div className="h-64 animate-pulse rounded-2xl bg-[#ECEEF2] dark:bg-[#181C23]" />
              <div className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7">
                {Array.from({ length: 14 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="aspect-[2/3] animate-pulse rounded-lg bg-[#ECEEF2] dark:bg-[#181C23]" />
                    <div className="h-3.5 w-3/4 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#181C23]" />
                    <div className="h-3 w-1/2 animate-pulse rounded bg-[#ECEEF2] dark:bg-[#181C23]" />
                  </div>
                ))}
              </div>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[#E4E7EC] bg-white p-10 text-center dark:border-[#232832] dark:bg-[#15181E]">
              <h2 className="text-base font-semibold text-[#111318] dark:text-[#F3F5F8]">
                Ошибка загрузки каталога
              </h2>
              <p className="mt-1 text-xs text-[#525866] dark:text-[#949BA8]">{error}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 rounded-lg bg-[#D93829] px-4 py-2 text-xs font-semibold text-white hover:bg-[#BD2B1D]"
              >
                Повторить
              </button>
            </div>
          ) : activeVolume ? (
            <VolumeDetailView
              volume={activeVolume}
              allVolumes={volumes}
              seriesGroups={seriesGroups}
              authorsDb={authors}
              publishersDb={publishers}
              collection={collection}
              onBack={popDetail}
              onOpenVolume={handleOpenVolume}
              onOpenSeries={handleOpenSeries}
              onOpenAuthor={handleOpenAuthor}
              onOpenPublisher={handleOpenPublisher}
              onFilterByFacet={handleFilterByFacet}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onSetRating={setVolumeRating}
              onUpdateReadDate={updateReadDate}
              onCopyText={handleCopyText}
              authUser={authState.user}
              isCloudVerified={authState.isCloudVerified}
              profile={profile}
              onRequireAuth={openAuthModal}
              pushToast={pushToast}
              onEditVolume={
                isAdmin ? (vol) => openAdminModal({ tab: 'volume', volume: vol }) : undefined
              }
            />
          ) : activeSeries ? (
            <SeriesDetailView
              series={activeSeries}
              collection={collection}
              viewStyle={viewStyle}
              onViewStyleChange={setViewStyle}
              onBack={popDetail}
              onOpenVolume={handleOpenVolume}
              onOpenAuthor={handleOpenAuthor}
              onOpenPublisher={handleOpenPublisher}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onBatchUpdate={batchUpdateSeries}
              onContextMenu={handleContextMenu}
              authUser={authState.user}
              isCloudVerified={authState.isCloudVerified}
              profile={profile}
              onRequireAuth={openAuthModal}
              pushToast={pushToast}
              onEditSeries={
                isAdmin ? (name) => openAdminModal({ tab: 'series', seriesName: name }) : undefined
              }
              onAddVolumeToSeries={
                isAdmin
                  ? (name) => openAdminModal({ tab: 'volume', presetSeriesName: name })
                  : undefined
              }
            />
          ) : currentDetail?.kind === 'author' ? (
            <AuthorDetailView
              authorName={currentDetail.name}
              volumes={volumes}
              authorsDb={authors}
              collection={collection}
              onBack={popDetail}
              onOpenAuthor={handleOpenAuthor}
              onOpenVolume={handleOpenVolume}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
            />
          ) : currentDetail?.kind === 'publisher' ? (
            <PublisherDetailView
              publisherName={currentDetail.name}
              volumes={volumes}
              publishersDb={publishers}
              collection={collection}
              onBack={popDetail}
              onOpenVolume={handleOpenVolume}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
            />
          ) : activeTab === 'home' ? (
            <HomeView
              volumes={volumes}
              seriesGroups={seriesGroups}
              totalAuthors={totalUniqueAuthors}
              totalPublishers={totalUniquePublishers}
              collection={collection}
              authUser={authState.user}
              isCloudVerified={authState.isCloudVerified}
              onRequireAuth={openAuthModal}
              onNavigateTab={navigateTab}
              onOpenCatalogMode={handleOpenCatalogMode}
              onNavigateShelf={navigateShelf}
              onOpenVolume={handleOpenVolume}
              onOpenSeries={handleOpenSeries}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
            />
          ) : activeTab === 'catalog' ? (
            <CatalogView
              scope="catalog"
              volumes={volumes}
              seriesDb={seriesDb}
              authorsDb={authors}
              collection={collection}
              mode={modeByScope.catalog}
              viewStyle={viewStyle}
              sortBy={sortByScope.catalog}
              filters={filtersByScope.catalog}
              onModeChange={(next) =>
                setModeByScope((prev) => ({ ...prev, catalog: next }))
              }
              onViewStyleChange={setViewStyle}
              onSortChange={(next) =>
                setSortByScope((prev) => ({ ...prev, catalog: next }))
              }
              onFiltersChange={(next) =>
                setFiltersByScope((prev) => ({ ...prev, catalog: next }))
              }
              onClearFilters={() =>
                setFiltersByScope((prev) => ({ ...prev, catalog: { ...EMPTY_FILTERS } }))
              }
              onNavigateTab={navigateTab}
              onOpenVolume={handleOpenVolume}
              onOpenSeries={handleOpenSeries}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
            />
          ) : activeTab === 'shelf' ? (
            (() => {
              const activeShelfScope: CatalogScope =
                shelfTab === 'missing' || shelfTab === 'series_map' ? 'owned' : shelfTab;
              return (
                <ShelfView
                  shelfTab={shelfTab}
                  onShelfTabChange={setShelfTab}
                  volumes={volumes}
                  seriesGroups={seriesGroups}
                  seriesDb={seriesDb}
                  authorsDb={authors}
                  collection={collection}
                  counts={counts}
                  mode={modeByScope[activeShelfScope]}
                  viewStyle={viewStyle}
                  sortBy={sortByScope[activeShelfScope]}
                  filters={filtersByScope[activeShelfScope]}
                  onModeChange={(next) =>
                    setModeByScope((prev) => ({ ...prev, [activeShelfScope]: next }))
                  }
                  onViewStyleChange={setViewStyle}
                  onSortChange={(next) =>
                    setSortByScope((prev) => ({ ...prev, [activeShelfScope]: next }))
                  }
                  onFiltersChange={(next) =>
                    setFiltersByScope((prev) => ({ ...prev, [activeShelfScope]: next }))
                  }
                  onClearFilters={() =>
                    setFiltersByScope((prev) => ({
                      ...prev,
                      [activeShelfScope]: { ...EMPTY_FILTERS },
                    }))
                  }
                  onNavigateTab={navigateTab}
                  onOpenVolume={handleOpenVolume}
                  onOpenSeries={handleOpenSeries}
                  onToggleOwned={toggleOwned}
                  onToggleRead={toggleRead}
                  onToggleWishlist={toggleWishlist}
                  onContextMenu={handleContextMenu}
                />
              );
            })()
          ) : activeTab === 'authors' ? (
            <AuthorsDirectoryView
              volumes={volumes}
              authorsDb={authors}
              onOpenAuthor={handleOpenAuthor}
            />
          ) : activeTab === 'publishers' ? (
            <PublishersDirectoryView
              volumes={volumes}
              publishersDb={publishers}
              onOpenPublisher={handleOpenPublisher}
            />
          ) : activeTab === 'search' ? (
            <SearchView
              query={searchQuery}
              onQueryChange={setSearchQuery}
              onClose={exitSearch}
              volumes={volumes}
              seriesGroups={seriesGroups}
              authorsDb={authors}
              publishersDb={publishers}
              collection={collection}
              onOpenVolume={handleOpenVolume}
              onOpenSeries={handleOpenSeries}
              onOpenAuthor={handleOpenAuthor}
              onOpenPublisher={handleOpenPublisher}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
            />
          ) : (
            <ProfileView
              profile={profile}
              volumes={volumes}
              seriesGroups={seriesGroups}
              authorsDb={authors}
              publishersDb={publishers}
              collection={collection}
              activities={activities}
              authReady={authState.authReady}
              cloudSyncing={cloudSyncing}
              authUser={authState.user}
              isCloudVerified={authState.isCloudVerified}
              authBusy={authState.authBusy}
              onOpenAuth={() => setAuthModalOpen(true)}
              onSignOut={handleSignOut}
              onResendVerification={authState.resendVerificationEmail}
              onRefreshVerification={authState.refreshVerificationStatus}
              onEditProfile={() => setProfileModalOpen(true)}
              onNavigateTab={navigateTab}
              onNavigateShelf={navigateShelf}
              onOpenVolume={handleOpenVolume}
              onOpenSeries={handleOpenSeries}
              onOpenAuthor={handleOpenAuthor}
              onOpenPublisher={handleOpenPublisher}
              onFilterByFacet={handleFilterByFacet}
              onToggleOwned={toggleOwned}
              onToggleRead={toggleRead}
              onToggleWishlist={toggleWishlist}
              onContextMenu={handleContextMenu}
              pushToast={pushToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom 4-Tab Navigation Bar (no Progress/Achievements on mobile; >= 48px touch targets + iOS safe-area) */}
      <nav
        aria-label="Мобильная навигация"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-[#E4E7EC] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden dark:border-[#232832] dark:bg-[#12151B]/95"
      >
        {mobileNavTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            tab.id === 'catalog'
              ? activeTab === 'catalog' || activeTab === 'authors' || activeTab === 'publishers'
              : activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTab(tab.id)}
              className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors active:opacity-75 ${
                isActive
                  ? 'text-[#D93829] dark:text-[#F05243]'
                  : 'text-[#525866] dark:text-[#949BA8]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[2px] w-8 rounded-full bg-[#D93829] dark:bg-[#F05243]"
                />
              )}
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Scroll to Top Button */}
      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Наверх"
          title="Наверх"
          className="animate-overlay-fade fixed right-5 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 flex h-10 w-10 items-center justify-center rounded-full border border-[#D8DCE3] bg-white text-[#111318] shadow-md transition-transform hover:-translate-y-0.5 lg:bottom-6 dark:border-[#2A303C] dark:bg-[#181C23] dark:text-[#F3F5F8]"
        >
          <ArrowUp className="h-4 w-4" />
        </button>
      )}

      {/* Overlays & Modals */}
      <VolumeContextMenu
        menu={contextMenu}
        entry={contextMenu ? collection[contextMenu.volume.id] : undefined}
        onClose={() => setContextMenu(null)}
        onOpenSeries={handleOpenSeries}
        onToggleOwned={toggleOwned}
        onToggleRead={toggleRead}
        onToggleWishlist={toggleWishlist}
        onCopyLink={handleCopyVolumeLink}
      />

      {profile && authState.isCloudVerified && (
        <ProfileEditModal
          open={profileModalOpen}
          profile={profile}
          googlePhotoUrl={authState.user?.photoURL || ''}
          onClose={() => setProfileModalOpen(false)}
          onSave={(next) => {
            setProfile(next);
            pushToast('Профиль обновлён', { tone: 'success' });
          }}
          onClearLibrary={clearLibrary}
        />
      )}

      {authModalElement}

      <AboutModal
        open={aboutModalOpen}
        totalVolumes={volumes.length}
        totalSeries={seriesGroups.length}
        totalAuthors={totalUniqueAuthors}
        totalPublishers={totalUniquePublishers}
        onClose={() => setAboutModalOpen(false)}
      />

      {isAdmin && (
        <CatalogAdminModal
          open={adminModalOpen}
          initialMode={adminModalMode}
          volumes={volumes}
          seriesGroups={seriesGroups}
          seriesDb={seriesDb}
          publishersDb={publishers}
          baseVolumeIds={baseVolumeIds}
          cloudVolumes={cloudVolumes}
          cloudSeries={cloudSeries}
          onClose={() => setAdminModalOpen(false)}
          onSaveVolume={saveCatalogVolume}
          onDeleteVolume={deleteCatalogVolume}
          onSaveSeries={saveCatalogSeries}
          onDeleteSeries={deleteCatalogSeries}
          pushToast={pushToast}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
