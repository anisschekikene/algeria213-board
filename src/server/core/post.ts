import { context, reddit } from '@devvit/web/server';

export const createPost = async () => {
  const subredditName = context.subredditName || 'Algeria_213';
  return await reddit.submitCustomPost({
    subredditName,
    title: `r/${subredditName} Community Board - Projects, Freelance, Housing & Services`,
    textFallback: {
      text: `Browse 14-day community listings for Builders/Projects, Freelance & Jobs, Housing/Coloc, and Local Services in r/${subredditName}. Open this post on Reddit or the mobile app to browse or post.`,
    },
  });
};
