export const DEFAULT_HERO_BANNER = '/assets/aistudio/image_8e13942a.jpg';

export const EXPENSE_CATEGORIES = [
  'पूजा',
  'भंडारा',
  'टेंट/लाइट',
  'निर्माण',
  'अन्य',
] as const;

export const HINDI_MONTHS = [
  'जनवरी',
  'फरवरी',
  'मार्च',
  'अप्रैल',
  'मई',
  'जून',
  'जुलाई',
  'अगस्त',
  'सितंबर',
  'अक्टूबर',
  'नवंबर',
  'दिसंबर',
];

export async function sha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input.trim());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeMobile(raw: string): string {
  let digits = (raw || '').replace(/\D/g, '');
  while (digits.startsWith('0') && digits.length > 10) {
    digits = digits.slice(1);
  }
  if (digits.startsWith('91') && digits.length === 12) {
    digits = digits.slice(2);
  }
  while (digits.startsWith('0') && digits.length > 10) {
    digits = digits.slice(1);
  }
  return digits;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function getTodayDDMMYYYY(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  return `${yyyy}-${mm}`;
}

export function getPreviousMonthKey(refDate = new Date()): string {
  const prev = new Date(refDate.getFullYear(), refDate.getMonth() - 1, 1);
  const mm = String(prev.getMonth() + 1).padStart(2, '0');
  const yyyy = prev.getFullYear();
  return `${yyyy}-${mm}`;
}

export function ddmmyyyyToMonthKey(ddmmyyyy: string): string {
  const parts = ddmmyyyy.split('/');
  if (parts.length !== 3) return getCurrentMonthKey();
  const [, mm, yyyy] = parts;
  if (!mm || !yyyy || mm.length !== 2 || yyyy.length !== 4) return getCurrentMonthKey();
  return `${yyyy}-${mm}`;
}

export function ddmmyyyyToIso(ddmmyyyy: string): string {
  const parts = ddmmyyyy.split('/');
  if (parts.length !== 3) return '';
  const [dd, mm, yyyy] = parts;
  return `${yyyy}-${mm}-${dd}`;
}

export function isoToDDMMYYYY(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return getTodayDDMMYYYY();
  const [yyyy, mm, dd] = parts;
  return `${dd}/${mm}/${yyyy}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [year, monthStr] = monthKey.split('-');
  const monthIdx = parseInt(monthStr, 10) - 1;
  if (Number.isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return monthKey;
  return `${HINDI_MONTHS[monthIdx]} ${year}`;
}

export function getRecentMonthKeys(count = 18): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = -2; i < count; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    keys.push(`${yyyy}-${mm}`);
  }
  return keys;
}

export function getPaymentModeLabel(mode: string): string {
  if (mode === 'cash') return 'नकद Cash';
  if (mode === 'online') return 'ऑनलाइन UPI';
  if (mode === 'item') return 'वस्तु दान';
  return 'बाकी';
}

export function buildWhatsAppUrl(mobile: string | undefined, message: string): string {
  const cleaned = (mobile || '').replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  if (cleaned.length === 10) {
    return `https://wa.me/91${cleaned}?text=${encoded}`;
  }
  if (cleaned.length > 10) {
    return `https://wa.me/${cleaned}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

export function compressImageFile(
  file: File,
  maxWidth = 900,
  maxHeight = 900,
  quality = 0.78,
  maxBytes = 90000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('फ़ोटो पढ़ने में त्रुटि हुई।'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('अमान्य इमेज फ़ाइल।'));
      img.onload = () => {
        let { width, height } = img;
        const ratio = Math.min(maxWidth / width, maxHeight / height, 1);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let currentQuality = quality;
        let result = canvas.toDataURL('image/jpeg', currentQuality);
        while (result.length > maxBytes && currentQuality > 0.35) {
          currentQuality -= 0.1;
          result = canvas.toDataURL('image/jpeg', currentQuality);
        }
        resolve(result);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}
