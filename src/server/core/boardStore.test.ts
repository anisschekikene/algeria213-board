import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { reddit, redis } from '@devvit/web/server';
import { describe, expect, vi } from 'vitest';
import { LISTING_TTL_MS } from '../../shared/board';
import { FORBIDDEN_DASH_REGEX } from '../../shared/wilayas';
import { menu } from '../routes/menu';
import { scheduler } from '../routes/scheduler';
import { triggers } from '../routes/triggers';
import { test } from '../test';
import { appRouter } from '../trpc';
import { KEYS, createListing } from './boardStore';

const mockAsNonMod = () => {
  vi.spyOn(reddit, 'getModerators').mockReturnValue({
    all: async () => [],
  } as never);
};

const mockAsMod = (username = 'testuser') => {
  vi.spyOn(reddit, 'getModerators').mockReturnValue({
    all: async () => [{ username }],
  } as never);
};

const addTrustedUser = (
  mocks: {
    reddit: {
      users: {
        addUser: (user: {
          id: `t2_${string}`;
          name: string;
          createdUtc?: number;
          linkKarma?: number;
          commentKarma?: number;
        }) => unknown;
      };
    };
  },
  name: string,
  daysOld = 30,
  linkKarma = 20,
  commentKarma = 30
) => {
  mocks.reddit.users.addUser({
    id: `t2_${name}`,
    name,
    createdUtc: Math.floor(Date.now() / 1000) - daysOld * 86_400,
    linkKarma,
    commentKarma,
  });
};

const collectFilesRecursive = (dir: string): string[] => {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
};

describe('board server router, filters, moderation, and expiry', () => {
  test('board.getState returns clean initial state', async () => {
    mockAsNonMod();
    const caller = appRouter.createCaller({});

    const state = await caller.board.getState();
    expect(state.listings).toEqual([]);
    expect(state.myListings).toEqual([]);
    expect(state.totalActiveCount).toBe(0);
    expect(state.categoryCounts).toEqual({
      projects: 0,
      freelance: 0,
      housing: 0,
      services: 0,
    });
    expect(state.pendingCount).toBe(0);
    expect(state.strictMode).toBe(false);
    expect(state.isModerator).toBe(false);
    expect(state.isBanned).toBe(false);
    expect(state.username).toBe('testuser');
  });

  test('validates auth, dashes, phone numbers, and URLs/invites before consuming rate-limit quota', async () => {
    mockAsNonMod();
    const caller = appRouter.createCaller({});

    const usernameSpy = vi
      .spyOn(reddit, 'getCurrentUsername')
      .mockResolvedValue(undefined);
    await expect(
      caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: 'Looking for React partner',
        summary: 'Building a neighborhood tool for Algiers commuters.',
        contactHint: 'DM me on Reddit',
      })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    usernameSpy.mockRestore();

    const invalidInputs = [
      {
        category: 'projects' as const,
        wilayaCode: '99',
        title: 'Valid title here',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Bad',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Title with \u2014 em dash',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '31',
        title: 'Call 0555 12 34 56 for gig',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'housing' as const,
        wilayaCode: '16',
        title: 'Room available in Hydra',
        summary: 'Reach me at +213 (0) 6 61 22 33 44 anytime.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'services' as const,
        wilayaCode: '25',
        title: 'PC repair in Constantine',
        summary: 'Experienced technician for laptops and desktops.',
        contactHint: 'WhatsApp 0770112233',
      },
      {
        category: 'projects' as const,
        wilayaCode: '00',
        title: 'Check example[.]com for specs',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '00',
        title: 'Looking for designer',
        summary: 'Join our team group at t.me/algeriagig today.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'services' as const,
        wilayaCode: '16',
        title: 'English tutoring online',
        summary: 'Evening lessons for university students in Algiers.',
        contactHint: 'discord.gg/abc123',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '16',
        title: 'Email founder@myagency.com for details',
        summary: 'Looking for a web developer for a local retail project.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '31',
        title: 'Join our chat today',
        summary: 'Join our group at t . me/algeriadev for more jobs.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'services' as const,
        wilayaCode: '16',
        title: 'Design studio offer',
        summary: 'See our portfolio at hr@startup . dz anytime.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Visit https : //example.com/page for portfolio',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '16',
        title: 'Visit Example.Net for full portfolio',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '16',
        title: 'Visit MyAgency.Fr for full portfolio',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Visit MYCHANNEL.TV for live stream',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'services' as const,
        wilayaCode: '16',
        title: 'Visit example. com for full portfolio',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Join t. me/dz for community',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'freelance' as const,
        wilayaCode: '16',
        title: 'Email hr @ site.ai for details',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
      {
        category: 'projects' as const,
        wilayaCode: '16',
        title: 'Check site.ai:8080 for demo',
        summary: 'Valid summary description for testing.',
        contactHint: 'DM me on Reddit',
      },
    ];

    for (const badInput of invalidInputs) {
      await expect(caller.board.createListing(badInput)).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });
    }

    // No cooldown or daily quota was consumed by rejected inputs
    expect(await redis.get(KEYS.rateCooldown('testuser'))).toBeUndefined();
    expect(await redis.get(KEYS.rateDaily('testuser'))).toBeUndefined();

    // All 3 daily posts still succeed when cooldown is cleared between submissions
    for (let i = 1; i <= 3; i += 1) {
      const res = await caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: `Valid project listing ${i}`,
        summary: `Building Next.js/React civic project number ${i} in Algiers.`,
        contactHint: 'DM me on Reddit',
      });
      expect(res.status).toBe('pending');
      if (i < 3) {
        await redis.del(KEYS.rateCooldown('testuser'));
      }
    }

    // Immediate post hits cooldown
    await expect(
      caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: 'Cooldown blocked listing',
        summary: 'Should trigger 5-minute cooldown before daily check.',
        contactHint: 'DM me on Reddit',
      })
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });

    // Even after clearing cooldown, 4th listing in 24h hits daily limit
    await redis.del(KEYS.rateCooldown('testuser'));
    await expect(
      caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: 'Fourth listing today',
        summary: 'Should trigger daily 3-listing limit per 24 hours.',
        contactHint: 'DM me on Reddit',
      })
    ).rejects.toMatchObject({ code: 'TOO_MANY_REQUESTS' });
  });

  test('lenient moderation auto-approves trusted clean accounts and queues new, low-karma, or fallback lookups', async ({
    mocks,
  }) => {
    mockAsNonMod();
    const caller = appRouter.createCaller({});

    // Default testuser is 0d old, 0 karma -> pending
    const brandNewRes = await caller.board.createListing({
      category: 'services',
      wilayaCode: '06',
      title: 'Olive harvest transport help',
      summary: 'Available with a van around Bejaia valley this week.',
      contactHint: 'DM me on Reddit',
    });
    expect(brandNewRes.status).toBe('pending');
    expect(brandNewRes.state.listings).toEqual([]);
    expect(brandNewRes.state.myListings).toHaveLength(1);

    // 60 days old, only 5 karma -> pending
    addTrustedUser(mocks, 'lowkarma', 60, 2, 3);
    const userSpy = vi
      .spyOn(reddit, 'getCurrentUsername')
      .mockResolvedValue('lowkarma');

    const lowKarmaRes = await caller.board.createListing({
      category: 'housing',
      wilayaCode: '31',
      title: 'Quiet room near USTO Oran',
      summary: 'Shared flat with two engineering students, 5000 DA bills.',
      contactHint: 'Send Reddit DM',
    });
    expect(lowKarmaRes.status).toBe('pending');

    // Trusted user (30 days old, 50 karma) -> auto-approved
    addTrustedUser(mocks, 'trusted_dz', 30, 20, 30);
    userSpy.mockResolvedValue('trusted_dz');

    const trustedRes = await caller.board.createListing({
      category: 'freelance',
      wilayaCode: '00',
      title: 'Need React and Node.js freelance help',
      summary: 'Two-week sprint for an invoicing tool, Node.js/TypeScript.',
      contactHint: 'DM u/trusted_dz on Reddit',
    });
    expect(trustedRes.status).toBe('approved');
    expect(trustedRes.state.totalActiveCount).toBe(1);
    expect(trustedRes.state.categoryCounts.freelance).toBe(1);
    expect(trustedRes.listing.expiresAt).toBe(
      new Date(
        Date.parse(trustedRes.listing.createdAt) + LISTING_TTL_MS
      ).toISOString()
    );

    // Sentence-boundary typo (dev.App), .ai filename, spaced comma date, and safe prose are not rejected
    await redis.del(KEYS.rateCooldown('trusted_dz'));
    const proseBoundaryRes = await caller.board.createListing({
      category: 'projects',
      wilayaCode: '16',
      title: 'Need a mobile dev.App must work offline',
      summary: 'Looking for a designer who exports logo.ai files too.',
      contactHint: 'DM u/trusted_dz on Reddit',
    });
    expect(proseBoundaryRes.status).toBe('approved');
    expect(proseBoundaryRes.state.totalActiveCount).toBe(2);

    await redis.del(KEYS.rateCooldown('trusted_dz'));
    const spacedDateProseRes = await caller.board.createListing({
      category: 'projects',
      wilayaCode: '31',
      title: 'Event 02, 12, 2026 5 spots left in Oran',
      summary: 'I use Notion. So yeah, C# and .NET Core plus UI/UX skills welcome.',
      contactHint: 'DM u/trusted_dz on Reddit',
    });
    expect(spacedDateProseRes.status).toBe('approved');
    expect(spacedDateProseRes.state.totalActiveCount).toBe(3);

    // Lookup failures / undefined / invalid date fall back safely to pending
    addTrustedUser(mocks, 'fallback_user', 30, 50, 50);
    userSpy.mockResolvedValue('fallback_user');
    vi.spyOn(reddit, 'getUserByUsername')
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Reddit upstream timeout'))
      .mockResolvedValueOnce({
        id: 't2_bad',
        username: 'fallback_user',
        createdAt: new Date('invalid'),
        linkKarma: 200,
        commentKarma: 200,
      } as never);

    for (let i = 1; i <= 3; i += 1) {
      const fallbackRes = await caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: `Fallback safe listing ${i}`,
        summary: 'Testing safe fallback to pending without leaking errors.',
        contactHint: 'DM me on Reddit',
      });
      expect(fallbackRes.status).toBe('pending');
      expect(fallbackRes.message).not.toContain('timeout');
      await redis.del(KEYS.rateCooldown('fallback_user'));
    }
  });

  test('mod strictMode, queue approve/reject, mod delete strikes, and ban/unban lifecycle', async ({
    mocks,
  }) => {
    mockAsNonMod();
    addTrustedUser(mocks, 'trusted_a', 60, 50, 50);
    addTrustedUser(mocks, 'trusted_b', 60, 50, 50);
    addTrustedUser(mocks, 'mod_user', 180, 300, 500);

    const caller = appRouter.createCaller({});

    // Non-mod is blocked from mod endpoints
    await expect(caller.mod.getQueue()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(
      caller.mod.setStrictMode({ strictMode: true })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const userSpy = vi
      .spyOn(reddit, 'getCurrentUsername')
      .mockResolvedValue('mod_user');
    mockAsMod('mod_user');

    // Mod enables strictMode
    const strictOn = await caller.mod.setStrictMode({ strictMode: true });
    expect(strictOn.strictMode).toBe(true);
    expect(strictOn.state.strictMode).toBe(true);

    // Trusted user queues as pending under strictMode
    userSpy.mockResolvedValue('trusted_a');
    mockAsNonMod();
    const underStrict = await caller.board.createListing({
      category: 'projects',
      wilayaCode: '16',
      title: 'Civic transit map for Algiers',
      summary: 'Looking for volunteers familiar with bus routes and data.',
      contactHint: 'DM me on Reddit',
    });
    expect(underStrict.status).toBe('pending');

    // Switch back to mod: approve listing, then turn off strictMode
    userSpy.mockResolvedValue('mod_user');
    mockAsMod('mod_user');
    const approved = await caller.mod.approveListing({
      listingId: underStrict.listing.id,
    });
    expect(approved.state.totalActiveCount).toBe(1);
    expect(approved.queue.pending).toHaveLength(0);

    await caller.mod.setStrictMode({ strictMode: false });

    // Mod deletes approved listing -> records strike so trusted_a now queues even with strictMode off
    const deleted = await caller.mod.deleteListing({
      listingId: underStrict.listing.id,
    });
    expect(deleted.state.totalActiveCount).toBe(0);

    userSpy.mockResolvedValue('trusted_a');
    mockAsNonMod();
    await redis.del(KEYS.rateCooldown('trusted_a'));
    const afterStrike = await caller.board.createListing({
      category: 'projects',
      wilayaCode: '16',
      title: 'Followup after mod delete',
      summary: 'Should enter mod queue because history has a mod deletion.',
      contactHint: 'DM me on Reddit',
    });
    expect(afterStrike.status).toBe('pending');

    // Mod rejects queued listing and bans trusted_a
    userSpy.mockResolvedValue('mod_user');
    mockAsMod('mod_user');
    await caller.mod.rejectListing({ listingId: afterStrike.listing.id });

    // Mod cannot ban themselves
    await expect(
      caller.mod.banUser({ username: 'mod_user', reason: 'test' })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    const afterBan = await caller.mod.banUser({
      username: 'u/trusted_a',
      reason: 'Repeated off-topic spam',
    });
    expect(afterBan.bans).toHaveLength(1);
    expect(afterBan.bans[0]?.username).toBe('trusted_a');

    // Banned user is blocked with FORBIDDEN before consuming quota
    userSpy.mockResolvedValue('trusted_a');
    mockAsNonMod();
    const stateBanned = await caller.board.getState();
    expect(stateBanned.isBanned).toBe(true);
    await expect(
      caller.board.createListing({
        category: 'projects',
        wilayaCode: '16',
        title: 'Blocked while banned',
        summary: 'Banned account cannot submit any new board listings.',
        contactHint: 'DM me on Reddit',
      })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Mod unbans trusted_a -> posting restored, but everBanned keeps submissions in pending queue
    userSpy.mockResolvedValue('mod_user');
    mockAsMod('mod_user');
    const afterUnban = await caller.mod.unbanUser({ username: 'trusted_a' });
    expect(afterUnban.bans).toHaveLength(0);

    userSpy.mockResolvedValue('trusted_a');
    mockAsNonMod();
    await redis.del(KEYS.rateCooldown('trusted_a'));
    const postUnban = await caller.board.createListing({
      category: 'projects',
      wilayaCode: '16',
      title: 'Clean listing after unban',
      summary: 'Allowed to submit again, queued for mod review due to history.',
      contactHint: 'DM me on Reddit',
    });
    expect(postUnban.status).toBe('pending');

    // Clean trusted_b still auto-approves
    userSpy.mockResolvedValue('trusted_b');
    const cleanB = await caller.board.createListing({
      category: 'housing',
      wilayaCode: '25',
      title: 'Apartment share in Constantine',
      summary: 'Looking for a roommate near Zouaghi, quiet building.',
      contactHint: 'DM me on Reddit',
    });
    expect(cleanB.status).toBe('approved');
  });

  test('author close and delete enforce ownership and leave history clean', async ({
    mocks,
  }) => {
    mockAsNonMod();
    addTrustedUser(mocks, 'author_one', 30, 50, 50);
    addTrustedUser(mocks, 'other_user', 30, 50, 50);

    const caller = appRouter.createCaller({});
    const userSpy = vi
      .spyOn(reddit, 'getCurrentUsername')
      .mockResolvedValue('author_one');

    const first = await caller.board.createListing({
      category: 'freelance',
      wilayaCode: '16',
      title: 'UI designer for mobile app',
      summary: 'Need a clean Figma prototype for an Algerian delivery app.',
      contactHint: 'DM me on Reddit',
    });
    expect(first.status).toBe('approved');

    // Non-author gets FORBIDDEN on close and deleteOwn
    userSpy.mockResolvedValue('other_user');
    await expect(
      caller.board.closeListing({ listingId: first.listing.id })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      caller.board.deleteOwnListing({ listingId: first.listing.id })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Author closes listing -> excluded from public listings, kept in myListings as closed
    userSpy.mockResolvedValue('author_one');
    const afterClose = await caller.board.closeListing({
      listingId: first.listing.id,
    });
    expect(afterClose.listings).toHaveLength(0);
    expect(afterClose.totalActiveCount).toBe(0);
    expect(afterClose.myListings).toHaveLength(1);
    expect(afterClose.myListings[0]?.status).toBe('closed');
    expect(afterClose.myListings[0]?.closedAt).not.toBeNull();

    // Author deletes own listing -> removed completely with zero strike
    const afterDelete = await caller.board.deleteOwnListing({
      listingId: first.listing.id,
    });
    expect(afterDelete.myListings).toHaveLength(0);

    await redis.del(KEYS.rateCooldown('author_one'));
    const second = await caller.board.createListing({
      category: 'freelance',
      wilayaCode: '16',
      title: 'Backend developer for logistics API',
      summary: 'Self-deletion should leave history clean and auto-approve.',
      contactHint: 'DM me on Reddit',
    });
    expect(second.status).toBe('approved');
  });

  test('14-day expiry is enforced on read and via /cleanup-expired scheduler', async ({
    mocks,
  }) => {
    mockAsNonMod();
    addTrustedUser(mocks, 'trusted_exp', 60, 50, 50);

    const oldDate = new Date('2026-11-01T10:00:00Z');
    const userSpy = vi
      .spyOn(reddit, 'getCurrentUsername')
      .mockResolvedValue('trusted_exp');

    // Fresh active listing should remain
    const freshApproved = await createListing(
      {
        category: 'projects',
        wilayaCode: '16',
        title: 'Fresh active listing',
        summary: 'Created right now and valid for 14 days.',
        contactHint: 'DM me on Reddit',
      },
      new Date()
    );
    expect(freshApproved.status).toBe('approved');

    await redis.del(KEYS.rateCooldown('trusted_exp'));
    const oldApproved = await createListing(
      {
        category: 'services',
        wilayaCode: '31',
        title: 'Old approved listing',
        summary: 'Created 20 days ago and should be expired now.',
        contactHint: 'DM me on Reddit',
      },
      oldDate
    );
    expect(oldApproved.status).toBe('approved');

    userSpy.mockResolvedValue('testuser');
    const oldPending = await createListing(
      {
        category: 'services',
        wilayaCode: '31',
        title: 'Old pending listing',
        summary: 'Created 20 days ago and should also expire.',
        contactHint: 'DM me on Reddit',
      },
      oldDate
    );
    expect(oldPending.status).toBe('pending');

    // Lazy expiry on read hides expired active & pending listings
    mockAsMod('testuser');
    userSpy.mockResolvedValue('testuser');
    const caller = appRouter.createCaller({});
    const readState = await caller.board.getState();
    expect(readState.totalActiveCount).toBe(1);
    expect(readState.listings[0]?.id).toBe(freshApproved.listing.id);
    expect(readState.pendingCount).toBe(0);

    const modQueueBefore = await caller.mod.getQueue();
    expect(modQueueBefore.pending).toHaveLength(0);

    // Raw Redis still holds the 2 expired entries until scheduler runs
    const rawListingsBefore = JSON.parse(
      (await redis.get(KEYS.listings)) ?? '[]'
    ) as unknown[];
    const rawPendingBefore = JSON.parse(
      (await redis.get(KEYS.pending)) ?? '[]'
    ) as unknown[];
    expect(rawListingsBefore).toHaveLength(2);
    expect(rawPendingBefore).toHaveLength(1);

    const schedRes = await scheduler.request('/cleanup-expired', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'cleanup-expired-listings',
        data: undefined,
      }),
    });
    expect(schedRes.status).toBe(200);
    expect(await schedRes.json()).toEqual({});

    const rawListingsAfter = JSON.parse(
      (await redis.get(KEYS.listings)) ?? '[]'
    ) as Array<{ id: string }>;
    const rawPendingAfter = JSON.parse(
      (await redis.get(KEYS.pending)) ?? '[]'
    ) as unknown[];
    expect(rawListingsAfter).toHaveLength(1);
    expect(rawListingsAfter[0]?.id).toBe(freshApproved.listing.id);
    expect(rawPendingAfter).toHaveLength(0);
  });

  test('menu and trigger routes create a Reddit post cleanly', async () => {
    const menuRes = await menu.request('/post-create', { method: 'POST' });
    expect(menuRes.status).toBe(200);
    const menuBody = (await menuRes.json()) as { navigateTo?: string };
    expect(menuBody.navigateTo).toMatch(/^https:\/\/reddit\.com\/comments\//);

    const trigRes = await triggers.request('/on-app-install', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'AppInstall' }),
    });
    expect(trigRes.status).toBe(200);
    const trigBody = (await trigRes.json()) as { status?: string };
    expect(trigBody.status).toBe('success');
  });

  test('all authored files contain zero em/en dashes and devvit.json has zero http permissions', () => {
    const rootDir = resolve(import.meta.dirname, '../../..');
    const devvitJsonPath = join(rootDir, 'devvit.json');
    const devvitRaw = readFileSync(devvitJsonPath, 'utf8');
    const devvitParsed = JSON.parse(devvitRaw) as {
      permissions?: Record<string, unknown>;
      dev?: { subreddit?: string };
      scheduler?: {
        tasks?: Record<string, { endpoint?: string; cron?: string }>;
      };
    };

    expect(devvitParsed.permissions).toEqual({ reddit: { enable: true } });
    expect(devvitParsed.permissions).not.toHaveProperty('http');
    expect(devvitParsed.dev?.subreddit).toBe('Algeria_213_TEST');
    expect(
      devvitParsed.scheduler?.tasks?.['cleanup-expired-listings']
    ).toEqual({
      endpoint: '/internal/scheduler/cleanup-expired',
      cron: '0 3 * * *',
    });

    const filesToScan = [
      ...collectFilesRecursive(join(rootDir, 'src')),
      join(rootDir, 'README.md'),
      join(rootDir, 'TERMS.md'),
      join(rootDir, 'PRIVACY.md'),
      devvitJsonPath,
    ];

    expect(filesToScan.length).toBeGreaterThan(10);

    for (const filePath of filesToScan) {
      const content = readFileSync(filePath, 'utf8');
      expect(
        FORBIDDEN_DASH_REGEX.test(content),
        `Forbidden em/en dash found in ${filePath}`
      ).toBe(false);
    }
  });
});
