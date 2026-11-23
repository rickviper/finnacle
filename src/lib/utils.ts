import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { isSupportedCurrency } from '@/lib/currencies';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format an amount as currency.
 *
 * An unsupported currency code would otherwise throw a `RangeError` and take
 * the whole page down, so unknown codes fall back to USD.
 */
export function formatCurrency(amount: number, currency = 'USD', locale = 'en-US'): string {
  const code = isSupportedCurrency(currency) ? currency : 'USD';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return amount.toFixed(2);
  }
}

/**
 * Radix UI's Select throws when an item has an empty-string value, so
 * "no filter" / "no selection" options use this sentinel instead.
 */
export const ALL_FILTER_VALUE = '__all__';

function parseHex(color: string): [number, number, number] | null {
  const hex = color.trim().replace(/^#/, '');
  const full =
    hex.length === 3
      ? hex.split('').map((c) => c + c).join('')
      : hex.length === 6
        ? hex
        : null;
  if (!full || !/^[0-9a-f]{6}$/i.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

/**
 * Category colours are authored for the light theme, and the default ink
 * (#141414) disappears on the dark ground. Near-neutral greys are nudged
 * toward the opposite pole per theme; saturated hues are left untouched
 * because they already read on both grounds.
 */
export function categoryColorForTheme(color: string, isDark: boolean): string {
  const rgb = parseHex(color);
  if (!rgb) return color;

  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const saturation = (max - min) / 255;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;

  if (saturation >= 0.22) return color;

  const targetLuminance = isDark ? 0.46 : 0.34;
  const delta = targetLuminance - luminance;
  if ((isDark && delta <= 0) || (!isDark && delta >= 0)) return color;

  const amount = Math.min(Math.abs(delta) * 1.1, 0.75);
  const channel = (c: number) =>
    Math.round(isDark ? c + (255 - c) * amount : c - c * amount);

  return `rgb(${channel(r)}, ${channel(g)}, ${channel(b)})`;
}