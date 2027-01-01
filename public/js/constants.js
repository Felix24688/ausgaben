// Standard-Kategorien, Währungen, Länder-Zuordnung & Zahlungsmittel

export const DEFAULT_CATEGORIES = [
  { id: 'aktivitaeten', name: 'Aktivitäten', icon: '🎯', color: '#38bdf8', isDefault: true },
  { id: 'andere', name: 'Andere Ausgaben', icon: '📦', color: '#94a3b8', isDefault: true },
  { id: 'internet', name: 'Internet & Mobilfunk', icon: '📶', color: '#818cf8', isDefault: true },
  { id: 'einkaeufe', name: 'Einkäufe', icon: '🛒', color: '#4ade80', isDefault: true },
  { id: 'fluege', name: 'Flüge', icon: '✈️', color: '#60a5fa', isDefault: true },
  { id: 'gebuehren', name: 'Gebühren', icon: '🧾', color: '#f59e0b', isDefault: true },
  { id: 'getraenke', name: 'Getränke', icon: '🥤', color: '#22d3ee', isDefault: true },
  { id: 'sehenswuerdigkeiten', name: 'Sehenswürdigkeiten', icon: '🏛️', color: '#c084fc', isDefault: true },
  { id: 'transport', name: 'Transport', icon: '🚆', color: '#fb923c', isDefault: true },
  { id: 'unterhaltung', name: 'Unterhaltung', icon: '🎬', color: '#f472b6', isDefault: true },
  { id: 'unterkuenfte', name: 'Unterkünfte', icon: '🏨', color: '#34d399', isDefault: true },
  { id: 'wechselgebuehren', name: 'Wechselgebühren', icon: '💱', color: '#fbbf24', isDefault: true },
  { id: 'waesche', name: 'Wäsche', icon: '🧺', color: '#67e8f9', isDefault: true },
  { id: 'restaurants', name: 'Restaurants', icon: '🍽️', color: '#f87171', isDefault: true },
  { id: 'shopping', name: 'Shopping', icon: '🛍️', color: '#e879f9', isDefault: true }
];

export const EMOJI_PICKER_LIST = [
  '🎯','📦','📶','🛒','✈️','🧾','🥤','🏛️','🚆','🎬','🏨','💱','🧺','🍽️','🛍️',
  '☕','🍺','🍜','🍕','🍦','🚕','🚌','🛵','⛽','🚢','🎫','🗺️','🏕️','🏖️','⛰️',
  '💊','🏥','🛡️','💳','💵','🏦','📱','💻','🔌','🎒','👟','👕','🎁','📸','💈',
  '🏋️','🧘','🎵','📚','🎮','🐾','🏠','⚡','💧','🔧','🧹','✉️','📄','⭐','❤️'
];

export const DEFAULT_PAYMENT_METHODS = [
  'Bar',
  'DKB Visa',
  'Revolut',
  'Barclays Visa',
  'Mastercard',
  'PayPal',
  'Alipay',
  'WeChat Pay',
  'Apple Pay',
  'Google Pay'
];

// Umfangreiche Währungsliste (ISO 4217) für Weltreisen
export const CURRENCIES = [
  { code: 'EUR', name: 'Euro', symbol: '€', flag: '🇪🇺' },
  { code: 'USD', name: 'US-Dollar', symbol: '$', flag: '🇺🇸' },
  { code: 'GBP', name: 'Britisches Pfund', symbol: '£', flag: '🇬🇧' },
  { code: 'CHF', name: 'Schweizer Franken', symbol: 'CHF', flag: '🇨🇭' },
  { code: 'JPY', name: 'Japanischer Yen', symbol: '¥', flag: '🇯🇵' },
  { code: 'THB', name: 'Thailändischer Baht', symbol: '฿', flag: '🇹🇭' },
  { code: 'VND', name: 'Vietnamesischer Dong', symbol: '₫', flag: '🇻🇳' },
  { code: 'IDR', name: 'Indonesische Rupiah', symbol: 'Rp', flag: '🇮🇩' },
  { code: 'MYR', name: 'Malaysischer Ringgit', symbol: 'RM', flag: '🇲🇾' },
  { code: 'SGD', name: 'Singapur-Dollar', symbol: 'S$', flag: '🇸🇬' },
  { code: 'PHP', name: 'Philippinischer Peso', symbol: '₱', flag: '🇵🇭' },
  { code: 'KHR', name: 'Kambodschanischer Riel', symbol: '៛', flag: '🇰🇭' },
  { code: 'LAK', name: 'Laotischer Kip', symbol: '₭', flag: '🇱🇦' },
  { code: 'MMK', name: 'Myanmar Kyat', symbol: 'K', flag: '🇲🇲' },
  { code: 'CNY', name: 'Chinesischer Yuan', symbol: '¥', flag: '🇨🇳' },
  { code: 'HKD', name: 'Hongkong-Dollar', symbol: 'HK$', flag: '🇭🇰' },
  { code: 'TWD', name: 'Taiwan-Dollar', symbol: 'NT$', flag: '🇹🇼' },
  { code: 'KRW', name: 'Südkoreanischer Won', symbol: '₩', flag: '🇰🇷' },
  { code: 'INR', name: 'Indische Rupie', symbol: '₹', flag: '🇮🇳' },
  { code: 'LKR', name: 'Sri-Lanka-Rupie', symbol: 'Rs', flag: '🇱🇰' },
  { code: 'NPR', name: 'Nepalesische Rupie', symbol: 'Rs', flag: '🇳🇵' },
  { code: 'AUD', name: 'Australischer Dollar', symbol: 'A$', flag: '🇦🇺' },
  { code: 'NZD', name: 'Neuseeland-Dollar', symbol: 'NZ$', flag: '🇳🇿' },
  { code: 'CAD', name: 'Kanadischer Dollar', symbol: 'C$', flag: '🇨🇦' },
  { code: 'MXN', name: 'Mexikanischer Peso', symbol: 'MX$', flag: '🇲🇽' },
  { code: 'BRL', name: 'Brasilianischer Real', symbol: 'R$', flag: '🇧🇷' },
  { code: 'ARS', name: 'Argentinischer Peso', symbol: 'ARS', flag: '🇦🇷' },
  { code: 'CLP', name: 'Chilenischer Peso', symbol: 'CLP', flag: '🇨🇱' },
  { code: 'COP', name: 'Kolumbianischer Peso', symbol: 'COP', flag: '🇨🇴' },
  { code: 'PEN', name: 'Peruanischer Sol', symbol: 'S/', flag: '🇵🇪' },
  { code: 'CRC', name: 'Costa-Rica-Colón', symbol: '₡', flag: '🇨🇷' },
  { code: 'GTQ', name: 'Guatemaltekischer Quetzal', symbol: 'Q', flag: '🇬🇹' },
  { code: 'AED', name: 'VAE-Dirham', symbol: 'AED', flag: '🇦🇪' },
  { code: 'QAR', name: 'Katar-Riyal', symbol: 'QAR', flag: '🇶🇦' },
  { code: 'OMR', name: 'Omanischer Rial', symbol: 'OMR', flag: '🇴🇲' },
  { code: 'JOD', name: 'Jordanischer Dinar', symbol: 'JOD', flag: '🇯🇴' },
  { code: 'TRY', name: 'Türkische Lira', symbol: '₺', flag: '🇹🇷' },
  { code: 'EGP', name: 'Ägyptisches Pfund', symbol: 'E£', flag: '🇪🇬' },
  { code: 'MAD', name: 'Marokkanischer Dirham', symbol: 'MAD', flag: '🇲🇦' },
  { code: 'ZAR', name: 'Südafrikanischer Rand', symbol: 'R', flag: '🇿🇦' },
  { code: 'KES', name: 'Kenia-Schilling', symbol: 'KSh', flag: '🇰🇪' },
  { code: 'TZS', name: 'Tansania-Schilling', symbol: 'TSh', flag: '🇹🇿' },
  { code: 'GEL', name: 'Georgischer Lari', symbol: '₾', flag: '🇬🇪' },
  { code: 'PLN', name: 'Polnischer Złoty', symbol: 'zł', flag: '🇵🇱' },
  { code: 'CZK', name: 'Tschechische Krone', symbol: 'Kč', flag: '🇨🇿' },
  { code: 'HUF', name: 'Ungarischer Forint', symbol: 'Ft', flag: '🇭🇺' },
  { code: 'RON', name: 'Rumänischer Leu', symbol: 'lei', flag: '🇷🇴' },
  { code: 'SEK', name: 'Schwedische Krone', symbol: 'kr', flag: '🇸🇪' },
  { code: 'NOK', name: 'Norwegische Krone', symbol: 'kr', flag: '🇳🇴' },
  { code: 'DKK', name: 'Dänische Krone', symbol: 'kr', flag: '🇩🇰' },
  { code: 'ISK', name: 'Isländische Krone', symbol: 'kr', flag: '🇮🇸' },
  { code: 'ALL', name: 'Albanischer Lek', symbol: 'L', flag: '🇦🇱' },
  { code: 'RSD', name: 'Serbischer Dinar', symbol: 'RSD', flag: '🇷🇸' },
  { code: 'BAM', name: 'Konvertible Mark', symbol: 'KM', flag: '🇧🇦' },
  { code: 'BGN', name: 'Bulgarischer Lew', symbol: 'лв', flag: '🇧🇬' },
  { code: 'UAH', name: 'Ukrainische Hrywnja', symbol: '₴', flag: '🇺🇦' },
  { code: 'UZS', name: 'Usbekischer Soʻm', symbol: 'soʻm', flag: '🇺🇿' },
  { code: 'KZT', name: 'Kasachischer Tenge', symbol: '₸', flag: '🇰🇿' },
  { code: 'MNT', name: 'Mongolischer Tugrik', symbol: '₮', flag: '🇲🇳' },
  { code: 'BND', name: 'Brunei-Dollar', symbol: 'B$', flag: '🇧🇳' },
  { code: 'FJD', name: 'Fidschi-Dollar', symbol: 'FJ$', flag: '🇫🇯' },
  { code: 'BOB', name: 'Bolivianischer Boliviano', symbol: 'Bs', flag: '🇧🇴' },
  { code: 'UYU', name: 'Uruguayischer Peso', symbol: '$U', flag: '🇺🇾' },
  { code: 'PYG', name: 'Paraguayischer Guaraní', symbol: '₲', flag: '🇵🇾' },
  { code: 'DOP', name: 'Dominikanischer Peso', symbol: 'RD$', flag: '🇩🇴' },
  { code: 'ILS', name: 'Israelischer Schekel', symbol: '₪', flag: '🇮🇱' },
  { code: 'SAR', name: 'Saudi-Riyal', symbol: 'SAR', flag: '🇸🇦' },
  { code: 'MUR', name: 'Mauritius-Rupie', symbol: 'Rs', flag: '🇲🇺' },
  { code: 'SCR', name: 'Seychellen-Rupie', symbol: 'SCR', flag: '🇸🇨' },
  { code: 'MVR', name: 'Malediven-Rufiyaa', symbol: 'Rf', flag: '🇲🇻' },
  { code: 'BHD', name: 'Bahrain-Dinar', symbol: 'BHD', flag: '🇧🇭' },
  { code: 'KWD', name: 'Kuwait-Dinar', symbol: 'KWD', flag: '🇰🇼' },
  { code: 'GHS', name: 'Ghanaischer Cedi', symbol: 'GH₵', flag: '🇬🇭' },
  { code: 'NGN', name: 'Nigerianischer Naira', symbol: '₦', flag: '🇳🇬' },
  { code: 'NAD', name: 'Namibischer Dollar', symbol: 'N$', flag: '🇳🇦' },
  { code: 'BWP', name: 'Botswanischer Pula', symbol: 'P', flag: '🇧🇼' },
  { code: 'PKR', name: 'Pakistanische Rupie', symbol: 'Rs', flag: '🇵🇰' },
  { code: 'BDT', name: 'Bangladesch-Taka', symbol: '৳', flag: '🇧🇩' },
  { code: 'AMD', name: 'Armenischer Dram', symbol: '֏', flag: '🇦🇲' },
  { code: 'AZN', name: 'Aserbaidschan-Manat', symbol: '₼', flag: '🇦🇿' },
  { code: 'KGS', name: 'Kirgisischer Som', symbol: 'с', flag: '🇰🇬' },
  { code: 'MOP', name: 'Macau-Pataca', symbol: 'MOP$', flag: '🇲🇴' },
  { code: 'PGK', name: 'Papua-Neuguinea-Kina', symbol: 'K', flag: '🇵🇬' },
  { code: 'WST', name: 'Samoanischer Tala', symbol: 'WS$', flag: '🇼🇸' },
  { code: 'NIO', name: 'Nicaraguanischer Córdoba', symbol: 'C$', flag: '🇳🇮' },
  { code: 'HNL', name: 'Honduranischer Lempira', symbol: 'L', flag: '🇭🇳' },
  { code: 'PAB', name: 'Panamaischer Balboa', symbol: 'B/.', flag: '🇵🇦' },
  { code: 'JMD', name: 'Jamaika-Dollar', symbol: 'J$', flag: '🇯🇲' },
  { code: 'TND', name: 'Tunesischer Dinar', symbol: 'TND', flag: '🇹🇳' },
  { code: 'ETB', name: 'Äthiopischer Birr', symbol: 'Br', flag: '🇪🇹' },
  { code: 'UGX', name: 'Uganda-Schilling', symbol: 'USh', flag: '🇺🇬' },
  { code: 'RWF', name: 'Ruanda-Franc', symbol: 'RF', flag: '🇷🇼' },
  { code: 'XOF', name: 'Westafrikanischer CFA', symbol: 'CFA', flag: '🇸🇳' },
  { code: 'MZN', name: 'Mosambikanischer Metical', symbol: 'MT', flag: '🇲🇿' },
  { code: 'MGA', name: 'Madagaskar-Ariary', symbol: 'Ar', flag: '🇲🇬' },
  { code: 'ZMW', name: 'Sambischer Kwacha', symbol: 'ZK', flag: '🇿🇲' }
];

// Länder-Code (ISO 3166-1 alpha-2) -> Standardwährung
export const COUNTRY_TO_CURRENCY = {
  DE: 'EUR', AT: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', PT: 'EUR', NL: 'EUR',
  BE: 'EUR', LU: 'EUR', IE: 'EUR', FI: 'EUR', GR: 'EUR', CY: 'EUR', MT: 'EUR',
  SK: 'EUR', SI: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', HR: 'EUR',
  US: 'USD', EC: 'USD', SV: 'USD', PR: 'USD',
  GB: 'GBP', CH: 'CHF', LI: 'CHF',
  JP: 'JPY', TH: 'THB', VN: 'VND', ID: 'IDR', MY: 'MYR', SG: 'SGD', PH: 'PHP',
  KH: 'KHR', LA: 'LAK', MM: 'MMK', CN: 'CNY', HK: 'HKD', TW: 'TWD', KR: 'KRW',
  IN: 'INR', LK: 'LKR', NP: 'NPR', AU: 'AUD', NZ: 'NZD', CA: 'CAD', MX: 'MXN',
  BR: 'BRL', AR: 'ARS', CL: 'CLP', CO: 'COP', PE: 'PEN', CR: 'CRC', GT: 'GTQ',
  AE: 'AED', QA: 'QAR', OM: 'OMR', JO: 'JOD', TR: 'TRY', EG: 'EGP', MA: 'MAD',
  ZA: 'ZAR', KE: 'KES', TZ: 'TZS', GE: 'GEL', PL: 'PLN', CZ: 'CZK', HU: 'HUF',
  RO: 'RON', SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK', AL: 'ALL', RS: 'RSD',
  BA: 'BAM', BG: 'BGN', UA: 'UAH', UZ: 'UZS', KZ: 'KZT', MN: 'MNT', BN: 'BND',
  FJ: 'FJD', BO: 'BOB', UY: 'UYU', PY: 'PYG', DO: 'DOP', IL: 'ILS', SA: 'SAR',
  MU: 'MUR', SC: 'SCR', MV: 'MVR', BH: 'BHD', KW: 'KWD', GH: 'GHS', NG: 'NGN',
  NA: 'NAD', BW: 'BWP', PK: 'PKR', BD: 'BDT', AM: 'AMD', AZ: 'AZN', KG: 'KGS',
  MO: 'MOP', PG: 'PGK', WS: 'WST', NI: 'NIO', HN: 'HNL', PA: 'PAB', JM: 'JMD',
  TN: 'TND', ET: 'ETB', UG: 'UGX', RW: 'RWF', SN: 'XOF', MZ: 'MZN', MG: 'MGA',
  ZM: 'ZMW'
};

// Länder-Code -> Flaggen-Emoji
export function countryCodeToFlag(code) {
  if (!code || code.length !== 2) return '🌍';
  const upper = code.toUpperCase();
  return String.fromCodePoint(
    0x1F1E6 + upper.charCodeAt(0) - 65,
    0x1F1E6 + upper.charCodeAt(1) - 65
  );
}

// Deutsche Ländernamen via Intl.DisplayNames (mit Fallback)
const regionNames = (() => {
  try {
    return new Intl.DisplayNames(['de'], { type: 'region' });
  } catch {
    return null;
  }
})();

export function getCountryName(code) {
  if (!code) return 'Unbekannt';
  const upper = code.toUpperCase();
  if (regionNames) {
    try {
      const name = regionNames.of(upper);
      if (name && name !== upper) return name;
    } catch { /* ignore */ }
  }
  return upper;
}

export function getCurrencyInfo(code) {
  return CURRENCIES.find(c => c.code === code) || { code: code || 'EUR', name: code || 'Euro', symbol: code || '€', flag: '🏳️' };
}
