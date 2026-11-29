import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BoardListing, BoardState, ModQueueState } from '../shared/board';

let navigateToMock: ReturnType<typeof vi.fn>;
let showToastMock: ReturnType<typeof vi.fn>;

vi.mock('@devvit/web/client', () => {
  navigateToMock = vi.fn();
  showToastMock = vi.fn();
  return {
    navigateTo: navigateToMock,
    showToast: showToastMock,
    context: { username: 'mod_user' },
  };
});

const getStateMock = vi.fn();
const createListingMock = vi.fn();
const closeListingMock = vi.fn();
const deleteOwnListingMock = vi.fn();
const getQueueMock = vi.fn();
const approveListingMock = vi.fn();
const rejectListingMock = vi.fn();
const deleteListingMock = vi.fn();
const banUserMock = vi.fn();
const unbanUserMock = vi.fn();
const setStrictModeMock = vi.fn();

vi.mock('./trpc', () => ({
  trpc: {
    board: {
      getState: { query: getStateMock },
      createListing: { mutate: createListingMock },
      closeListing: { mutate: closeListingMock },
      deleteOwnListing: { mutate: deleteOwnListingMock },
    },
    mod: {
      getQueue: { query: getQueueMock },
      approveListing: { mutate: approveListingMock },
      rejectListing: { mutate: rejectListingMock },
      deleteListing: { mutate: deleteListingMock },
      banUser: { mutate: banUserMock },
      unbanUser: { mutate: unbanUserMock },
      setStrictMode: { mutate: setStrictModeMock },
    },
  },
}));

const sampleListing = (overrides?: Partial<BoardListing>): BoardListing => ({
  id: 'list-1',
  title: 'Next.js builder needed in Algiers',
  summary: 'Looking for a collaborator for a community portal MVP.',
  category: 'projects',
  wilayaCode: '16',
  contactHint: 'DM me on Reddit',
  authorUsername: 'ali_dz',
  status: 'approved',
  createdAt: '2026-11-28T10:00:00Z',
  expiresAt: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  closedAt: null,
  ...overrides,
});

const baseState = (overrides?: Partial<BoardState>): BoardState => ({
  listings: [
    sampleListing(),
    sampleListing({
      id: 'list-2',
      title: 'Roommate near USTO Oran',
      summary: 'Bright 2-bedroom apartment close to tramway station.',
      category: 'housing',
      wilayaCode: '31',
      authorUsername: 'oran_dev',
    }),
  ],
  myListings: [
    sampleListing({
      id: 'my-1',
      title: 'My freelance offer',
      authorUsername: 'mod_user',
      category: 'freelance',
      wilayaCode: '00',
    }),
  ],
  categoryCounts: {
    projects: 1,
    freelance: 0,
    housing: 1,
    services: 0,
  },
  totalActiveCount: 2,
  pendingCount: 1,
  strictMode: false,
  isModerator: true,
  isBanned: false,
  username: 'mod_user',
  subredditName: 'Algeria_213',
  ...overrides,
});

const baseQueue = (overrides?: Partial<ModQueueState>): ModQueueState => ({
  pending: [
    sampleListing({
      id: 'pend-1',
      title: 'Pending tutoring service',
      summary: 'Math and physics sessions for high school students.',
      category: 'services',
      wilayaCode: '25',
      authorUsername: 'new_account',
      status: 'pending',
    }),
  ],
  bans: [
    {
      username: 'spammer_1',
      reason: 'Posted external links',
      bannedBy: 'mod_user',
      bannedAt: '2026-11-27T09:00:00Z',
    },
  ],
  strictMode: false,
  ...overrides,
});

const setInputValue = (
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
) => {
  const proto = Object.getPrototypeOf(el) as object;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  descriptor?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};

afterEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  document.body.innerHTML = '';
});

describe('Game', () => {
  it('filters board listings by category and wilaya, enforces client preflight, and supports mod controls', async () => {
    const initial = baseState();
    const queue = baseQueue();
    getStateMock.mockResolvedValue(initial);
    getQueueMock.mockResolvedValue(queue);
    setStrictModeMock.mockResolvedValue({
      strictMode: true,
      queue: { ...queue, strictMode: true },
      state: { ...initial, strictMode: true },
    });
    approveListingMock.mockResolvedValue({
      queue: { ...queue, pending: [] },
      state: { ...initial, pendingCount: 0, totalActiveCount: 3 },
    });
    unbanUserMock.mockResolvedValue({ ...queue, bans: [] });
    closeListingMock.mockResolvedValue({
      ...initial,
      myListings: [{ ...initial.myListings[0]!, status: 'closed' }],
    });

    document.body.innerHTML = '<div id="root"></div>';
    await import('./game');

    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'Next.js builder needed in Algiers'
      );
    });
    expect(document.body.textContent).toContain('Roommate near USTO Oran');

    // Filter by Housing category
    const housingBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Housing'
    );
    housingBtn!.click();
    await vi.waitFor(() => {
      expect(document.body.textContent).not.toContain(
        'Next.js builder needed in Algiers'
      );
    });
    expect(document.body.textContent).toContain('Roommate near USTO Oran');

    // Filter by wilaya 16 -> 0 matches while Housing is active
    const wilayaSelect = document.querySelector(
      'select[aria-label="Filter by wilaya"]'
    ) as HTMLSelectElement;
    setInputValue(wilayaSelect, '16');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain(
        'No listings match these filters'
      );
    });

    // Switch to Post Listing tab and verify preflight phone warning + My Listings close
    const postTabBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Post Listing'
    );
    postTabBtn!.click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('My Listings (1)');
    });

    const titleInput = document.querySelector(
      '#listing-title'
    ) as HTMLInputElement;
    setInputValue(titleInput, 'Call 0555 12 34 56 now');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Phone numbers are blocked');
    });

    // Close own listing
    const closeBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Close'
    );
    closeBtn!.click();
    await vi.waitFor(() => {
      expect(closeListingMock).toHaveBeenCalledWith({ listingId: 'my-1' });
    });

    // Switch to Mod tab and test strict-mode toggle, approve, and unban
    const modTabBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').startsWith('Mod')
    );
    modTabBtn!.click();
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Pending tutoring service');
    });

    const strictBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').includes('Enable Strict Mode')
    );
    strictBtn!.click();
    await vi.waitFor(() => {
      expect(setStrictModeMock).toHaveBeenCalledWith({ strictMode: true });
      expect(document.body.textContent).toContain('Disable Strict Mode');
    });

    const approveBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Approve'
    );
    approveBtn!.click();
    await vi.waitFor(() => {
      expect(approveListingMock).toHaveBeenCalledWith({ listingId: 'pend-1' });
      expect(document.body.textContent).toContain(
        'No listings waiting for review right now'
      );
    });

    const unbanBtn = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Unban'
    );
    unbanBtn!.click();
    await vi.waitFor(() => {
      expect(unbanUserMock).toHaveBeenCalledWith({ username: 'spammer_1' });
      expect(document.body.textContent).toContain(
        'No users are currently banned on the board'
      );
    });
  });
});
