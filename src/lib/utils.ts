import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const formatCount = (n: number) => whole.format(n);

/** Three significant digits for large and small values alike, for tables of descriptive statistics. */
const short = new Intl.NumberFormat("en-US", { maximumSignificantDigits: 4 });
export const formatValue = (n: number) => short.format(n).replace("-", "−");

export const formatBytes = (n: number) => (n < 1024 * 1024 ? `${whole.format(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });
export const formatDate = (date: Date) => day.format(date);
