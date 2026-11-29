# Privacy Policy

**Effective Date:** November 29, 2026

**Algeria213 Community Board** (`algeria213-board`) respects your privacy and keeps data handling minimal inside Reddit Devvit:

1. **Data Read From Reddit:**
   - `reddit.getCurrentUsername()` is used to identify listing authors, enforce cooldown and daily posting limits, verify listing ownership on close/delete, and check board ban status.
   - `reddit.getUserByUsername()` checks account creation date and combined karma to decide whether a new listing publishes immediately or enters the moderator review queue.
   - `reddit.getModerators()` is checked to determine whether to display the **Mod** tab and enable moderator actions.
2. **Data Stored in Devvit Redis:**
   - Approved and closed listings are stored under `board:listings` and automatically expire after 14 days.
   - Pending listings awaiting moderator review are stored under `board:pending` and also expire after 14 days.
   - Moderator settings (`strictMode`), board bans (`board:bans`), and moderation strike history (`board:history`) are stored in Devvit Redis for **r/Algeria_213** board governance.
   - Temporary per-user rate-limit counters (`board:rate:cool:<username>` and `board:rate:daily:<username>`) expire automatically after 5 minutes and 24 hours.
3. **Zero External Sharing:** This app has no external HTTP permissions. No personal data leaves Reddit or is shared with third parties.
4. **Deletion Requests:** You can delete your own active, pending, or closed listings directly inside the app at any time. For other questions or data requests, contact the moderators of **r/Algeria_213** via Reddit Modmail.
