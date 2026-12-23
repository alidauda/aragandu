# Argandu Field — design system for the public site

Picked from three style tiles in Paper ("Argandu Farms — Redesign"):
**B · Royal Field** as the base, with the crate label and ledger rows from
**A · Field Ledger** and the division chips from **C · Market Day**.

## Principles

1. **Yellow means act.** Sun yellow is only for the main action and for one
   highlighted phrase per section. Never for decoration.
2. **One headline per section, and make it big.** Ojuju, uppercase, tight.
3. **Real photographs, edge to edge.** No rounded corners, no frames, no stock
   images. Photos run to the screen edge or to the grid edge.
4. **Asymmetric, not boxed.** Split sections 7/5 or 8/4. Let type overlap
   photo edges. Avoid rows of identical cards.
5. **Each division owns its colour.** A division colour appears only next to
   that division. Poultry red is the only colour that gets a full section,
   because eggs are what we sell.
6. **Plain words.** Short sentences. No prices on the public site.

## Colour

| Token | Value | Use |
| --- | --- | --- |
| `--field-900` | `#033B3C` | Dark sections, text on sun |
| `--field-700` | `#055A5B` | Brand teal, the logo field |
| `--field-500` | `#0A7273` | Pattern lines, hover on teal |
| `--sun` | `#FEEA0D` | Main action, one highlight per section |
| `--cream` | `#FFFBEA` | Light sections, text on dark |
| `--kraft` | `#E9E2C6` | Rules on cream, label fills |
| `--ink` | `#0D1D1D` | Body text on cream |
| `--ink-soft` | `#3A4A47` | Secondary text |
| `--ink-muted` | `#6B7774` | Captions, notes |
| `--poultry` | `#D62F2F` | Poultry, the eggs section |
| `--livestock` | `#9C2525` | Livestock |
| `--crops` | `#016559` | Crops |
| `--feedmill` | `#3B465C` | Feed mill |
| `--fishery` | `#112378` | Fishery |
| `--manure` | `#FCAE18` | Manure |

Text on dark sections is cream at 100% for headings and 80% for body.

On teal backgrounds the darker division colours are too close to the
background, so their marker squares use lighter tints: crops `#2FA38F`, feed
mill `#8C9AB8`, fishery `#5B74E0`.

## Type

| Role | Font | Size / line | Notes |
| --- | --- | --- | --- |
| Display 1 | Ojuju 800 | 152 / 0.88 | Hero only, uppercase |
| Display 2 | Ojuju 800 | 96 / 0.92 | Section headlines |
| Display 3 | Ojuju 800 | 56 / 0.96 | Ledger names, sub-heads |
| Display 4 | Ojuju 800 | 32 / 1.05 | Small titles, numbers |
| Label | Acme 400 | 14 / 18, +0.1em | Uppercase section labels, buttons |
| Lead | Jost 400 | 22 / 1.5 | First paragraph of a section |
| Body | Jost 400 | 18 / 1.6 | Paragraphs |
| Small | Jost 400 | 15 / 1.5 | Notes, list details |
| Caption | Jost 400 | 13 / 1.4 | Photo captions |

Phone: Display 1 is 64, Display 2 is 48, Display 3 is 32. Body stays 16–18.

## Space and grid

- Steps: 4, 8, 12, 16, 24, 32, 48, 64, 96, 144.
- Desktop: 12 columns, 24 gutter, 56 page margin, sections 144 tall padding.
- Phone: 20 margin, sections 64 padding.
- Corners: 0 everywhere. The logo badge is the only rounded shape.
- Rules: 1px `--kraft` on cream, 1px cream at 20% on dark. Labels use 2px ink.

## Components

- **Badge.** The ARGANDU logomark, yellow on teal (or teal on yellow).
- **Button.** Primary: sun fill, field-900 text, Acme 18, 56 tall, square.
  Secondary: 2px outline in the section's text colour. Text link: Acme with a
  2px underline.
- **Section label.** Acme uppercase, sun on dark, field-700 on cream, with a
  32px bar before it.
- **Crate label.** The signature piece. An ink-bordered ticket: a black header
  "ARGANDU FARMS · CRATE", three cells (EGGS 30, GRADE, PACKED date) and a
  dashed footer "BAUCHI STATE · 100% HALAL". Hangs off photo edges.
- **Ledger row.** Number (Display 4), name (Display 3), one-line note, and a
  12px square in the division colour; full-width rules between rows. Used for
  divisions, steps and contact details.
- **Division chip.** Acme uppercase on the division colour, square.
- **Photo caption.** A 28px sun bar then caption text, set on the photo.
- **Fact.** A big Ojuju number over an Acme label.
