import { Hono } from 'hono';
import type { TaskResponse } from '@devvit/web/server';
import { cleanupExpiredListings } from '../core/boardStore';

export const scheduler = new Hono();

scheduler.post('/cleanup-expired', async (c) => {
  try {
    const result = await cleanupExpiredListings();
    console.log(
      `Board cleanup removed ${result.removedActive} active and ${result.removedPending} pending expired listings`
    );
    return c.json<TaskResponse>({}, 200);
  } catch (error) {
    console.error(`Scheduled board cleanup failed: ${String(error)}`);
    return c.json<TaskResponse>({}, 500);
  }
});
