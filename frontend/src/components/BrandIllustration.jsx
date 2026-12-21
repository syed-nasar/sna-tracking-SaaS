// WC-15: the SNA Fleet illustration set (PRODUCT_DESIGN_SYSTEM.md section 9). Original SVG drawn for this product:
// faceted forms from the logo's hexagon geometry, navy planes and one brand-blue accent per subject. Colours come from
// CSS variables (wc15-foundation.css), so one drawing serves Light and Dark. Always decorative.
const subjects = {
  tracker: <>
    <path d="M18 40 L48 25 L78 40 L48 55 Z" fill="var(--ill-top)" />
    <path d="M18 40 L48 55 L48 61 L18 46 Z" fill="var(--ill-side)" />
    <path d="M78 40 L48 55 L48 61 L78 46 Z" fill="var(--ill-base)" />
    <path d="M38 38 L48 33 L58 38 L48 43 Z" fill="var(--ill-accent)" />
    <path d="M58 21 a12 12 0 0 1 14 -6" stroke="var(--ill-accent)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    <path d="M60 13 a20 20 0 0 1 20 -6" stroke="var(--ill-accent)" strokeWidth="2.4" strokeLinecap="round" fill="none" opacity=".55" />
  </>,
  customers: <>
    <path d="M28 22 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-top)" />
    <path d="M50 34 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-base)" />
    <path d="M28 46 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-side)" />
    <path d="M50 10 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-accent)" />
    <path d="M72 22 l7 -4 l7 4 v8 l-7 4 l-7 -4 z" fill="var(--ill-top)" opacity=".7" />
  </>,
  resellers: <>
    <path d="M24 44 L48 20 L72 44" stroke="var(--ill-side)" strokeWidth="2" fill="none" />
    <path d="M24 44 H72" stroke="var(--ill-side)" strokeWidth="2" />
    <path d="M40 14 l8 -5 l8 5 v10 l-8 5 l-8 -5 z" fill="var(--ill-accent)" />
    <path d="M14 40 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-base)" />
    <path d="M62 40 l10 -6 l10 6 v12 l-10 6 l-10 -6 z" fill="var(--ill-top)" />
  </>,
  vehicle: <>
    <path d="M10 50 C 30 44, 60 58, 90 48" stroke="var(--ill-accent)" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".6" />
    <path d="M14 24 h44 l4 4 v16 h-48 z" fill="var(--ill-top)" />
    <path d="M62 30 h12 l10 9 v5 h-22 z" fill="var(--ill-base)" />
    <path d="M65 33 h8 l6 6 h-14 z" fill="var(--ill-accent)" />
    <path d="M14 40 h70 v4 h-70 z" fill="var(--ill-side)" />
    <circle cx="26" cy="46" r="5" fill="var(--ill-base)" /><circle cx="72" cy="46" r="5" fill="var(--ill-base)" />
  </>,
  health: <>
    <path d="M48 6 l26 15 v30 l-26 15 l-26 -15 v-30 z" fill="var(--ill-top)" />
    <path d="M48 36 l26 -15 v30 l-26 15 z" fill="var(--ill-side)" opacity=".7" />
    <path d="M10 38 h22 l6 -12 l8 22 l7 -16 l5 6 h28" stroke="var(--ill-accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </>,
  route: <>
    <path d="M12 50 C 28 30, 44 56, 58 34 S 78 18, 86 14" stroke="var(--ill-side)" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1 6" fill="none" />
    <path d="M12 50 C 28 30, 44 56, 58 34" stroke="var(--ill-accent)" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    <path d="M58 26 l7 -4 l7 4 v8 l-7 4 l-7 -4 z" fill="var(--ill-accent)" />
    <circle cx="12" cy="50" r="4" fill="var(--ill-base)" />
  </>,
};

export default function BrandIllustration({ subject, className = "" }) {
  return <svg className={`sna-illustration ${className}`} viewBox="0 0 96 64" aria-hidden="true" focusable="false">
    {subjects[subject]}
  </svg>;
}
