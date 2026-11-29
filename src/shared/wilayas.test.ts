import { describe, expect, it } from 'vitest';
import {
  BOARD_WILAYAS,
  BOARD_WILAYA_BY_CODE,
  FORBIDDEN_DASH_REGEX,
  WILAYAS_58,
  formatWilayaLabel,
  hasForbiddenDash,
} from './wilayas';

describe('wilayas', () => {
  it('contains all 58 canonical Algerian wilayas plus Remote 00', () => {
    expect(WILAYAS_58).toHaveLength(58);
    expect(BOARD_WILAYAS).toHaveLength(59);
    expect(BOARD_WILAYAS[0]).toEqual({
      code: '00',
      name: 'Remote / All Algeria',
    });
    expect(WILAYAS_58[0]).toEqual({ code: '01', name: 'Adrar' });
    expect(WILAYAS_58[57]).toEqual({ code: '58', name: 'El Meniaa' });

    for (let i = 1; i <= 58; i++) {
      const code = String(i).padStart(2, '0');
      expect(BOARD_WILAYA_BY_CODE[code]).toBeDefined();
    }
  });

  it('uses canonical regional spellings and formats labels cleanly', () => {
    expect(BOARD_WILAYA_BY_CODE['06']?.name).toBe('Bejaia');
    expect(BOARD_WILAYA_BY_CODE['15']?.name).toBe('Tizi Ouzou');
    expect(BOARD_WILAYA_BY_CODE['16']?.name).toBe('Algiers');
    expect(BOARD_WILAYA_BY_CODE['28']?.name).toBe("M'Sila");
    expect(BOARD_WILAYA_BY_CODE['31']?.name).toBe('Oran');
    expect(BOARD_WILAYA_BY_CODE['57']?.name).toBe("El M'Ghair");

    expect(formatWilayaLabel('00')).toBe('Remote / All Algeria');
    expect(formatWilayaLabel('31')).toBe('31 Oran');
    expect(formatWilayaLabel('99')).toBe('99');
  });

  it('contains zero em dashes or en dashes and detects forbidden dashes', () => {
    for (const w of BOARD_WILAYAS) {
      expect(FORBIDDEN_DASH_REGEX.test(w.name)).toBe(false);
    }
    expect(hasForbiddenDash('Plain ASCII - hyphen')).toBe(false);
    expect(hasForbiddenDash('Contains en \u2013 dash')).toBe(true);
    expect(hasForbiddenDash('Contains em \u2014 dash')).toBe(true);
  });
});
