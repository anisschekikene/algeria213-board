import { normalizeSingleLineText } from './board';
import { hasForbiddenDash } from './wilayas';

const ZERO_WIDTH_REGEX =
  /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF\u00AD\u180E]/g;

const ARABIC_INDIC_DIGIT_REGEX = /[\u0660-\u0669\u06F0-\u06F9]/g;

export const prepareTextForInspection = (raw: string): string =>
  raw
    .replace(ZERO_WIDTH_REGEX, '')
    .normalize('NFKC')
    .replace(ARABIC_INDIC_DIGIT_REGEX, (ch) => {
      const code = ch.charCodeAt(0);
      const digit = code >= 0x06f0 ? code - 0x06f0 : code - 0x0660;
      return String(digit);
    });

const SEP = '[ \\t.\\-_()/]{0,3}';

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
      /\b(0?[1-9]|[12]\d|3[01])[/.-](0?[1-9]|1[0-2])[/.-](19|20)\d{2}\b/g,
      ' '
    )
    .replace(
      /\b(19|20)\d{2}[/.-](0?[1-9]|1[0-2])[/.-](0?[1-9]|[12]\d|3[01])\b/g,
      ' '
    );

  return (
    INTL_DZ_PHONE_REGEX.test(withoutDates) ||
    LOCAL_DZ_PHONE_REGEX.test(withoutDates)
  );
};

const PROTOCOL_REGEX = /\b(?:https?|ftp):\/\/|\b(?:tg|whatsapp|mailto):/i;
const WWW_REGEX = /\bwww\.[a-z0-9-]/i;

const INVITE_OR_SHORTENER_REGEX =
  /(?:^|[\s(["',:;])(?:t\.me|telegram\.me|telegram\.dog|discord\.gg|discord\.com\/invite|discordapp\.com\/invite|chat\.whatsapp\.com|wa\.me|signal\.group|bit\.ly|tinyurl\.com|t\.co|goo\.gl|rb\.gy|is\.gd|cutt\.ly|shorturl\.at|ow\.ly|tiny\.cc|rebrand\.ly|lnkd\.in|fb\.me|youtu\.be|forms\.gle|linktr\.ee|dub\.sh)(?=$|[\s)\]"',:;!?/])/i;

const BENIGN_TECH_TOKENS_REGEX = /\b(?:asp\.net|vb\.net)\b/gi;

const UNAMBIGUOUS_TLDS =
  'com|net|org|dz|fr|ma|tn|eg|uk|de|ca|eu|nl|be|ch|es|info|biz|xyz|io|co|ai|dev|app|site|online|store|shop|tech|cloud|agency|studio|pro|gg|ly|gl|gy|gd|cc|tv|page|link|click|club|vip|wiki|live|news|blog|media|email|vercel|netlify|github';

const BARE_DOMAIN_REGEX = new RegExp(
  `(?:^|[\\s(["',:;])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\\.(?:${UNAMBIGUOUS_TLDS}))(?=$|[\\s)\\]"',:;!?/])`,
  'i'
);

const PATH_DOMAIN_REGEX =
  /(?:^|[\s(["',:;])([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*\.(?!(?:js|jsx|ts|tsx|css|html|json|md)\b)[a-z]{2,10}\/[a-z0-9_~.%+-]+)/i;

export const containsUrlOrInvite = (raw: string): boolean => {
  const pre = prepareTextForInspection(raw);
  if (PROTOCOL_REGEX.test(pre)) {
    return true;
  }

  const deobfuscated = pre
    .replace(
      /\s*(?:\[\s*\.\s*\]|\(\s*\.\s*\)|\{\s*\.\s*\}|\[\s*dot\s*\]|\(\s*dot\s*\)|\{\s*dot\s*\})\s*/gi,
      '.'
    )
    .replace(/([a-z0-9-])\s+dot\s+(?=[a-z0-9-])/gi, '$1.');

  if (WWW_REGEX.test(deobfuscated)) {
    return true;
  }

  if (INVITE_OR_SHORTENER_REGEX.test(deobfuscated)) {
    return true;
  }

  const scanCopy = deobfuscated.replace(BENIGN_TECH_TOKENS_REGEX, ' ');

  return BARE_DOMAIN_REGEX.test(scanCopy) || PATH_DOMAIN_REGEX.test(scanCopy);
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
