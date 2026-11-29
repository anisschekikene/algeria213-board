import { describe, expect, it } from 'vitest';
import {
  containsAlgerianPhoneNumber,
  containsUrlOrInvite,
  prepareTextForInspection,
  validateBoardTextField,
} from './filters';
import { filterListings, getDaysRemaining, isListingExpired, type BoardListing } from './board';

describe('filters', () => {
  describe('prepareTextForInspection', () => {
    it('strips zero-width characters, combining diacritics, applies NFKC, and converts Arabic-Indic digits', () => {
      expect(prepareTextForInspection('0\u200B5\u200C55')).toBe('0555');
      expect(prepareTextForInspection('0\u0301555123456')).toBe('0555123456');
      expect(prepareTextForInspection('0\u064E555123456')).toBe('0555123456');
      expect(prepareTextForInspection('\u0660\u0665\u0665\u0665\u0661\u0662\u0663\u0664\u0665\u0666')).toBe(
        '0555123456'
      );
      expect(prepareTextForInspection('\uFF10\uFF16\uFF16\uFF11')).toBe('0661');
    });
  });

  describe('containsAlgerianPhoneNumber', () => {
    it.each([
      'Call me at 0555123456',
      '05 55 12 34 56',
      '06-61-22-33-44',
      '07.70.11.22.33',
      '(0555) 12 34 56',
      '05/55/12/34/56',
      '05,55,12,34,56',
      '0555*12*34*56',
      'Call +213,555,12,34,56',
      'Call 0555 . 12 . 34 . 56',
      '0 5 5 5 1 2 3 4 5 6',
      '0\u200B555123456',
      '0\u0301555123456',
      '05\u030855123456',
      '0\u064E555123456',
      '06\u065161223344',
      '0\u200B5,55*12,34*56',
      '\u0660\u0665\u0665\u0665\u0661\u0662\u0663\u0664\u0665\u0666',
      '+213 555 12 34 56',
      '+213 (0) 6 61 22 33 44',
      '00213770112233',
      '00 213 5 55 12 34 56',
      '213555123456',
      '021 63 55 00',
      '031-92-11-00',
      '041.40.12.34',
      '+213 21 63 55 00',
    ])('blocks Algerian phone number variant: %s', (sample) => {
      expect(containsAlgerianPhoneNumber(sample)).toBe(true);
    });

    it.each([
      'Budget 5000 DA per day',
      'Budget 5,000 DA per day',
      'Price is 5,000.50 DA',
      'Salary 25000 DZD negotiable',
      'Salary 25,000 DZD negotiable',
      'Price 50 000 000 centimes',
      'Starting in 2026',
      'Available 05/12/2026 for 2 weeks',
      'Available 05,12,2026 for 2 weeks',
      'Event 02, 12, 2026 5 spots left',
      'Event 05, 12, 2026 15 spots left',
      '05/12/2026 to 20/12/2026 in Algiers',
      'Hours 08:00 - 17:00 daily',
      'CCP RIP 00799999001234567890',
      'F3 85m2 apartment in Algiers',
      'Node.js developer needed in Oran',
    ])('allows benign numbers and dates: %s', (sample) => {
      expect(containsAlgerianPhoneNumber(sample)).toBe(false);
    });
  });

  describe('containsUrlOrInvite', () => {
    it.each([
      'See https://example.com for info',
      'Check http://my-site.dz',
      'Check hxxps://example.com/offer',
      'Check hxxp://example.com',
      'Check https ://example.com',
      'Check http ://example.com',
      'Visit https : //example.com/page',
      'Join https : //t.me/dz',
      'Check hxxps : //example.com',
      'Join discord : //invite/abc',
      'Join discord://invite/abc',
      'Call via viber://chat',
      'Visit www.example.com',
      'Visit www . site . dz',
      'Visit www. site. dz',
      'Email founder@myagency.com',
      'Contact hr@startup.dz',
      'Contact hr@startup . dz',
      'Email hr@startup. dz',
      'Email hr @ site.ai',
      'Email founder[at]site.ai',
      'Join t.me/algeriadevs',
      'Join t . me/dz',
      'Join t. me/dz now',
      'Join t.Me/dz',
      'Join t.me.',
      'Reach me on discord.gg/abc123',
      'Reach me on discord.gg/x',
      'Invite discord.com/invite/xyz',
      'Group chat.whatsapp.com/AbCdEf',
      'Message wa.me/213555123456',
      'Short link bit.ly/3xyz',
      'Link tinyurl.com/demo',
      'Check t.co/abc',
      'Form goo.gl/forms',
      'Short rb.gy/test',
      'Portfolio at example.com',
      'Visit example . com for portfolio',
      'Visit example. com for portfolio',
      'Visit Example.Net today',
      'Visit MyAgency.Fr today',
      'Visit Startup.Ma today',
      'Visit Brand.Tn today',
      'Visit Agency.Co today',
      'Visit MYCHANNEL.TV today',
      'Visit MYSHOP.UK today',
      'Visit MYCOMPANY.EU today',
      'Visit MYBRAND.VIP today',
      'Visit MYCLUB.CC today',
      'Agency site myagency.dz',
      'Check dev.app for demo',
      'Pricing at dev.app/pricing',
      'See https://dev.app now',
      'Visit DEV.COM for specs',
      'Obfuscated example[.]com',
      'Obfuscated example(dot)com',
      'Obfuscated example [dot] com',
      'Obfuscated discord(.)gg/xyz',
      'Obfuscated t dot me/xyz',
      'Chained sub dot example dot com',
      'See notion.so for details',
      'See notion. so for details',
      'See Notion.So for details',
      'Doc at notion.so/my-page',
      'Notes at notion . so',
      'Profile about.me/ali',
      'See https://site.ai',
      'Check www.site.ai',
      'App at site.ai/app',
      'Check site.ai:8080 for demo',
      'Check site.ai?ref=1 for demo',
    ])('blocks URL, email, or invite variant: %s', (sample) => {
      expect(containsUrlOrInvite(sample)).toBe(true);
    });

    it.each([
      'Building with Node.js and PostgreSQL',
      'Frontend role using Next.js/React and Tailwind',
      'Experience with Vue.js and Express.js',
      'Legacy migration from ASP.NET to Go',
      'C# and .NET Core developer',
      'Release v1.0 and v2.4.1 ready',
      'Pi is roughly 3.14',
      'Posted for r/Algeria_213 by u/testuser',
      'Ping @myhandle or u/alice on Reddit',
      'Looking for a dev.In Algiers for 3 months',
      'Need a dev. App must work offline.',
      'Great flat. Info via DM.',
      'Tech club. News shared weekly.',
      'Good dev. In Algiers.',
      'I use Notion. So yeah',
      'Hiring a dev. UI/UX experience needed.',
      'Need a mobile dev.App must work offline in Algiers.',
      'Hiring a dev.Pro skills required',
      'Great flat.Info via DM',
      'Clean studio.Site visit possible',
      'Tech club.News shared weekly',
      'Selling smart tv.TV works great',
      'Need designer who exports logo.ai files',
    ])('allows safe tech terms, prose boundaries, filenames, and Reddit references: %s', (sample) => {
      expect(containsUrlOrInvite(sample)).toBe(false);
    });
  });

  describe('validateBoardTextField', () => {
    it('accepts clean listings and returns normalized text', () => {
      const result = validateBoardTextField(
        '  Next.js/React   builder for   local shop  ',
        { label: 'Title', minLength: 5, maxLength: 80 }
      );
      expect(result.error).toBeNull();
      expect(result.normalized).toBe('Next.js/React builder for local shop');
    });

    it('rejects dashes, phones, and URLs with clear messages', () => {
      expect(
        validateBoardTextField('Hello \u2014 world test', {
          label: 'Title',
          minLength: 5,
          maxLength: 80,
        }).error
      ).toContain('em or en dashes');

      expect(
        validateBoardTextField('Call 0555 12 34 56 now', {
          label: 'Title',
          minLength: 5,
          maxLength: 80,
        }).error
      ).toContain('Phone numbers');

      expect(
        validateBoardTextField('Check my work at sub dot example dot com', {
          label: 'Summary',
          minLength: 15,
          maxLength: 240,
        }).error
      ).toContain('External links');
    });
  });

  describe('board helpers', () => {
    it('computes 14-day expiry and filters listings by category, wilaya, and query', () => {
      const now = Date.parse('2026-12-01T12:00:00Z');
      const listings: BoardListing[] = [
        {
          id: '1',
          title: 'React developer for Algiers startup',
          summary: 'Looking for a front-end partner for a SaaS MVP.',
          category: 'projects',
          wilayaCode: '16',
          contactHint: 'DM me on Reddit',
          authorUsername: 'dev_dz',
          status: 'approved',
          createdAt: '2026-11-28T12:00:00Z',
          expiresAt: '2026-12-12T12:00:00Z',
          closedAt: null,
        },
        {
          id: '2',
          title: 'Roommate wanted near USTO Oran',
          summary: 'Clean 2-bedroom apartment close to tramway.',
          category: 'housing',
          wilayaCode: '31',
          contactHint: 'Send Reddit DM',
          authorUsername: 'oran_user',
          status: 'approved',
          createdAt: '2026-11-20T12:00:00Z',
          expiresAt: '2026-12-04T12:00:00Z',
          closedAt: null,
        },
      ];

      expect(isListingExpired(listings[0]!, now)).toBe(false);
      expect(
        isListingExpired(
          { expiresAt: '2026-12-01T12:00:00Z' },
          now
        )
      ).toBe(true);
      expect(getDaysRemaining(listings[0]!.expiresAt, now)).toBe(11);

      expect(
        filterListings(listings, {
          category: 'housing',
          wilayaCode: '31',
          query: 'tramway',
        })
      ).toHaveLength(1);

      expect(
        filterListings(listings, {
          category: 'all',
          wilayaCode: 'all',
          query: 'Algiers',
        })
      ).toHaveLength(1);
    });
  });
});
