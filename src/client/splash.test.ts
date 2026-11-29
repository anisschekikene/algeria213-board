import { afterEach, describe, expect, it, vi } from 'vitest';

let requestExpandedModeMock: ReturnType<typeof vi.fn>;
let navigateToMock: ReturnType<typeof vi.fn>;

vi.mock('@devvit/web/client', () => {
  requestExpandedModeMock = vi.fn();
  navigateToMock = vi.fn();

  return {
    navigateTo: navigateToMock,
    context: {
      username: 'test-user',
    },
    requestExpandedMode: requestExpandedModeMock,
  };
});

const getStateMock = vi.fn();

vi.mock('./trpc', () => ({
  trpc: {
    board: {
      getState: {
        query: getStateMock,
      },
    },
  },
}));

afterEach(() => {
  requestExpandedModeMock?.mockReset();
  navigateToMock?.mockReset();
  getStateMock.mockReset();
  vi.resetModules();
  document.body.innerHTML = '';
});

describe('Splash', () => {
  it('renders category counts, strict-mode hint, and opens expanded board', async () => {
    getStateMock.mockResolvedValue({
      listings: [],
      myListings: [],
      categoryCounts: {
        projects: 3,
        freelance: 2,
        housing: 1,
        services: 4,
      },
      totalActiveCount: 10,
      pendingCount: 0,
      strictMode: true,
      isModerator: false,
      isBanned: false,
      username: 'test-user',
      subredditName: 'Algeria_213',
    });

    document.body.innerHTML = '<div id="root"></div>';

    await import('./splash');
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('Builders / Projects');
    });

    expect(document.body.textContent).toContain('10 active');
    expect(document.body.textContent).toContain('Freelance & Jobs');
    expect(document.body.textContent).toContain('Housing / Coloc');
    expect(document.body.textContent).toContain('Local Services');
    expect(document.body.textContent).toContain('Strict review mode is active');

    const openButton = Array.from(document.querySelectorAll('button')).find(
      (b) => /Open Board/i.test(b.textContent ?? '')
    );
    expect(openButton).toBeTruthy();
    openButton!.click();
    expect(requestExpandedModeMock).toHaveBeenCalledTimes(1);
    expect(requestExpandedModeMock).toHaveBeenCalledWith(
      expect.anything(),
      'game'
    );

    const subButton = Array.from(document.querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'r/Algeria_213'
    );
    subButton!.click();
    expect(navigateToMock).toHaveBeenCalledWith(
      'https://www.reddit.com/r/Algeria_213'
    );
  });
});
