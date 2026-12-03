# [REFERENCE/REVIEW] Purchase Order Form (design-system page)

> **Estado:** Referencia puntual. Validar contra `../../../DESIGN.md` y la UI actual antes de usar.  
> **Canónico de diseño:** `DESIGN.md`.

---
# Purchase Order Form Page Overrides

> **PROJECT:** Atrio ERP
> **Generated:** 2026-11-18 01:00:54
> **Page Type:** Dashboard / Data View

> ⚠️ **IMPORTANT:** Rules in this file **override** the Master file (`design-system/MASTER.md`).
> Only deviations from the Master are documented here. For all other rules, refer to the Master.

---

## Page-Specific Rules

### Layout Overrides

- **Max Width:** 1400px or full-width
- **Grid:** 12-column grid for data flexibility
- **Sections:** Supplier/date header > product picker > suggested suppliers > editable lines > totals > notes > sticky actions

### Spacing Overrides

- **Content Density:** High — optimize for information display

### Typography Overrides

- No overrides — use Master typography

### Color Overrides

- **Strategy:** Corporate: Navy/Grey. High integrity. Conservative accents.

### Component Overrides

- Avoid: Single row actions only
- Avoid: No feedback after submit
- Avoid: Placeholder-only inputs

---

## Page-Specific Components

- No unique components for this page

---

## Recommendations

- Effects: 150–250ms color/opacity transitions only; no layout-shifting hovers; respect `prefers-reduced-motion`
- Data Entry: product picker is filterable; line grid allows inline quantity/cost/tax edits and duplicate accumulation
- Forms: skeleton while lists load, focused error summary at top with links to invalid fields, inline `aria-describedby` errors
- Accessibility: explicit `<label htmlFor>` for every input, visible focus ring, 32px minimum remove button, combobox keyboard support
- CTA Placement: sticky bottom bar with Cancel (secondary) + Create (primary), `scroll-pb-28` on the scroll container so focus is never obscured

---

## Repository precedence (authoritative)

The generated Master palette (blue/amber, Fira fonts) and the "Enterprise Gateway" marketing pattern are **not** the project's visual system. The repository's Tailwind theme tokens in `apps/web/src/styles/globals.css` and `apps/web/src/core/styles/themes.css` take precedence:

- Use semantic utilities: `bg-canvas`, `bg-surface`, `border-border`, `text-text-primary`, `text-text-secondary`, `text-accent`, `text-on-accent`.
- Core font stack: Inter (body) / Plus Jakarta Sans (headings) / JetBrains Mono (numeric, SKU).
- Keep the dense 8/10 spacing scale and subtle 2/10 motion; do not add scroll-reveal or GSAP animations to this form.
- Primary button uses `bg-accent text-on-accent`; `--on-accent` is theme-aware to keep ≥4.5:1 contrast.
