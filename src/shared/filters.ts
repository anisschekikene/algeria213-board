import { normalizeSingleLineText } from './board';
import { hasForbiddenDash } from './wilayas';

const ZERO_WIDTH_REGEX =
  /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD\u180E]/g;

const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036f\u064B-\u065F\u0670]/g;

const ARABIC_INDIC_DIGIT_REGEX = /[\u0660-\u0669\u06F0-\u06F9]/g;

export const prepareTextForInspection = (raw: string): string =>
  raw
    .replace(ZERO_WIDTH_REGEX, '')
    .normalize('NFKC')
    .replace(COMBINING_DIACRITICS_REGEX, '')
    .replace(ARABIC_INDIC_DIGIT_REGEX, (ch) => {
      const code = ch.charCodeAt(0);
      const digit = code >= 0x06f0 ? code - 0x06f0 : code - 0x0660;
      return String(digit);
    });

const SEP = '[\\s.\\-_()/,*]{0,3}';

const INTL_DZ_PHONE_REGEX = new RegExp(
  `(?<!\\d)(?:\\+|00)?${SEP}2${SEP}1${SEP}3${SEP}(?:0${SEP})?(?:[567](?:${SEP}\\d){8}|[234](?:${SEP}\\d){7})(?!\\d)`
);

const LOCAL_DZ_PHONE_REGEX = new RegExp(
  `(?<!\\d)0${SEP}(?:[567](?:${SEP}\\d){8}|[234](?:${SEP}\\d){7})(?!\\d)`
);

export const containsAlgerianPhoneNumber = (raw: string): boolean => {
  const pre = prepareTextForInspection(raw);
  const withoutDates = pre
    .replace(
      /\b(0?[1-9]|[12]\d|3[01])\s*[/.,-]\s*(0?[1-9]|1[0-2])\s*[/.,-]\s*(19|20)\d{2}\b/g,
      ' '
    )
    .replace(
      /\b(19|20)\d{2}\s*[/.,-]\s*(0?[1-9]|1[0-2])\s*[/.,-]\s*(0?[1-9]|[12]\d|3[01])\b/g,
      ' '
    );

  return (
    INTL_DZ_PHONE_REGEX.test(withoutDates) ||
    LOCAL_DZ_PHONE_REGEX.test(withoutDates)
  );
};

const PROTOCOL_REGEX =
  /\b(?:h(?:tt|xx)ps?|ftp|tg|whatsapp|discord|viber)\s*:\s*\/\/|\b(?:tg|whatsapp|mailto)\s*:/i;
const WWW_REGEX = /\bwww\.[a-z0-9-]/i;

const EMAIL_REGEX =
  /(?:^|[\s(["',:;])([a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?=$|[\s)\]"',:;!?./])/i;

const INVITE_OR_SHORTENER_REGEX =
  /(?:^|[\s(["',:;])(?:t\.me|telegram\.me|telegram\.dog|discord\.gg|discord\.com\/invite|discordapp\.com\/invite|chat\.whatsapp\.com|wa\.me|signal\.group|bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|ow\.ly|tiny\.cc|rebrand\.ly|lnkd\.in|fb\.me|youtu\.be|forms\.gle|linktr\.ee|dub\.sh)(?=$|[\s)\]"',:;!?./])/i;

const NOTION_REGEX =
  /(?:^|[\s(["',:;])(?:notion|Notion|NOTION)\.(?:so|So|SO)(?=$|[\s)\]"',:;!?./])/;

const BENIGN_TECH_TOKENS_REGEX = /\b(?:asp\.net|vb\.net)\b/gi;
const STANDALONE_DOTNET_REGEX = /(^|\s)\.NET(?=$|[\s),:;!?])/g;

const STRICT_TLDS = new Set([
  'com',
  'net',
  'org',
  'dz',
  'fr',
  'ma',
  'tn',
  'eg',
  'uk',
  'de',
  'ca',
  'eu',
  'nl',
  'be',
  'ch',
  'es',
  'biz',
  'xyz',
  'io',
  'co',
  'gg',
  'ly',
  'gl',
  'gy',
  'gd',
  'vercel',
  'netlify',
  'github',
]);

const UPPERCASE_PROSE_TLDS = new Set(['tv', 'uk', 'eu', 'vip', 'cc']);

const POST_DOT_LOWERCASE_TLDS =
  'com|net|org|dz|fr|ma|tn|eg|uk|de|ca|eu|nl|be|ch|es|biz|xyz|io|co|gg|ly|gl|gy|gd|me|so|tv|app|dev|vercel|netlify|github';

const UNAMBIGUOUS_TLDS =
  'com|net|org|dz|fr|ma|tn|eg|uk|de|ca|eu|nl|be|ch|es|info|biz|xyz|io|co|dev|app|site|online|store|shop|tech|cloud|agency|studio|pro|gg|ly|gl|gy|gd|cc|tv|page|link|click|club|vip|wiki|live|news|blog|media|email|vercel|netlify|github';

const BARE_DOMAIN_REGEX = new RegExp(
  `(?:^|[\\s(["',:;])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\\.(${UNAMBIGUOUS_TLDS}))(?=$|[\\s)\\]"',:;!?/])`,
  'gi'
);

const PATH_DOMAIN_REGEX =
  /(?:^|[\s(["',:;])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?!(?:js|jsx|ts|tsx|css|html|json|md)\b)[a-z]{2,10}(?:\/[a-z0-9_~.%+-]+|:\d{2,5}(?=$|[\s)\]"',:;!?/])|\?[a-z0-9_~.%&=+-]+))/i;

export const containsUrlOrInvite = (raw: string): boolean => {
  const pre = prepareTextForInspection(raw);
  if (PROTOCOL_REGEX.test(pre)) {
    return true;
  }

  const deobfuscated = pre
    .replace(STANDALONE_DOTNET_REGEX, '$1')
    .replace(
      /\s*(?:\[\s*\.\s*\]|\(\s*\.\s*\)|\{\s*\.\s*\}|\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\})\s*/gi,
      '.'
    )
    .replace(/\s*(?:\[\s*at\s*\]|\(\s*at\s*\)|\{\s*at\s*\})\s*/gi, '@')
    .replace(
      /([a-z0-9._%+-])\s*@\s*(?=[a-z0-9-]+(?:\.\s*[a-z0-9-]+)*\.(?!js\b|jsx\b|ts\b|tsx\b|css\b|html\b|json\b|md\b)[a-z]{2,}(?=$|[\s)\]"',:;!?./]))/gi,
      '$1@'
    )
    .replace(/([a-z0-9-])\s+dot\s+(?=[a-z0-9-])/gi, '$1.')
    .replace(/([a-z0-9-])\s+\.\s*(?=[a-z0-9-])/gi, '$1.')
    .replace(/\b(www)\.\s+(?=[a-z0-9-])/gi, '$1.')
    .replace(
      /([a-zA-Z0-9-])\.\s+(?=[a-z0-9-]+(?:\.\s*[a-z0-9-]+)*\/)/g,
      '$1.'
    )
    .replace(/\b(t)\.\s+(?=Me\/)/g, '$1.')
    .replace(
      /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.\s*[a-z0-9-]+)*(?:\.\s*[a-z]{2,})(?=$|[\s)\]"',:;!?./])/gi,
      (emailMatch) => emailMatch.replace(/\.\s+(?=[a-z])/g, '.')
    )
    .replace(
      new RegExp(
        `([a-zA-Z0-9-])\\.\\s+(?=(?:${POST_DOT_LOWERCASE_TLDS})(?=$|[\\s)\\]"',:;!?/]))`,
        'g'
      ),
      '$1.'
    );

  if (WWW_REGEX.test(deobfuscated)) {
    return true;
  }

  if (EMAIL_REGEX.test(deobfuscated)) {
    return true;
  }

  if (
    INVITE_OR_SHORTENER_REGEX.test(deobfuscated) ||
    NOTION_REGEX.test(deobfuscated)
  ) {
    return true;
  }

  const scanCopy = deobfuscated.replace(BENIGN_TECH_TOKENS_REGEX, ' ');

  for (const match of scanCopy.matchAll(BARE_DOMAIN_REGEX)) {
    const fullDomain = match[1];
    const tld = match[2];
    if (!fullDomain || !tld) continue;

    const lowerTld = tld.toLowerCase();
    if (STRICT_TLDS.has(lowerTld)) {
      return true;
    }
    if (tld === lowerTld) {
      return true;
    }
    const hostPart = fullDomain.slice(0, fullDomain.length - tld.length - 1);
    if (
      fullDomain === fullDomain.toUpperCase() &&
      !(
        UPPERCASE_PROSE_TLDS.has(lowerTld) &&
        hostPart === hostPart.toLowerCase()
      )
    ) {
      return true;
    }
  }

  return PATH_DOMAIN_REGEX.test(scanCopy);
};

export type TextFieldValidationOptions = {
  label: string;
  minLength: number;
  maxLength: number;
};

export type TextFieldValidationResult = {
  normalized: string;
  error: string | null;
};

export const validateBoardTextField = (
  value: string,
  options: TextFieldValidationOptions
): TextFieldValidationResult => {
  const normalized = normalizeSingleLineText(value);

  if (normalized.length < options.minLength) {
    return {
      normalized,
      error: `${options.label} must be at least ${options.minLength} characters.`,
    };
  }

  if (normalized.length > options.maxLength) {
    return {
      normalized,
      error: `${options.label} cannot exceed ${options.maxLength} characters.`,
    };
  }

  if (hasForbiddenDash(normalized)) {
    return {
      normalized,
      error: 'Listings cannot contain em or en dashes.',
    };
  }

  if (containsAlgerianPhoneNumber(normalized)) {
    return {
      normalized,
      error:
        'Phone numbers are not allowed on the public board. Ask people to DM you on Reddit instead.',
    };
  }

  if (containsUrlOrInvite(normalized)) {
    return {
      normalized,
      error:
        'External links and group invites are not allowed. Describe your offer here and use Reddit DMs.',
    };
  }

  return { normalized, error: null };
};
