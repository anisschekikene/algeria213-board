# Algeria213 Community Board

A single-post classifieds and collaboration board built on Reddit Devvit Web for **r/Algeria_213** (playtested on **r/Algeria_213_TEST**).

## How It Works

- **Four Focused Categories:** Browse or post across **Builders / Projects**, **Freelance & Jobs**, **Housing / Coloc**, and **Local Services**.
- **All 58 Wilayas + Remote:** Filter listings by any wilaya (`01 Adrar` to `58 El Meniaa`) or `Remote / All Algeria`, plus keyword search.
- **14-Day Automatic Expiry:** Every listing expires automatically after 14 days (enforced both on read and by a daily `03:00 UTC` cleanup scheduler), and authors can close or delete their own listings at any time.
- **Built-In Safety Filters:** Algerian phone numbers (`05/06/07...`, `02/03/04...`, `+213...`, `00213...`) and external URLs or group invite links are blocked automatically so members connect through Reddit DMs.
- **Lenient Moderation + Strict Toggle:** Established Reddit accounts (at least 7 days old, 10 combined karma, and clean board history) publish immediately, while new or flagged accounts queue for moderator review. Moderators can approve, reject, delete, ban or unban users, and toggle Strict Mode anytime.
- **Zero External Domains:** Runs strictly inside Reddit Devvit (`permissions.reddit.enable: true`) with no external HTTP permissions.

## Tech Stack

- **Platform:** `@devvit/web` (`0.15.6`)
- **Frontend:** React 19, Tailwind CSS v4, Vite 8
- **Backend:** Hono, tRPC v11 (`superjson`), Zod v4, Devvit Redis, Devvit Scheduler
- **Testing:** TypeScript 6, ESLint 10, Vitest 5 (`node` + `jsdom`)

## Development

```bash
npm install
npm test
npm run dev
```

Available scripts:

- `npm test`: Runs `tsc --build`, `eslint "src/**/*.{ts,tsx}"`, `vitest run`, and `vite build`.
- `npm run dev`: Starts `devvit playtest` against `Algeria_213_TEST`.
- `npm run deploy`: Runs checks and uploads to Devvit.
- `npm run launch`: Deploys and publishes.

## License

BSD-3-Clause. See [LICENSE](./LICENSE).
