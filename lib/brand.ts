/** The brand name as the owner writes it on the site (with shadda + kashida). SEO titles/meta keep the live spelling. */
export const BRAND = 'بيّنــه';
/** Rewrites any plain spelling of the brand (بينه، بيّنه، بينـــه، ببينه، لبينه) in visible text to BRAND. */
export const brandText = (s: string) => s.replace(/(^|[^ء-ي])([بل]?)بيّ?نـ*ه(?![ء-ي])/g, `$1$2${BRAND}`);
