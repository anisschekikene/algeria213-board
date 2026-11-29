import { formatWilayaLabel, normalizeSearchText } from './wilayas';

export const BOARD_CATEGORIES = [
  'projects',
  'freelance',
  'housing',
  'services',
] as const;

export type BoardCategory = (typeof BOARD_CATEGORIES)[number];

export type BoardCategoryFilter = 'all' | BoardCategory;

export const CATEGORY_LABELS: Readonly<Record<BoardCategory, string>> = {
  projects: 'Builders / Projects',
  freelance: 'Freelance & Jobs',
  housing: 'Housing / Coloc',
  services: 'Local Services',
};

export const CATEGORY_SHORT_LABELS: Readonly<Record<BoardCategory, string>> = {
  projects: 'Projects',
  freelance: 'Freelance',
  housing: 'Housing',
  services: 'Services',
};

export type ListingStatus = 'approved' | 'pending' | 'closed';

export type BoardListing = {
  id: string;
  title: string;
  summary: string;
  category: BoardCategory;
  wilayaCode: string;
  contactHint: string;
  authorUsername: string;
  status: ListingStatus;
  createdAt: string;
  expiresAt: string;
  closedAt: string | null;
};

export type BannedUserRecord = {
  username: string;
  reason: string;
  bannedBy: string;
  bannedAt: string;
};

export type BoardState = {
  listings: BoardListing[];
  myListings: BoardListing[];
  categoryCounts: Record<BoardCategory, number>;
  totalActiveCount: number;
  pendingCount: number;
  strictMode: boolean;
  isModerator: boolean;
  isBanned: boolean;
  username: string | null;
  subredditName: string;
};

export type ModQueueState = {
  pending: BoardListing[];
  bans: BannedUserRecord[];
  strictMode: boolean;
};

export type CreateListingResult = {
  status: 'approved' | 'pending';
  listing: BoardListing;
  message: string;
  state: BoardState;
};

export const TITLE_MIN_LENGTH = 5;
export const TITLE_MAX_LENGTH = 80;
export const SUMMARY_MIN_LENGTH = 15;
export const SUMMARY_MAX_LENGTH = 240;
export const CONTACT_HINT_MIN_LENGTH = 3;
export const CONTACT_HINT_MAX_LENGTH = 80;
export const DEFAULT_CONTACT_HINT = 'DM me on Reddit';
export const BAN_REASON_MAX_LENGTH = 160;
export const LISTING_TTL_DAYS = 14;
export const LISTING_TTL_MS = LISTING_TTL_DAYS * 86_400_000;

export const normalizeSingleLineText = (raw: string): string =>
  raw.trim().replace(/\s+/g, ' ');

export const isListingExpired = (
  listing: Pick<BoardListing, 'expiresAt'>,
  nowMs: number = Date.now()
): boolean => {
  const expiresMs = Date.parse(listing.expiresAt);
  if (!Number.isFinite(expiresMs)) return true;
  return expiresMs <= nowMs;
};

export const getDaysRemaining = (
  expiresAt: string,
  nowMs: number = Date.now()
): number => {
  const expiresMs = Date.parse(expiresAt);
  if (!Number.isFinite(expiresMs)) return 0;
  return Math.max(0, Math.ceil((expiresMs - nowMs) / 86_400_000));
};

export type ListingFilterOptions = {
  category: BoardCategoryFilter;
  wilayaCode: string;
  query: string;
};

export const filterListings = (
  listings: readonly BoardListing[],
  options: ListingFilterOptions
): BoardListing[] => {
  const normalizedQuery = normalizeSearchText(options.query);

  return listings.filter((item) => {
    if (options.category !== 'all' && item.category !== options.category) {
      return false;
    }
    if (
      options.wilayaCode !== 'all' &&
      item.wilayaCode !== options.wilayaCode
    ) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    const fields = [
      item.title,
      item.summary,
      item.contactHint,
      item.authorUsername,
      item.wilayaCode,
      formatWilayaLabel(item.wilayaCode),
      CATEGORY_LABELS[item.category],
    ].map(normalizeSearchText);

    return fields.some((field) => field.includes(normalizedQuery));
  });
};
