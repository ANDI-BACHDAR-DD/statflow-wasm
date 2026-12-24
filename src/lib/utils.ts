import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const formatCount = (n: number) => whole.format(n);

/** Two decimals, as in a table of descriptive statistics: more for a value close to zero, none for one in the thousands. */
export function formatValue(n: number): string {
  if (Number.isInteger(n)) return whole.format(n).replace("-", "−");
  const size = Math.abs(n);
  const digits = size >= 1000 ? 0 : size >= 100 ? 1 : size >= 0.095 ? 2 : Math.min(8, 1 - Math.floor(Math.log10(size)));
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace("-", "−");
}

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${whole.format(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
export const formatDate = (date: Date) => day.format(date);
