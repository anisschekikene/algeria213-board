import './index.css';

import { navigateTo, showToast } from '@devvit/web/client';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createRoot } from 'react-dom/client';
import {
  BAN_REASON_MAX_LENGTH,
  BOARD_CATEGORIES,
  CATEGORY_LABELS,
  CATEGORY_SHORT_LABELS,
  CONTACT_HINT_MAX_LENGTH,
  CONTACT_HINT_MIN_LENGTH,
  DEFAULT_CONTACT_HINT,
  LISTING_TTL_DAYS,
  SUMMARY_MAX_LENGTH,
  SUMMARY_MIN_LENGTH,
  TITLE_MAX_LENGTH,
  TITLE_MIN_LENGTH,
  filterListings,
  getDaysRemaining,
  normalizeSingleLineText,
  type BoardCategory,
  type BoardCategoryFilter,
  type BoardListing,
  type BoardState,
  type ModQueueState,
} from '../shared/board';
import {
  containsAlgerianPhoneNumber,
  containsUrlOrInvite,
  validateBoardTextField,
} from '../shared/filters';
import {
  BOARD_WILAYAS,
  formatWilayaLabel,
  hasForbiddenDash,
} from '../shared/wilayas';
import { AlgeriaMark } from './components/AlgeriaEmblem';
import { trpc } from './trpc';
import { cn, formatShortDate } from './utils';

type Tab = 'board' | 'post' | 'mod';

const CATEGORY_TABS: readonly BoardCategoryFilter[] = [
  'all',
  ...BOARD_CATEGORIES,
];

const getPreflightWarning = (raw: string): string | null => {
  const normalized = normalizeSingleLineText(raw);
  if (!normalized) return null;
  if (hasForbiddenDash(normalized)) {
    return 'Em and en dashes are not allowed.';
  }
  if (containsAlgerianPhoneNumber(normalized)) {
    return 'Phone numbers are blocked. Ask people to DM you on Reddit instead.';
  }
  if (containsUrlOrInvite(normalized)) {
    return 'External links and group invites are blocked. Use Reddit DMs instead.';
  }
  return null;
};

const getListingStatusLabel = (status: BoardListing['status']): string => {
  if (status === 'approved') return 'Live';
  if (status === 'pending') return 'Pending review';
  return 'Closed';
};

export const Game = () => {
  const [state, setState] = useState<BoardState | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('board');

  // Board filters
  const [categoryFilter, setCategoryFilter] =
    useState<BoardCategoryFilter>('all');
  const [wilayaFilter, setWilayaFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Post form state
  const [category, setCategory] = useState<BoardCategory>('projects');
  const [wilayaCode, setWilayaCode] = useState<string>('16');
  const [titleInput, setTitleInput] = useState('');
  const [summaryInput, setSummaryInput] = useState('');
  const [contactInput, setContactInput] = useState(DEFAULT_CONTACT_HINT);
  const [submitting, setSubmitting] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{
    kind: 'approved' | 'pending' | 'error';
    message: string;
  } | null>(null);

  // Author / item action state
  const [busyListingId, setBusyListingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Mod tab state
  const [modQueue, setModQueue] = useState<ModQueueState | null>(null);
  const [modLoading, setModLoading] = useState(false);
  const [modError, setModError] = useState<string | null>(null);
  const [modBusyKey, setModBusyKey] = useState<string | null>(null);
  const [banUsernameInput, setBanUsernameInput] = useState('');
  const [banReasonInput, setBanReasonInput] = useState('');

  const loadBoardState = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const next = await trpc.board.getState.query();
      setState(next);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Could not load the board.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const loadModQueue = useCallback(async () => {
    setModLoading(true);
    setModError(null);
    try {
      const queue = await trpc.mod.getQueue.query();
      setModQueue(queue);
    } catch (err) {
      setModError(
        err instanceof Error ? err.message : 'Could not load moderator queue.'
      );
    } finally {
      setModLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const next = await trpc.board.getState.query();
        if (active) {
          setState(next);
        }
      } catch (err) {
        if (active) {
          setLoadError(
            err instanceof Error ? err.message : 'Could not load the board.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleSelectModTab = () => {
    setActiveTab('mod');
    void loadModQueue();
  };

  const filteredListings = useMemo(() => {
    if (!state) return [];
    return filterListings(state.listings, {
      category: categoryFilter,
      wilayaCode: wilayaFilter,
      query: searchQuery,
    });
  }, [state, categoryFilter, wilayaFilter, searchQuery]);

  const titleNormalized = normalizeSingleLineText(titleInput);
  const summaryNormalized = normalizeSingleLineText(summaryInput);
  const contactNormalized = normalizeSingleLineText(contactInput);

  const titleHint = getPreflightWarning(titleInput);
  const summaryHint = getPreflightWarning(summaryInput);
  const contactHintWarning = getPreflightWarning(contactInput);

  const handleCreateListing = async () => {
    if (!state || state.isBanned || submitting) return;
    setFormFeedback(null);

    const titleCheck = validateBoardTextField(titleInput, {
      label: 'Title',
      minLength: TITLE_MIN_LENGTH,
      maxLength: TITLE_MAX_LENGTH,
    });
    if (titleCheck.error) {
      setFormFeedback({ kind: 'error', message: titleCheck.error });
      return;
    }

    const summaryCheck = validateBoardTextField(summaryInput, {
      label: 'Summary',
      minLength: SUMMARY_MIN_LENGTH,
      maxLength: SUMMARY_MAX_LENGTH,
    });
    if (summaryCheck.error) {
      setFormFeedback({ kind: 'error', message: summaryCheck.error });
      return;
    }

    const contactCheck = validateBoardTextField(contactInput, {
      label: 'Contact hint',
      minLength: CONTACT_HINT_MIN_LENGTH,
      maxLength: CONTACT_HINT_MAX_LENGTH,
    });
    if (contactCheck.error) {
      setFormFeedback({ kind: 'error', message: contactCheck.error });
      return;
    }

    setSubmitting(true);
    try {
      const result = await trpc.board.createListing.mutate({
        category,
        wilayaCode,
        title: titleCheck.normalized,
        summary: summaryCheck.normalized,
        contactHint: contactCheck.normalized,
      });
      setState(result.state);
      setTitleInput('');
      setSummaryInput('');
      setContactInput(DEFAULT_CONTACT_HINT);
      setFormFeedback({
        kind: result.status,
        message: result.message,
      });
      showToast(
        result.status === 'approved'
          ? 'Listing published'
          : 'Listing queued for review'
      );
    } catch (err) {
      setFormFeedback({
        kind: 'error',
        message:
          err instanceof Error ? err.message : 'Could not publish listing.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseOwnListing = async (listingId: string) => {
    if (busyListingId) return;
    setBusyListingId(listingId);
    setActionError(null);
    try {
      const next = await trpc.board.closeListing.mutate({ listingId });
      setState(next);
      showToast('Listing closed');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not close listing.'
      );
    } finally {
      setBusyListingId(null);
    }
  };

  const handleDeleteOwnListing = async (listingId: string) => {
    if (busyListingId) return;
    setBusyListingId(listingId);
    setActionError(null);
    try {
      const next = await trpc.board.deleteOwnListing.mutate({ listingId });
      setState(next);
      showToast('Listing deleted');
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Could not delete listing.'
      );
    } finally {
      setBusyListingId(null);
    }
  };

  const handleModDeleteListing = async (listingId: string) => {
    if (modBusyKey) return;
    setModBusyKey(listingId);
    setActionError(null);
    setModError(null);
    try {
      const result = await trpc.mod.deleteListing.mutate({ listingId });
      setState(result.state);
      setModQueue(result.queue);
      showToast('Listing removed');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Could not remove listing.';
      setActionError(msg);
      setModError(msg);
    } finally {
      setModBusyKey(null);
    }
  };

  const handleApprovePending = async (listingId: string) => {
    if (modBusyKey) return;
    setModBusyKey(listingId);
    setModError(null);
    try {
      const result = await trpc.mod.approveListing.mutate({ listingId });
      setState(result.state);
      setModQueue(result.queue);
      showToast('Listing approved');
    } catch (err) {
      setModError(
        err instanceof Error ? err.message : 'Could not approve listing.'
      );
    } finally {
      setModBusyKey(null);
    }
  };

  const handleRejectPending = async (listingId: string) => {
    if (modBusyKey) return;
    setModBusyKey(listingId);
    setModError(null);
    try {
      const result = await trpc.mod.rejectListing.mutate({ listingId });
      setState(result.state);
      setModQueue(result.queue);
      showToast('Listing rejected');
    } catch (err) {
      setModError(
        err instanceof Error ? err.message : 'Could not reject listing.'
      );
    } finally {
      setModBusyKey(null);
    }
  };

  const handleBanUser = async (username: string, reason: string) => {
    if (modBusyKey) return;
    setModBusyKey(`ban:${username}`);
    setModError(null);
    setActionError(null);
    try {
      const queue = await trpc.mod.banUser.mutate({ username, reason });
      setModQueue(queue);
      setBanUsernameInput('');
      setBanReasonInput('');
      showToast(`Banned u/${username.replace(/^u\//i, '')}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not ban user.';
      setModError(msg);
      setActionError(msg);
    } finally {
      setModBusyKey(null);
    }
  };

  const handleUnbanUser = async (username: string) => {
    if (modBusyKey) return;
    setModBusyKey(`unban:${username}`);
    setModError(null);
    try {
      const queue = await trpc.mod.unbanUser.mutate({ username });
      setModQueue(queue);
      showToast(`Unbanned u/${username}`);
    } catch (err) {
      setModError(
        err instanceof Error ? err.message : 'Could not unban user.'
      );
    } finally {
      setModBusyKey(null);
    }
  };

  const handleToggleStrictMode = async () => {
    if (!state || modBusyKey) return;
    setModBusyKey('strictMode');
    setModError(null);
    try {
      const result = await trpc.mod.setStrictMode.mutate({
        strictMode: !state.strictMode,
      });
      setState(result.state);
      setModQueue(result.queue);
      showToast(
        result.strictMode ? 'Strict mode enabled' : 'Strict mode disabled'
      );
    } catch (err) {
      setModError(
        err instanceof Error ? err.message : 'Could not update strict mode.'
      );
    } finally {
      setModBusyKey(null);
    }
  };

  const tabClass = (active: boolean, isMod = false) =>
    cn(
      'cursor-pointer border-b-2 pb-2 text-xs font-semibold transition-colors',
      active
        ? isMod
          ? 'border-[#D21034] text-[#D21034] dark:border-[#F46B83] dark:text-[#F46B83]'
          : 'border-[#006233] text-[#006233] dark:border-[#3DB877] dark:text-[#3DB877]'
        : 'border-transparent text-neutral-500 hover:text-[#111315] dark:text-neutral-400 dark:hover:text-white'
    );

  return (
    <div className="min-h-screen border-t-2 border-[#006233] bg-white text-[#111315] dark:bg-[#0E1113] dark:text-[#EDEFF1]">
      <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-[#0E1113]">
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlgeriaMark size={24} />
              <div>
                <h1 className="text-sm font-bold tracking-tight">
                  r/Algeria_213 Community Board
                </h1>
                <p className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                  Builders, Freelance, Housing &amp; Local Services ·{' '}
                  {LISTING_TTL_DAYS}-day expiry
                  {state?.strictMode ? ' · Strict review on' : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => navigateTo('https://www.reddit.com/r/Algeria_213')}
              className="cursor-pointer text-xs text-neutral-500 transition-colors hover:text-[#111315] dark:text-neutral-400 dark:hover:text-white"
            >
              r/Algeria_213
            </button>
          </div>

          <nav className="mt-3 flex items-center gap-5" aria-label="Views">
            <button
              type="button"
              className={tabClass(activeTab === 'board')}
              onClick={() => setActiveTab('board')}
            >
              {state ? `Board (${state.totalActiveCount})` : 'Board'}
            </button>
            <button
              type="button"
              className={tabClass(activeTab === 'post')}
              onClick={() => setActiveTab('post')}
            >
              Post Listing
            </button>
            {state?.isModerator ? (
              <button
                type="button"
                className={tabClass(activeTab === 'mod', true)}
                onClick={handleSelectModTab}
              >
                {state.pendingCount > 0 ? `Mod (${state.pendingCount})` : 'Mod'}
              </button>
            ) : null}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-4">
        {loading ? (
          <div className="space-y-3">
            <div className="h-9 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            <div className="h-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
            <div className="h-24 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800" />
          </div>
        ) : loadError || !state ? (
          <div className="rounded border border-neutral-200 p-4 dark:border-neutral-800">
            <p className="text-xs font-semibold">
              {loadError ?? 'Unable to load the community board.'}
            </p>
            <button
              type="button"
              onClick={() => void loadBoardState()}
              className="mt-3 cursor-pointer rounded bg-[#006233] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#004D28]"
            >
              Try Again
            </button>
          </div>
        ) : activeTab === 'mod' && state.isModerator ? (
          <section className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-neutral-200 p-3 dark:border-neutral-800">
              <div>
                <h2 className="text-xs font-bold">
                  Approval Mode:{' '}
                  {state.strictMode ? 'Strict (Review All)' : 'Lenient'}
                </h2>
                <p className="mt-0.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {state.strictMode
                    ? 'Strict Mode is ON: all new posts wait in the mod queue before going live.'
                    : 'Strict Mode is OFF: trusted accounts with clean board history auto-publish.'}
                </p>
              </div>
              <button
                type="button"
                disabled={modBusyKey === 'strictMode'}
                onClick={() => void handleToggleStrictMode()}
                className={cn(
                  'cursor-pointer rounded px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50',
                  state.strictMode
                    ? 'border border-neutral-200 text-[#111315] hover:bg-neutral-50 dark:border-neutral-800 dark:text-[#EDEFF1] dark:hover:bg-neutral-900'
                    : 'bg-[#D21034] text-white hover:bg-[#B00D2B]'
                )}
              >
                {state.strictMode ? 'Disable Strict Mode' : 'Enable Strict Mode'}
              </button>
            </div>

            {modError ? (
              <div className="border-l-2 border-[#D21034] bg-neutral-50 px-3 py-2 text-xs text-[#D21034] dark:bg-neutral-900 dark:text-[#F46B83]">
                {modError}
              </div>
            ) : null}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold">Pending Queue</h2>
                <button
                  type="button"
                  onClick={() => void loadModQueue()}
                  className="cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-600 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-900"
                >
                  Refresh
                </button>
              </div>

              {modLoading && !modQueue ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  Loading review queue...
                </p>
              ) : !modQueue || modQueue.pending.length === 0 ? (
                <div className="rounded border border-neutral-200 p-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                  No listings waiting for review right now.
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {modQueue.pending.map((item) => {
                    const busy = modBusyKey === item.id;
                    return (
                      <div key={item.id} className="space-y-2 p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                          <span>
                            {CATEGORY_LABELS[item.category]} ·{' '}
                            {formatWilayaLabel(item.wilayaCode)}
                          </span>
                          <span>
                            u/{item.authorUsername} ·{' '}
                            {formatShortDate(item.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm font-bold">{item.title}</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {item.summary}
                        </p>
                        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                          Contact: {item.contactHint}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleApprovePending(item.id)}
                            className="cursor-pointer rounded bg-[#006233] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#004D28] disabled:opacity-50"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRejectPending(item.id)}
                            className="cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                          >
                            Reject
                          </button>
                          {state.username?.toLowerCase() !==
                          item.authorUsername.toLowerCase() ? (
                            <button
                              type="button"
                              disabled={modBusyKey === `ban:${item.authorUsername}`}
                              onClick={() =>
                                void handleBanUser(
                                  item.authorUsername,
                                  'Rejected spam or rule violation'
                                )
                              }
                              className="cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                            >
                              Ban User
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-3 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <div>
                <h2 className="text-sm font-bold">Ban Management</h2>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  Banned accounts cannot post on the board. Unbanned users can post again, and their submissions route to the review queue.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  aria-label="Username to ban"
                  value={banUsernameInput}
                  onChange={(e) => setBanUsernameInput(e.target.value)}
                  placeholder="u/username"
                  className="rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-[#111315] focus:border-[#006233] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                />
                <input
                  type="text"
                  aria-label="Ban reason"
                  maxLength={BAN_REASON_MAX_LENGTH}
                  value={banReasonInput}
                  onChange={(e) => setBanReasonInput(e.target.value)}
                  placeholder="Optional reason"
                  className="rounded border border-neutral-200 bg-white px-2.5 py-1.5 text-xs text-[#111315] focus:border-[#006233] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                />
                <button
                  type="button"
                  disabled={!banUsernameInput.trim() || Boolean(modBusyKey)}
                  onClick={() =>
                    void handleBanUser(banUsernameInput, banReasonInput)
                  }
                  className="cursor-pointer rounded bg-[#D21034] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#B00D2B] disabled:opacity-50"
                >
                  Ban User
                </button>
              </div>

              {modQueue && modQueue.bans.length > 0 ? (
                <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {modQueue.bans.map((ban) => (
                    <div
                      key={ban.username}
                      className="flex items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">
                          u/{ban.username}
                        </p>
                        <p className="truncate text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                          {ban.reason} · by u/{ban.bannedBy} on{' '}
                          {formatShortDate(ban.bannedAt)}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={modBusyKey === `unban:${ban.username}`}
                        onClick={() => void handleUnbanUser(ban.username)}
                        className="shrink-0 cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
                      >
                        Unban
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  No users are currently banned on the board.
                </p>
              )}
            </div>
          </section>
        ) : activeTab === 'post' ? (
          <section className="space-y-5">
            {state.isBanned ? (
              <div
                role="alert"
                className="border-l-2 border-[#D21034] bg-neutral-50 px-3 py-2.5 text-xs text-[#D21034] dark:bg-neutral-900 dark:text-[#F46B83]"
              >
                Your account is currently blocked from posting on this board. Contact r/Algeria_213 moderators via Modmail.
              </div>
            ) : null}

            <div className="border-l-2 border-[#006233] bg-neutral-50 px-3 py-2 text-xs text-neutral-700 dark:border-[#3DB877] dark:bg-neutral-900 dark:text-neutral-300">
              Listings stay live for {LISTING_TTL_DAYS} days. Use Reddit DMs to connect. Phone numbers and external links or group invites are blocked.
            </div>

            <div className="space-y-3 rounded border border-neutral-200 p-4 dark:border-neutral-800">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="listing-category"
                    className="block text-xs font-semibold"
                  >
                    Category
                  </label>
                  <select
                    id="listing-category"
                    value={category}
                    disabled={state.isBanned || submitting}
                    onChange={(e) =>
                      setCategory(e.target.value as BoardCategory)
                    }
                    className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                  >
                    {BOARD_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="listing-wilaya"
                    className="block text-xs font-semibold"
                  >
                    Wilaya
                  </label>
                  <select
                    id="listing-wilaya"
                    value={wilayaCode}
                    disabled={state.isBanned || submitting}
                    onChange={(e) => setWilayaCode(e.target.value)}
                    className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                  >
                    {BOARD_WILAYAS.map((w) => (
                      <option key={w.code} value={w.code}>
                        {formatWilayaLabel(w.code)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="listing-title"
                    className="text-xs font-semibold"
                  >
                    Title
                  </label>
                  <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {titleNormalized.length}/{TITLE_MAX_LENGTH}
                  </span>
                </div>
                <input
                  id="listing-title"
                  type="text"
                  maxLength={TITLE_MAX_LENGTH}
                  disabled={state.isBanned || submitting}
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  placeholder="Short, clear title (5 to 80 chars)"
                  className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                />
                {titleHint ? (
                  <p className="text-[11px] text-[#D21034] dark:text-[#F46B83]">
                    {titleHint}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="listing-summary"
                    className="text-xs font-semibold"
                  >
                    Details
                  </label>
                  <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {summaryNormalized.length}/{SUMMARY_MAX_LENGTH}
                  </span>
                </div>
                <textarea
                  id="listing-summary"
                  rows={3}
                  maxLength={SUMMARY_MAX_LENGTH}
                  disabled={state.isBanned || submitting}
                  value={summaryInput}
                  onChange={(e) => setSummaryInput(e.target.value)}
                  placeholder="Describe your project, role, room, or service clearly (15 to 240 chars)"
                  className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                />
                {summaryHint ? (
                  <p className="text-[11px] text-[#D21034] dark:text-[#F46B83]">
                    {summaryHint}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="listing-contact"
                    className="text-xs font-semibold"
                  >
                    How to reply
                  </label>
                  <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                    {contactNormalized.length}/{CONTACT_HINT_MAX_LENGTH}
                  </span>
                </div>
                <input
                  id="listing-contact"
                  type="text"
                  maxLength={CONTACT_HINT_MAX_LENGTH}
                  disabled={state.isBanned || submitting}
                  value={contactInput}
                  onChange={(e) => setContactInput(e.target.value)}
                  placeholder="DM me on Reddit"
                  className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none disabled:opacity-60 dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
                />
                {contactHintWarning ? (
                  <p className="text-[11px] text-[#D21034] dark:text-[#F46B83]">
                    {contactHintWarning}
                  </p>
                ) : null}
              </div>

              {formFeedback ? (
                <p
                  role="status"
                  className={cn(
                    'border-l-2 bg-neutral-50 px-3 py-2 text-xs dark:bg-neutral-900',
                    formFeedback.kind === 'error'
                      ? 'border-[#D21034] text-[#D21034] dark:text-[#F46B83]'
                      : 'border-[#006233] text-[#006233] dark:border-[#3DB877] dark:text-[#3DB877]'
                  )}
                >
                  {formFeedback.message}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {state.username
                    ? `Posting as u/${state.username} (max 3 listings per 24h)`
                    : 'Sign in to Reddit to publish a listing.'}
                </span>
                <button
                  type="button"
                  disabled={state.isBanned || submitting || !state.username}
                  onClick={() => void handleCreateListing()}
                  className="cursor-pointer rounded bg-[#006233] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#004D28] disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Post Listing'}
                </button>
              </div>
            </div>

            <div className="space-y-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
              <h2 className="text-sm font-bold">
                My Listings ({state.myListings.length})
              </h2>

              {actionError ? (
                <div className="border-l-2 border-[#D21034] bg-neutral-50 px-3 py-2 text-xs text-[#D21034] dark:bg-neutral-900 dark:text-[#F46B83]">
                  {actionError}
                </div>
              ) : null}

              {state.myListings.length === 0 ? (
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  You have no active or pending listings right now.
                </p>
              ) : (
                <div className="divide-y divide-neutral-200 rounded border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
                  {state.myListings.map((item) => {
                    const busy = busyListingId === item.id;
                    return (
                      <div key={item.id} className="space-y-1.5 p-3">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                          <span>
                            {CATEGORY_LABELS[item.category]} ·{' '}
                            {formatWilayaLabel(item.wilayaCode)}
                          </span>
                          <span
                            className={cn(
                              'font-semibold',
                              item.status === 'approved'
                                ? 'text-[#006233] dark:text-[#3DB877]'
                                : item.status === 'pending'
                                  ? 'text-neutral-600 dark:text-neutral-300'
                                  : 'text-neutral-500 dark:text-neutral-400'
                            )}
                          >
                            {getListingStatusLabel(item.status)} · Expires in{' '}
                            {getDaysRemaining(item.expiresAt)}d
                          </span>
                        </div>
                        <p className="text-sm font-bold">{item.title}</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-300">
                          {item.summary}
                        </p>
                        <div className="flex items-center gap-2 pt-1">
                          {item.status !== 'closed' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleCloseOwnListing(item.id)}
                              className="cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
                            >
                              Close
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteOwnListing(item.id)}
                            className="cursor-pointer rounded border border-neutral-200 px-2.5 py-1 text-xs font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        ) : (
          <section className="space-y-4">
            <div
              className="flex flex-wrap items-center gap-4 border-b border-neutral-200 pb-0.5 dark:border-neutral-800"
              role="group"
              aria-label="Filter by category"
            >
              {CATEGORY_TABS.map((cat) => {
                const active = categoryFilter === cat;
                const label =
                  cat === 'all' ? 'All' : CATEGORY_SHORT_LABELS[cat];
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCategoryFilter(cat)}
                    className={cn(
                      'cursor-pointer border-b-2 pb-1.5 text-xs font-medium transition-colors',
                      active
                        ? 'border-[#006233] text-[#006233] dark:border-[#3DB877] dark:text-[#3DB877]'
                        : 'border-transparent text-neutral-500 hover:text-[#111315] dark:text-neutral-400 dark:hover:text-white'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <select
                aria-label="Filter by wilaya"
                value={wilayaFilter}
                onChange={(e) => setWilayaFilter(e.target.value)}
                className="w-full rounded border border-neutral-200 bg-white px-2.5 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
              >
                <option value="all">All wilayas</option>
                {BOARD_WILAYAS.map((w) => (
                  <option key={w.code} value={w.code}>
                    {formatWilayaLabel(w.code)}
                  </option>
                ))}
              </select>

              <input
                type="search"
                aria-label="Search listings"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, summary, or user..."
                className="w-full rounded border border-neutral-200 bg-white px-3 py-2 text-xs text-[#111315] focus:border-[#006233] focus:outline-none dark:border-neutral-800 dark:bg-neutral-900 dark:text-[#EDEFF1]"
              />
            </div>

            {actionError ? (
              <div className="border-l-2 border-[#D21034] bg-neutral-50 px-3 py-2 text-xs text-[#D21034] dark:bg-neutral-900 dark:text-[#F46B83]">
                {actionError}
              </div>
            ) : null}

            <div className="flex items-center justify-between text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
              <span>
                Showing {filteredListings.length} of {state.listings.length}{' '}
                active listings
              </span>
              {categoryFilter !== 'all' ||
              wilayaFilter !== 'all' ||
              searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter('all');
                    setWilayaFilter('all');
                    setSearchQuery('');
                  }}
                  className="cursor-pointer text-[#006233] hover:underline dark:text-[#3DB877]"
                >
                  Clear filters
                </button>
              ) : null}
            </div>

            {filteredListings.length === 0 ? (
              <div className="rounded border border-neutral-200 p-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                No listings match these filters yet. Try clearing filters or post the first listing.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredListings.map((item) => {
                  const isOwner =
                    Boolean(state.username) &&
                    state.username!.toLowerCase() ===
                      item.authorUsername.toLowerCase();
                  const busyOwner = busyListingId === item.id;
                  const busyMod = modBusyKey === item.id;

                  return (
                    <article
                      key={item.id}
                      className="space-y-1.5 rounded border border-neutral-200 p-3 dark:border-neutral-800"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        <span className="font-semibold text-[#006233] dark:text-[#3DB877]">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        <span>
                          {formatWilayaLabel(item.wilayaCode)} · Expires in{' '}
                          {getDaysRemaining(item.expiresAt)}d
                        </span>
                      </div>

                      <h2 className="text-sm font-bold text-[#111315] dark:text-[#EDEFF1]">
                        {item.title}
                      </h2>

                      <p className="text-xs text-neutral-600 dark:text-neutral-300">
                        {item.summary}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        <span>
                          Contact: {item.contactHint} · u/{item.authorUsername}{' '}
                          · {formatShortDate(item.createdAt)}
                        </span>

                        {isOwner || state.isModerator ? (
                          <div className="flex flex-wrap items-center gap-2">
                            {isOwner ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyOwner}
                                  onClick={() =>
                                    void handleCloseOwnListing(item.id)
                                  }
                                  className="cursor-pointer rounded border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
                                >
                                  Close
                                </button>
                                <button
                                  type="button"
                                  disabled={busyOwner}
                                  onClick={() =>
                                    void handleDeleteOwnListing(item.id)
                                  }
                                  className="cursor-pointer rounded border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                                >
                                  Delete
                                </button>
                              </>
                            ) : null}

                            {state.isModerator ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyMod}
                                  onClick={() =>
                                    void handleModDeleteListing(item.id)
                                  }
                                  className="cursor-pointer rounded border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                                >
                                  Mod Delete
                                </button>
                                {state.username?.toLowerCase() !==
                                item.authorUsername.toLowerCase() ? (
                                  <button
                                    type="button"
                                    disabled={
                                      modBusyKey ===
                                      `ban:${item.authorUsername}`
                                    }
                                    onClick={() =>
                                      void handleBanUser(
                                        item.authorUsername,
                                        'Removed from community board'
                                      )
                                    }
                                    className="cursor-pointer rounded border border-neutral-200 px-2 py-0.5 text-[11px] font-medium text-[#D21034] hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-800 dark:text-[#F46B83] dark:hover:bg-neutral-900"
                                  >
                                    Ban User
                                  </button>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Game />
    </StrictMode>
  );
}
