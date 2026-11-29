import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';
import {
  BAN_REASON_MAX_LENGTH,
  BOARD_CATEGORIES,
  CONTACT_HINT_MAX_LENGTH,
  CONTACT_HINT_MIN_LENGTH,
  DEFAULT_CONTACT_HINT,
  SUMMARY_MAX_LENGTH,
  SUMMARY_MIN_LENGTH,
  TITLE_MAX_LENGTH,
  TITLE_MIN_LENGTH,
  normalizeSingleLineText,
} from '../shared/board';
import { validateBoardTextField } from '../shared/filters';
import { transformer } from '../shared/transformer';
import { BOARD_WILAYA_BY_CODE, hasForbiddenDash } from '../shared/wilayas';
import type { Context } from './context';
import {
  approveListing,
  banUser,
  checkIsCurrentUserModerator,
  closeListing,
  createListing,
  deleteListing,
  deleteOwnListing,
  getBoardState,
  getModQueue,
  rejectListing,
  setStrictMode,
  unbanUser,
} from './core/boardStore';

const t = initTRPC.context<Context>().create({
  transformer,
});

export const router = t.router;
export const publicProcedure = t.procedure;

const moderatorProcedure = t.procedure.use(async ({ next }) => {
  const auth = await checkIsCurrentUserModerator();
  if (!auth.isModerator || !auth.username) {
    throw new TRPCError({
      code: 'FORBIDDEN',
      message: 'Only subreddit moderators can manage the community board.',
    });
  }
  return next({
    ctx: {
      modUsername: auth.username,
    },
  });
});

const categorySchema = z.enum(BOARD_CATEGORIES);

const wilayaCodeSchema = z
  .string()
  .trim()
  .refine((code) => Boolean(BOARD_WILAYA_BY_CODE[code]), {
    message: 'Select a valid wilaya or Remote / All Algeria.',
  });

const createTextSchema = (options: {
  label: string;
  minLength: number;
  maxLength: number;
}) =>
  z.string().superRefine((val, ctx) => {
    const check = validateBoardTextField(val, options);
    if (check.error) {
      ctx.addIssue({
        code: 'custom',
        message: check.error,
      });
    }
  });

const titleSchema = createTextSchema({
  label: 'Title',
  minLength: TITLE_MIN_LENGTH,
  maxLength: TITLE_MAX_LENGTH,
});

const summarySchema = createTextSchema({
  label: 'Summary',
  minLength: SUMMARY_MIN_LENGTH,
  maxLength: SUMMARY_MAX_LENGTH,
});

const contactHintSchema = createTextSchema({
  label: 'Contact hint',
  minLength: CONTACT_HINT_MIN_LENGTH,
  maxLength: CONTACT_HINT_MAX_LENGTH,
}).default(DEFAULT_CONTACT_HINT);

const listingIdSchema = z.string().trim().min(1, 'Listing id is required.');
const usernameSchema = z
  .string()
  .trim()
  .min(1, 'Username is required.')
  .max(64, 'Username is too long.');

const banReasonSchema = z
  .string()
  .transform((val) => normalizeSingleLineText(val))
  .refine((val) => val.length <= BAN_REASON_MAX_LENGTH, {
    message: `Ban reason cannot exceed ${BAN_REASON_MAX_LENGTH} characters.`,
  })
  .refine((val) => !hasForbiddenDash(val), {
    message: 'Ban reason cannot contain em or en dashes.',
  })
  .default('');

export const appRouter = router({
  board: router({
    getState: publicProcedure.query(async () => await getBoardState()),
    createListing: publicProcedure
      .input(
        z.object({
          category: categorySchema,
          wilayaCode: wilayaCodeSchema,
          title: titleSchema,
          summary: summarySchema,
          contactHint: contactHintSchema,
        })
      )
      .mutation(async ({ input }) => await createListing(input)),
    closeListing: publicProcedure
      .input(z.object({ listingId: listingIdSchema }))
      .mutation(async ({ input }) => await closeListing(input.listingId)),
    deleteOwnListing: publicProcedure
      .input(z.object({ listingId: listingIdSchema }))
      .mutation(async ({ input }) => await deleteOwnListing(input.listingId)),
  }),
  mod: router({
    getQueue: moderatorProcedure.query(async () => await getModQueue()),
    approveListing: moderatorProcedure
      .input(z.object({ listingId: listingIdSchema }))
      .mutation(async ({ input }) => await approveListing(input.listingId)),
    rejectListing: moderatorProcedure
      .input(z.object({ listingId: listingIdSchema }))
      .mutation(async ({ input }) => await rejectListing(input.listingId)),
    deleteListing: moderatorProcedure
      .input(z.object({ listingId: listingIdSchema }))
      .mutation(async ({ input }) => await deleteListing(input.listingId)),
    banUser: moderatorProcedure
      .input(
        z.object({
          username: usernameSchema,
          reason: banReasonSchema,
        })
      )
      .mutation(
        async ({ input, ctx }) =>
          await banUser(input.username, input.reason, ctx.modUsername)
      ),
    unbanUser: moderatorProcedure
      .input(z.object({ username: usernameSchema }))
      .mutation(async ({ input }) => await unbanUser(input.username)),
    setStrictMode: moderatorProcedure
      .input(z.object({ strictMode: z.boolean() }))
      .mutation(async ({ input }) => await setStrictMode(input.strictMode)),
  }),
});

export type AppRouter = typeof appRouter;
