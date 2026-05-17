import { formatUnits, parseUnits, isAddress } from "viem";

export const EURD_DECIMALS = 18;

export function fmtEurd(value: bigint | undefined): string {
  if (value === undefined) return "—";
  const s = formatUnits(value, EURD_DECIMALS);
  const [int, frac] = s.split(".");
  const intGrouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return frac ? `${intGrouped},${frac.slice(0, 4)}` : intGrouped;
}

export function parseEurd(value: string): bigint {
  const normalized = value.replace(",", ".").trim();
  return parseUnits(normalized, EURD_DECIMALS);
}

export function safeParseEurd(value: string): bigint | undefined {
  try {
    if (!value || !/^\d*[.,]?\d*$/.test(value.trim())) return undefined;
    return parseEurd(value);
  } catch {
    return undefined;
  }
}

export function safeBigInt(value: string): bigint | undefined {
  const v = value.trim();
  if (!/^\d+$/.test(v)) return undefined;
  try {
    return BigInt(v);
  } catch {
    return undefined;
  }
}

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

export function decimalOnly(value: string): string {
  const cleaned = value.replace(/[^\d.,]/g, "").replace(",", ".");
  const firstDot = cleaned.indexOf(".");
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "");
}

export function isValidAddress(addr: string): boolean {
  return isAddress(addr);
}

export function eurdToNumber(value: bigint | undefined): number {
  if (value === undefined) return 0;
  return Number(formatUnits(value, EURD_DECIMALS));
}

export function fmtEurdNumber(n: number): string {
  return n.toLocaleString("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
}

export function shortAddr(addr?: string): string {
  if (!addr) return "—";
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}
