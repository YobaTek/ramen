export interface MangaVolume {
  id: string;
  t: string;
  series?: string;
  a?: string[];
  g?: string[];
  v?: number | string;
  p?: number;
  y?: string | number;
  isbn?: string;
  pub?: string;
  c?: string;
  desc?: string;
  type?: string;
  ageRating?: string;
  status?: string;
  oneshot?: boolean;
  binding?: string;
  ozonUrl?: string;
  wbUrl?: string;
  chitaiUrl?: string;
}

export interface AuthorRecord {
  name: string;
  aliases?: string[];
  photo?: string;
  bio?: string;
  birth?: string;
  death?: string;
  links?: Record<string, string>;
}

export interface PublisherRecord {
  name: string;
  aliases?: string[];
  photo?: string;
  bio?: string;
  birth?: string;
  death?: string;
  links?: Record<string, string>;
}

export interface SeriesRecord {
  id: string;
  name: string;
  status?: string;
  desc?: string;
  medal?: string;
}

export interface CollectionEntry {
  owned: boolean;
  read: boolean;
  wishlist: boolean;
  rating?: number;
  readAt?: number;
  ownedAt?: number;
  updatedAt: number;
}

export type ActivityType =
  | 'owned_add'
  | 'owned_remove'
  | 'read_add'
  | 'read_remove'
  | 'wishlist_add'
  | 'wishlist_remove'
  | 'rate_set';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  volumeId: string;
  volumeTitle: string;
  volumeNumber?: number | string;
  rating?: number;
  createdAtMs: number;
}

export interface UserProfile {
  displayName: string;
  username: string;
  avatarUrl: string;
  favoriteGenre: string;
  bio: string;
}

export interface CommentItem {
  id: string;
  threadId: string;
  uid: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string;
  volumeId: string;
  volumeLabel: string;
  text: string;
  hasSpoiler: boolean;
  edited: boolean;
  createdAtMs: number;
  updatedAtMs?: number;
}

export interface SeriesGroup {
  id?: string;
  key: string;
  name: string;
  desc?: string;
  volumes: MangaVolume[];
  leadVolume: MangaVolume;
  totalCount: number;
  ownedCount: number;
  readCount: number;
  wishlistCount: number;
  totalPages: number;
  yearMin: number | null;
  yearMax: number | null;
  authors: string[];
  publisher: string;
  genres: string[];
  ageRating: string;
  type: string;
  status: string;
  medal?: string;
}

export type NavTab =
  | 'home'
  | 'catalog'
  | 'shelf'
  | 'authors'
  | 'publishers'
  | 'profile'
  | 'search';

export type ShelfTab = 'owned' | 'read' | 'wishlist' | 'missing' | 'series_map';

export type CatalogMode = 'volumes' | 'series' | 'oneshots';
export type ViewStyle = 'cards' | 'list';
export type SortOption = 'title' | 'year_desc' | 'year_asc' | 'pages_desc' | 'volume';

export interface CatalogFilters {
  type: string;
  publisher: string;
  genre: string;
  ageRating: string;
  binding: string;
  status: string;
}

export interface ContextMenuState {
  volume: MangaVolume;
  x: number;
  y: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone?: 'neutral' | 'success' | 'info';
  undo?: () => void;
}

export interface TelegramTextToken {
  kind: 'text' | 'bold' | 'italic' | 'link' | 'code' | 'br';
  text?: string;
  href?: string;
}

export interface TelegramPost {
  id: string;
  postNumber: number;
  link: string;
  dateIso: string;
  views: string;
  photos: string[];
  tokens: TelegramTextToken[];
  plainText: string;
}

export interface TelegramFeedResponse {
  success: boolean;
  channel: {
    handle: string;
    title: string;
    url: string;
    avatarUrl: string;
  };
  fetchedAt: number;
  posts: TelegramPost[];
  error?: string;
}

