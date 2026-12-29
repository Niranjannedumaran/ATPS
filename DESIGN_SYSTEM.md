# DESIGN_SYSTEM.md — R.JewelleryShopCRM

## 1. Visual Direction
A calm, authoritative, commercial Jewellery Retail ERP inspired by modern fintech & precision ledger tools, tailored for **APTS Jewellers**.

## 2. Color Palette
- **Light Mode (Default)**:
  - Canvas / Background: `#F8F6F1` (Warm off-white)
  - Surface / Cards: `#FFFFFF`
  - Subtle Surface: `#F2EFE8`
  - Border: `#E5E0D5`
  - Primary Text: `#1A1D21` (Deep charcoal)
  - Secondary Text: `#5B616A`
  - Muted Text: `#8A8F98`
  - Antique Gold Accent: `#A67C2E` (hover `#8C6621`, soft bg `#FAF3E3`)
  - Brand Slate-Teal (APTS heritage & print invoice header): `#0C3B4E`
  - Success: `#1E6B45` (soft `#ECF6F0`)
  - Warning: `#B45309` (soft `#FEF3C7`)
  - Danger: `#B91C1C` (soft `#FEF2F2`)
  - Info: `#1D4ED8` (soft `#EFF6FF`)
- **Dark Mode**:
  - Canvas: `#111316`
  - Surface: `#191C21`
  - Border: `#2B3038`
  - Text: `#F3F1EC`
  - Accent: `#C99D4A`

## 3. Typography
- Font: **Inter** (with system sans fallback)
- All monetary values, weights, invoice numbers, and table KPIs use `tabular-nums` (`font-variant-numeric: tabular-nums`).
- Hierarchy:
  - Page Title: `20px–24px` semibold
  - Section Title: `15px–16px` semibold
  - Card KPI Value: `22px–26px` semibold `tabular-nums`
  - Table Header: `11px–12px` uppercase tracking-wide muted
  - Body / Form Labels: `13px–14px`

## 4. Layout & Responsiveness
- Collapsible left sidebar (`248px` expanded / `68px` collapsed) on desktop; slide-over drawer on mobile (`< 1024px`).
- Sticky top bar (`60px`): Page title, global search (`Ctrl+K` / instant filter), notifications indicator, current date, quick-create menu, theme toggle, active user profile.
- Desktop billing uses a 2-column split: left entry form, right live A4 invoice preview.
- Tested breakpoints: `375px`, `768px`, `1024px`, `1440px`, `1920px`.
- Controlled horizontal scroll only inside wide data tables (`overflow-x-auto`), never full-page scroll.

## 5. Print Design (`@media print`)
- A4 portrait (`210mm × 297mm`), `10mm` margin.
- Hides sidebar, top bar, buttons, badges, and interactive controls.
- APTS Jewellers deep slate-teal `#0C3B4E` GST Tax Invoice header with gold hairline rule, crisp bordered item table, `break-inside: avoid` on totals & signature blocks, repeatable `thead` across multi-page invoices.
