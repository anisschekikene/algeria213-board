import './index.css';

import { navigateTo, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BOARD_CATEGORIES,
  CATEGORY_LABELS,
  LISTING_TTL_DAYS,
  type BoardState,
} from '../shared/board';
import { AlgeriaMark } from './components/AlgeriaEmblem';
import { trpc } from './trpc';

export const Splash = () => {
  const [state, setState] = useState<BoardState | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const result = await trpc.board.getState.query();
        if (active) {
          setState(result);
        }
      } catch {
        // Fallback to zero counts in UI
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const totalActive = state?.totalActiveCount ?? 0;

  return (
    <div className="flex min-h-screen flex-col justify-between border-t-2 border-[#006233] bg-white text-[#111315] dark:bg-[#0E1113] dark:text-[#EDEFF1]">
      <div>
        <header className="border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlgeriaMark size={20} />
              <h1 className="text-sm font-bold tracking-tight">
                r/Algeria_213 Community Board
              </h1>
            </div>
            <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
              {state
                ? `${totalActive} active · ${LISTING_TTL_DAYS}d expiry`
                : `${LISTING_TTL_DAYS}-day auto expiry`}
            </span>
          </div>
        </header>

        <main className="mx-auto max-w-2xl px-4 py-2.5">
          {loading ? (
            <div className="space-y-2 py-2">
              {[0, 1, 2, 3].map((row) => (
                <div
                  key={row}
                  className="h-7 animate-pulse rounded bg-neutral-100 dark:bg-neutral-800"
                />
              ))}
            </div>
          ) : (
            <div>
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    <th className="py-1.5 font-medium">Category</th>
                    <th className="py-1.5 text-right font-medium">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 tabular-nums dark:divide-neutral-800">
                  {BOARD_CATEGORIES.map((category) => {
                    const count = state?.categoryCounts[category] ?? 0;
                    return (
                      <tr key={category}>
                        <td className="py-2 font-semibold">
                          {CATEGORY_LABELS[category]}
                        </td>
                        <td className="py-2 text-right font-semibold text-[#006233] dark:text-[#3DB877]">
                          {count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <p className="mt-2.5 border-t border-neutral-200 pt-2 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                {state?.strictMode
                  ? 'Strict review mode is active; new posts wait for mod approval.'
                  : 'Use Reddit DMs to reply. Phone numbers and external links are blocked.'}
              </p>
            </div>
          )}
        </main>
      </div>

      <footer className="border-t border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3">
          <button
            type="button"
            className="cursor-pointer rounded bg-[#006233] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#004D28]"
            onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
          >
            Open Board
          </button>

          <button
            type="button"
            className="cursor-pointer text-xs text-neutral-500 transition-colors hover:text-[#111315] dark:text-neutral-400 dark:hover:text-white"
            onClick={() => navigateTo('https://www.reddit.com/r/Algeria_213')}
          >
            r/Algeria_213
          </button>
        </div>
      </footer>
    </div>
  );
};

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Splash />
    </StrictMode>
  );
}
