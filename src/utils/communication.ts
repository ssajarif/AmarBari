export function normalizePhoneForDialer(phone: string): string {
  return phone.replace(/[^\d+]/g, '');
}

export function normalizeBdPhoneForWhatsApp(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('0') && digits.length === 11) {
    return `88${digits}`;
  }
  if (digits.startsWith('1') && digits.length === 10) {
    return `880${digits}`;
  }
  return digits;
}

export function buildTelHref(phone: string): string {
  return `tel:${normalizePhoneForDialer(phone)}`;
}

export function buildSmsHref(phone: string, body?: string): string {
  const cleaned = normalizePhoneForDialer(phone);
  if (!body) return `sms:${cleaned}`;
  return `sms:${cleaned}?body=${encodeURIComponent(body)}`;
}

export function buildWhatsAppHref(phone: string, message?: string): string {
  const waNum = normalizeBdPhoneForWhatsApp(phone);
  if (!message) return `https://wa.me/${waNum}`;
  return `https://wa.me/${waNum}?text=${encodeURIComponent(message)}`;
}

export function buildWhatsAppAnyContactHref(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
