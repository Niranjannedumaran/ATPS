# RESEARCH_AND_SKILLS.md — R.JewelleryShopCRM

## Stack & Compatibility Decisions

| Resource / Library | Purpose | Decision | Rationale |
|---|---|---|---|
| **React 19 + Vite 6 + TypeScript (strict)** | Core application framework | **Keep (already active)** | Fast HMR, strict type safety, clean modularity |
| **Tailwind CSS v4 (`@theme` semantic tokens)** | Light/Dark theme system | **Keep & harden** | Zero-runtime CSS variables already wired; add pre-paint inline script to eliminate FOUC |
| **Lucide React** | Crisp SVG iconography | **Keep** | Consistent stroke weight, zero emoji clutter |
| **Recharts** | Dashboard & report charts | **Keep** | Responsive charts wired to live DB records |
| **Supabase JS (`@supabase/supabase-js`)** | PostgreSQL cloud backend | **Keep** | Connected to live project with 32 tables & RLS |
| **IndexedDB** | Local-first offline persistence | **Keep** | Instant reads/writes, zero data loss on refresh |
| **Vitest** | Automated domain unit tests | **Keep & expand** | Sub-second test runner for money, valuation, purity, numbering, and receipt handlers |
| **Decimal.js / BigNumber** | Financial arithmetic | **Deferred / Not needed** | Custom integer-paise engine (`src/lib/domain/money.ts`) already eliminates IEEE 754 drift with zero extra bundle weight |
| **External drag-and-drop libraries (`dnd-kit`)** | Reordering line items | **Native HTML5 DnD** | Zero additional dependencies, keyboard up/down buttons preserved alongside pointer drag |
| **PDF generation libraries (`jsPDF` / `html2pdf`)** | Invoice/Receipt PDF | **Native `@media print` A4** | Produces razor-sharp vector text and inline SVG BIS Hallmark logo without raster blur or multi-MB bundle bloat |

## Domain & Compliance References Applied

- **Indian GST Tax Invoicing**: Sequential max-16-char financial-year numbering (`INV/26-27/0001`), intra-state CGST+SGST vs inter-state IGST, HSN summary, configurable tax rates (never hardcoded universally as 3%).
- **BIS Hallmark & Purity Handling**: Keeps HUID/hallmark status completely separate from internal purity records (`9K/375` through `999.9` gold, `800` through `999` silver) and never assumes ambiguous entries like `906` equal `90.6%`.
- **Anti-Slop UI Craft**: Warm off-white (`#F8F6F1`) light mode, comfortable neutral-dark (`#111316` / `#181B20`) dark mode, antique gold accents restrained to focal actions, tabular numerals everywhere.
