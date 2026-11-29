import { randomUUID } from 'node:crypto';
import { context, reddit, redis } from '@devvit/web/server';
import { TRPCError } from '@trpc/server';
import {
  BAN_REASON_MAX_LENGTH,
  BOARD_CATEGORIES,
  CONTACT_HINT_MAX_LENGTH,
  CONTACT_HINT_MIN_LENGTH,
  DEFAULT_CONTACT_HINT,
  LISTING_TTL_MS,
  SUMMARY_MAX_LENGTH,
  SUMMARY_MIN_LENGTH,
  TITLE_MAX_LENGTH,
  TITLE_MIN_LENGTH,
  isListingExpired,
  normalizeSingleLineText,
  type BannedUserRecord,
  type BoardCategory,
  type BoardListing,
  type BoardState,
  type CreateListingResult,
  type ModQueueState,
} from '../../shared/board';
import { validateBoardTextField } from '../../shared/filters';
import { BOARD_WILAYA_BY_CODE, hasForbiddenDash } from '../../shared/wilayas';

export const AUTO_APPROVE_MIN_ACCOUNT_AGE_DAYS = 7;
export const AUTO_APPROVE_MIN_COMBINED_KARMA = 10;
export const RATE_LIMIT_MAX_DAILY = 3;
export const RATE_LIMIT_DAILY_SECONDS = 86_400;
export const RATE_LIMIT_COOLDOWN_SECONDS = 300;
export const MAX_ACTIVE_LISTINGS = 200;
export const MAX_PENDING_LISTINGS = 200;

export const KEYS = {
  listings: 'board:listings',
  pending: 'board:pending',
  settings: 'board:settings',
  bans: 'board:bans',
  history: 'board:history',
  rateDaily: (username: string) => `board:rate:daily:${username.toLowerCase()}`,
  rateCooldown: (username: string) =>
    `board:rate:cool:${username.toLowerCase()}`,
};

type BoardSettings = {
  strictMode: boolean;
};

type UserBoardHistory = {
  rejections: number;
  modDeletions: number;
  everBanned: boolean;
  lastFlaggedAt: string;
};

export type ModeratorCheckResult = {
  username: string | null;
  isModerator: boolean;
};

export const checkIsCurrentUserModerator =
  async (): Promise<ModeratorCheckResult> => {
    let username: string | null = null;
    try {
      username = (await reddit.getCurrentUsername()) ?? null;
    } catch {
      return { username: null, isModerator: false };
    }

    if (!username || !context.subredditName) {
      return { username, isModerator: false };
    }

    try {
      const mods = await reddit
        .getModerators({
          subredditName: context.subredditName,
          username,
          limit: 1,
        })
        .all();
      return {
        username,
        isModerator: mods.some(
          (mod) => mod.username.toLowerCase() === username.toLowerCase()
        ),
      };
    } catch {
      return { username, isModerator: false };
    }
  };

const readJsonRecord = async <T>(key: string, fallback: T): Promise<T> => {
  const raw = await redis.get(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const readListingsArray = async (key: string): Promise<BoardListing[]> => {
  const parsed = await readJsonRecord<unknown>(key, []);
  return Array.isArray(parsed) ? (parsed as BoardListing[]) : [];
};

const readSettings = async (): Promise<BoardSettings> => {
  const parsed = await readJsonRecord<Partial<BoardSettings>>(KEYS.settings, {
    strictMode: false,
  });
  return {
    strictMode: Boolean(parsed.strictMode),
  };
};

const readBans = async (): Promise<Record<string, BannedUserRecord>> => {
  const parsed = await readJsonRecord<unknown>(KEYS.bans, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, BannedUserRecord>;
};

const readHistory = async (): Promise<Record<string, UserBoardHistory>> => {
  const parsed = await readJsonRecord<unknown>(KEYS.history, {});
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, UserBoardHistory>;
};

const writeJson = async (key: string, value: unknown): Promise<void> => {
  await redis.set(key, JSON.stringify(value));
};

const pruneExpired = (
  items: readonly BoardListing[],
  nowMs: number
): BoardListing[] => items.filter((item) => !isListingExpired(item, nowMs));

const buildCategoryCounts = (
  approved: readonly BoardListing[]
): Record<BoardCategory, number> => {
  const counts: Record<BoardCategory, number> = {
    projects: 0,
    freelance: 0,
    housing: 0,
    services: 0,
  };
  for (const item of approved) {
    counts[item.category] += 1;
  }
  return counts;
};

const sortNewestFirst = (items: readonly BoardListing[]): BoardListing[] =>
  [...items].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );

const buildBoardStateSnapshot = (params: {
  activeListings: BoardListing[];
  activePending: BoardListing[];
  settings: BoardSettings;
  bans: Record<string, BannedUserRecord>;
  auth: ModeratorCheckResult;
}): BoardState => {
  const { activeListings, activePending, settings, bans, auth } = params;
  const approvedListings = sortNewestFirst(
    activeListings.filter((item) => item.status === 'approved')
  );
  const categoryCounts = buildCategoryCounts(approvedListings);

  const userLower = auth.username?.toLowerCase() ?? null;
  const myListings = userLower
    ? sortNewestFirst([
        ...activePending.filter(
          (item) => item.authorUsername.toLowerCase() === userLower
        ),
        ...activeListings.filter(
          (item) => item.authorUsername.toLowerCase() === userLower
        ),
      ])
    : [];

  return {
    listings: approvedListings,
    myListings,
    categoryCounts,
    totalActiveCount: approvedListings.length,
    pendingCount: auth.isModerator ? activePending.length : 0,
    strictMode: settings.strictMode,
    isModerator: auth.isModerator,
    isBanned: Boolean(userLower && bans[userLower]),
    username: auth.username,
    subredditName: context.subredditName || 'Algeria_213',
  };
};

export const getBoardState = async (
  now: Date = new Date()
): Promise<BoardState> => {
  const nowMs = now.getTime();
  const [auth, rawListings, rawPending, settings, bans] = await Promise.all([
    checkIsCurrentUserModerator(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readSettings(),
    readBans(),
  ]);

  return buildBoardStateSnapshot({
    activeListings: pruneExpired(rawListings, nowMs),
    activePending: pruneExpired(rawPending, nowMs),
    settings,
    bans,
    auth,
  });
};

export type TrustEvaluation = {
  autoApprove: boolean;
  reason:
    | 'trusted_account'
    | 'strict_mode'
    | 'flagged_history'
    | 'new_or_low_karma'
    | 'lookup_fallback';
};

export const evaluateAuthorTrust = async (
  username: string,
  nowMs: number,
  options?: {
    settings?: BoardSettings;
    history?: Record<string, UserBoardHistory>;
  }
): Promise<TrustEvaluation> => {
  const settings = options?.settings ?? (await readSettings());
  if (settings.strictMode) {
    return { autoApprove: false, reason: 'strict_mode' };
  }

  const history = options?.history ?? (await readHistory());
  const historyEntry = history[username.toLowerCase()];
  if (
    historyEntry &&
    (historyEntry.rejections > 0 ||
      historyEntry.modDeletions > 0 ||
      historyEntry.everBanned)
  ) {
    return { autoApprove: false, reason: 'flagged_history' };
  }

  try {
    const user = await reddit.getUserByUsername(username);
    if (
      !user ||
      !(user.createdAt instanceof Date) ||
      !Number.isFinite(user.createdAt.getTime())
    ) {
      return { autoApprove: false, reason: 'lookup_fallback' };
    }

    const ageMs = nowMs - user.createdAt.getTime();
    const minAgeMs = AUTO_APPROVE_MIN_ACCOUNT_AGE_DAYS * 86_400_000;
    const combinedKarma = (user.linkKarma ?? 0) + (user.commentKarma ?? 0);

    if (ageMs >= minAgeMs && combinedKarma >= AUTO_APPROVE_MIN_COMBINED_KARMA) {
      return { autoApprove: true, reason: 'trusted_account' };
    }

    return { autoApprove: false, reason: 'new_or_low_karma' };
  } catch {
    return { autoApprove: false, reason: 'lookup_fallback' };
  }
};

export type CreateListingInput = {
  category: string;
  wilayaCode: string;
  title: string;
  summary: string;
  contactHint?: string;
};

export const createListing = async (
  input: CreateListingInput,
  now: Date = new Date()
): Promise<CreateListingResult> => {
  const auth = await checkIsCurrentUserModerator();
  if (!auth.username) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'Sign in to Reddit to post a listing.',
    });
  }
  const username = auth.username;
  const userLower = username.toLowerCase();

  const bans = await readBans();
  if (bans[userLower]) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message:
        'You cannot post on this board right now. Contact r/Algeria_213 moderators via Modmail.',
    });
  }

  // Validate all inputs before consuming cooldown or daily rate-limit quota
  if (!BOARD_CATEGORIES.includes(input.category as BoardCategory)) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Choose a valid listing category.',
    });
  }
  const category = input.category as BoardCategory;

  const wilayaCode = input.wilayaCode.trim();
  if (!BOARD_WILAYA_BY_CODE[wilayaCode]) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Select a valid wilaya or Remote / All Algeria.',
    });
  }

  const titleCheck = validateBoardTextField(input.title, {
    label: 'Title',
    minLength: TITLE_MIN_LENGTH,
    maxLength: TITLE_MAX_LENGTH,
  });
  if (titleCheck.error) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: titleCheck.error,
    });
  }

  const summaryCheck = validateBoardTextField(input.summary, {
    label: 'Summary',
    minLength: SUMMARY_MIN_LENGTH,
    maxLength: SUMMARY_MAX_LENGTH,
  });
  if (summaryCheck.error) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: summaryCheck.error,
    });
  }

  const contactCheck = validateBoardTextField(
    input.contactHint ?? DEFAULT_CONTACT_HINT,
    {
      label: 'Contact hint',
      minLength: CONTACT_HINT_MIN_LENGTH,
      maxLength: CONTACT_HINT_MAX_LENGTH,
    }
  );
  if (contactCheck.error) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: contactCheck.error,
    });
  }

  // Enforce per-user cooldown and daily cap
  const coolKey = KEYS.rateCooldown(username);
  const existingCooldown = await redis.get(coolKey);
  if (existingCooldown) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: 'Please wait a few minutes before posting another listing.',
    });
  }

  const dailyKey = KEYS.rateDaily(username);
  const dailyCount = await redis.incrBy(dailyKey, 1);
  if (dailyCount === 1) {
    await redis.expire(dailyKey, RATE_LIMIT_DAILY_SECONDS);
  }
  if (dailyCount > RATE_LIMIT_MAX_DAILY) {
    throw new TRPCError({
      code: 'TOO_MANY_REQUESTS',
      message: `Daily limit reached (${RATE_LIMIT_MAX_DAILY} listings per 24 hours).`,
    });
  }

  await redis.set(coolKey, '1');
  await redis.expire(coolKey, RATE_LIMIT_COOLDOWN_SECONDS);

  const nowMs = now.getTime();
  const [settings, history, rawListings, rawPending] = await Promise.all([
    readSettings(),
    readHistory(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
  ]);

  const trust = await evaluateAuthorTrust(username, nowMs, {
    settings,
    history,
  });

  const initialStatus: 'approved' | 'pending' = trust.autoApprove
    ? 'approved'
    : 'pending';

  const listing: BoardListing = {
    id: randomUUID(),
    title: titleCheck.normalized,
    summary: summaryCheck.normalized,
    category,
    wilayaCode,
    contactHint: contactCheck.normalized,
    authorUsername: username,
    status: initialStatus,
    createdAt: now.toISOString(),
    expiresAt: new Date(nowMs + LISTING_TTL_MS).toISOString(),
    closedAt: null,
  };

  let activeListings = pruneExpired(rawListings, nowMs);
  let activePending = pruneExpired(rawPending, nowMs);

  if (initialStatus === 'approved') {
    activeListings = [listing, ...activeListings].slice(0, MAX_ACTIVE_LISTINGS);
    await writeJson(KEYS.listings, activeListings);
  } else {
    activePending = [listing, ...activePending].slice(0, MAX_PENDING_LISTINGS);
    await writeJson(KEYS.pending, activePending);
  }

  const state = buildBoardStateSnapshot({
    activeListings,
    activePending,
    settings,
    bans,
    auth,
  });

  const message =
    initialStatus === 'approved'
      ? 'Your listing is live on the board for 14 days.'
      : settings.strictMode
        ? 'Strict review mode is on. Your listing is queued for a moderator.'
        : 'Your listing is queued for moderator review and will appear once approved.';

  return {
    status: initialStatus,
    listing,
    message,
    state,
  };
};

export const closeListing = async (
  listingId: string,
  now: Date = new Date()
): Promise<BoardState> => {
  const auth = await checkIsCurrentUserModerator();
  if (!auth.username) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'Sign in to Reddit to manage your listings.',
    });
  }
  const userLower = auth.username.toLowerCase();
  const nowMs = now.getTime();

  const [rawListings, rawPending, settings, bans] = await Promise.all([
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readSettings(),
    readBans(),
  ]);

  let activeListings = pruneExpired(rawListings, nowMs);
  let activePending = pruneExpired(rawPending, nowMs);

  const activeIdx = activeListings.findIndex((item) => item.id === listingId);
  const pendingIdx = activePending.findIndex((item) => item.id === listingId);

  const target =
    activeIdx >= 0
      ? activeListings[activeIdx]
      : pendingIdx >= 0
        ? activePending[pendingIdx]
        : undefined;

  if (!target) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Listing not found or already expired.',
    });
  }

  if (target.authorUsername.toLowerCase() !== userLower) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'You can only close your own listings.',
    });
  }

  const closedItem: BoardListing = {
    ...target,
    status: 'closed',
    closedAt: target.closedAt ?? now.toISOString(),
  };

  if (pendingIdx >= 0) {
    activePending = activePending.filter((item) => item.id !== listingId);
    activeListings = [closedItem, ...activeListings].slice(
      0,
      MAX_ACTIVE_LISTINGS
    );
    await Promise.all([
      writeJson(KEYS.pending, activePending),
      writeJson(KEYS.listings, activeListings),
    ]);
  } else {
    activeListings = activeListings.map((item) =>
      item.id === listingId ? closedItem : item
    );
    await writeJson(KEYS.listings, activeListings);
  }

  return buildBoardStateSnapshot({
    activeListings,
    activePending,
    settings,
    bans,
    auth,
  });
};

export const deleteOwnListing = async (
  listingId: string,
  now: Date = new Date()
): Promise<BoardState> => {
  const auth = await checkIsCurrentUserModerator();
  if (!auth.username) {
    throw new TRPCError({
      code: 'UNAUTHORIZED',
      message: 'Sign in to Reddit to manage your listings.',
    });
  }
  const userLower = auth.username.toLowerCase();
  const nowMs = now.getTime();

  const [rawListings, rawPending, settings, bans] = await Promise.all([
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readSettings(),
    readBans(),
  ]);

  let activeListings = pruneExpired(rawListings, nowMs);
  let activePending = pruneExpired(rawPending, nowMs);

  const target =
    activeListings.find((item) => item.id === listingId) ??
    activePending.find((item) => item.id === listingId);

  if (!target) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Listing not found or already expired.',
    });
  }

  if (target.authorUsername.toLowerCase() !== userLower) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'You can only delete your own listings.',
    });
  }

  const wasActive = activeListings.some((item) => item.id === listingId);
  const wasPending = activePending.some((item) => item.id === listingId);

  if (wasActive) {
    activeListings = activeListings.filter((item) => item.id !== listingId);
    await writeJson(KEYS.listings, activeListings);
  }
  if (wasPending) {
    activePending = activePending.filter((item) => item.id !== listingId);
    await writeJson(KEYS.pending, activePending);
  }

  return buildBoardStateSnapshot({
    activeListings,
    activePending,
    settings,
    bans,
    auth,
  });
};

const buildModQueueSnapshot = (params: {
  activePending: BoardListing[];
  bans: Record<string, BannedUserRecord>;
  settings: BoardSettings;
}): ModQueueState => ({
  pending: sortNewestFirst(params.activePending),
  bans: Object.values(params.bans).sort(
    (a, b) => Date.parse(b.bannedAt) - Date.parse(a.bannedAt)
  ),
  strictMode: params.settings.strictMode,
});

export const getModQueue = async (
  now: Date = new Date()
): Promise<ModQueueState> => {
  const nowMs = now.getTime();
  const [rawPending, bans, settings] = await Promise.all([
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  return buildModQueueSnapshot({
    activePending: pruneExpired(rawPending, nowMs),
    bans,
    settings,
  });
};

export const approveListing = async (
  listingId: string,
  now: Date = new Date()
): Promise<{ queue: ModQueueState; state: BoardState }> => {
  const nowMs = now.getTime();
  const [auth, rawListings, rawPending, bans, settings] = await Promise.all([
    checkIsCurrentUserModerator(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  let activeListings = pruneExpired(rawListings, nowMs);
  let activePending = pruneExpired(rawPending, nowMs);

  const target = activePending.find((item) => item.id === listingId);
  if (!target) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Pending listing not found or already expired.',
    });
  }

  const approvedItem: BoardListing = {
    ...target,
    status: 'approved',
    closedAt: null,
  };

  activePending = activePending.filter((item) => item.id !== listingId);
  activeListings = [approvedItem, ...activeListings].slice(
    0,
    MAX_ACTIVE_LISTINGS
  );

  await Promise.all([
    writeJson(KEYS.pending, activePending),
    writeJson(KEYS.listings, activeListings),
  ]);

  return {
    queue: buildModQueueSnapshot({ activePending, bans, settings }),
    state: buildBoardStateSnapshot({
      activeListings,
      activePending,
      settings,
      bans,
      auth,
    }),
  };
};

const recordModStrike = async (
  authorUsername: string,
  kind: 'rejection' | 'modDeletion' | 'ban',
  now: Date
): Promise<void> => {
  const history = await readHistory();
  const key = authorUsername.toLowerCase();
  const current = history[key] ?? {
    rejections: 0,
    modDeletions: 0,
    everBanned: false,
    lastFlaggedAt: now.toISOString(),
  };

  history[key] = {
    rejections:
      kind === 'rejection' ? current.rejections + 1 : current.rejections,
    modDeletions:
      kind === 'modDeletion' ? current.modDeletions + 1 : current.modDeletions,
    everBanned: kind === 'ban' ? true : current.everBanned,
    lastFlaggedAt: now.toISOString(),
  };

  await writeJson(KEYS.history, history);
};

export const rejectListing = async (
  listingId: string,
  now: Date = new Date()
): Promise<{ queue: ModQueueState; state: BoardState }> => {
  const nowMs = now.getTime();
  const [auth, rawListings, rawPending, bans, settings] = await Promise.all([
    checkIsCurrentUserModerator(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  const activeListings = pruneExpired(rawListings, nowMs);
  let activePending = pruneExpired(rawPending, nowMs);

  const target = activePending.find((item) => item.id === listingId);
  if (!target) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Pending listing not found or already expired.',
    });
  }

  activePending = activePending.filter((item) => item.id !== listingId);
  await Promise.all([
    writeJson(KEYS.pending, activePending),
    recordModStrike(target.authorUsername, 'rejection', now),
  ]);

  return {
    queue: buildModQueueSnapshot({ activePending, bans, settings }),
    state: buildBoardStateSnapshot({
      activeListings,
      activePending,
      settings,
      bans,
      auth,
    }),
  };
};

export const deleteListing = async (
  listingId: string,
  now: Date = new Date()
): Promise<{ queue: ModQueueState; state: BoardState }> => {
  const nowMs = now.getTime();
  const [auth, rawListings, rawPending, bans, settings] = await Promise.all([
    checkIsCurrentUserModerator(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  let activeListings = pruneExpired(rawListings, nowMs);
  const activePending = pruneExpired(rawPending, nowMs);

  const target = activeListings.find((item) => item.id === listingId);
  if (!target) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'Listing not found or already expired.',
    });
  }

  activeListings = activeListings.filter((item) => item.id !== listingId);
  await Promise.all([
    writeJson(KEYS.listings, activeListings),
    recordModStrike(target.authorUsername, 'modDeletion', now),
  ]);

  return {
    queue: buildModQueueSnapshot({ activePending, bans, settings }),
    state: buildBoardStateSnapshot({
      activeListings,
      activePending,
      settings,
      bans,
      auth,
    }),
  };
};

export const banUser = async (
  rawUsername: string,
  rawReason: string,
  modUsername: string,
  now: Date = new Date()
): Promise<ModQueueState> => {
  const username = normalizeSingleLineText(rawUsername).replace(/^u\//i, '');
  if (!username) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Enter a valid Reddit username to ban.',
    });
  }

  if (username.toLowerCase() === modUsername.toLowerCase()) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'You cannot ban your own account from the board.',
    });
  }

  const normalizedReason = normalizeSingleLineText(rawReason);
  if (normalizedReason.length > BAN_REASON_MAX_LENGTH) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: `Ban reason cannot exceed ${BAN_REASON_MAX_LENGTH} characters.`,
    });
  }
  if (hasForbiddenDash(normalizedReason)) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'Ban reason cannot contain em or en dashes.',
    });
  }

  const reason = normalizedReason || 'Removed by subreddit moderator';
  const nowMs = now.getTime();

  const [rawPending, bans, settings] = await Promise.all([
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  const lower = username.toLowerCase();
  bans[lower] = {
    username,
    reason,
    bannedBy: modUsername,
    bannedAt: now.toISOString(),
  };

  await Promise.all([
    writeJson(KEYS.bans, bans),
    recordModStrike(username, 'ban', now),
  ]);

  return buildModQueueSnapshot({
    activePending: pruneExpired(rawPending, nowMs),
    bans,
    settings,
  });
};

export const unbanUser = async (
  rawUsername: string,
  now: Date = new Date()
): Promise<ModQueueState> => {
  const username = normalizeSingleLineText(rawUsername).replace(/^u\//i, '');
  const lower = username.toLowerCase();

  const [rawPending, bans, settings] = await Promise.all([
    readListingsArray(KEYS.pending),
    readBans(),
    readSettings(),
  ]);

  if (!lower || !bans[lower]) {
    throw new TRPCError({
      code: 'NOT_FOUND',
      message: 'That user is not currently banned on the board.',
    });
  }

  delete bans[lower];
  await writeJson(KEYS.bans, bans);

  return buildModQueueSnapshot({
    activePending: pruneExpired(rawPending, now.getTime()),
    bans,
    settings,
  });
};

export const setStrictMode = async (
  strictMode: boolean,
  now: Date = new Date()
): Promise<{ strictMode: boolean; queue: ModQueueState; state: BoardState }> => {
  const nowMs = now.getTime();
  const settings: BoardSettings = { strictMode };
  await writeJson(KEYS.settings, settings);

  const [auth, rawListings, rawPending, bans] = await Promise.all([
    checkIsCurrentUserModerator(),
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
    readBans(),
  ]);

  const activeListings = pruneExpired(rawListings, nowMs);
  const activePending = pruneExpired(rawPending, nowMs);

  return {
    strictMode,
    queue: buildModQueueSnapshot({ activePending, bans, settings }),
    state: buildBoardStateSnapshot({
      activeListings,
      activePending,
      settings,
      bans,
      auth,
    }),
  };
};

export type CleanupExpiredResult = {
  removedActive: number;
  removedPending: number;
  remainingActive: number;
  remainingPending: number;
};

export const cleanupExpiredListings = async (
  now: Date = new Date()
): Promise<CleanupExpiredResult> => {
  const nowMs = now.getTime();
  const [rawListings, rawPending] = await Promise.all([
    readListingsArray(KEYS.listings),
    readListingsArray(KEYS.pending),
  ]);

  const remainingActiveList = pruneExpired(rawListings, nowMs);
  const remainingPendingList = pruneExpired(rawPending, nowMs);

  const removedActive = rawListings.length - remainingActiveList.length;
  const removedPending = rawPending.length - remainingPendingList.length;

  const writes: Promise<void>[] = [];
  if (removedActive > 0) {
    writes.push(writeJson(KEYS.listings, remainingActiveList));
  }
  if (removedPending > 0) {
    writes.push(writeJson(KEYS.pending, remainingPendingList));
  }
  if (writes.length > 0) {
    await Promise.all(writes);
  }

  return {
    removedActive,
    removedPending,
    remainingActive: remainingActiveList.length,
    remainingPending: remainingPendingList.length,
  };
};
