# Visual system: the bar and what it rules out

Mohamed, Dec 3: every surface (landing page, hero, design, UI, UX) has to sit at the level of the reference plates,
with no overstuffing of words, logos or tech talk, and no "AI design" look. He also pasted an outside checklist of the
tells that make a site look AI-designed and asked for it to be used as guidance. This file records the bar, the tells
it rules out, and where our own screens currently break it.

## The tells to avoid

- A generic type system (Inter or Roboto alone, one weight, everything at the same size).
- Purple-blue or cyan gradients, glowing orbs, blurred blobs behind the content.
- Everything boxed in the same rounded card, at the same corner radius, with the same padding.
- Identical pill buttons repeated for every action, all the same weight.
- Uniform spacing everywhere, so nothing is emphasised and nothing is quiet.
- Buzzwords and marketing paragraphs where a label would do.
- Decoration that carries no information.

## What to do instead

- A distinct type system: one text face with a real size and weight scale, and a narrower display face for numbers and
  headings. Numbers tabular, so a column of measurements lines up.
- One restrained accent colour, used for the one thing that matters on each screen. Clinical neutrals everywhere else.
- Some asymmetry: the photograph is the subject, the text is a margin note beside it, not a centred stack.
- Real clinical imagery and real screenshots of the engine's own output. No stock photography, no abstract art.
- Functional visuals only: a line exists because it measures something.
- Density where the clinician needs density (a measurement table), air where the patient needs air (the design view).

## Where our screens break it today

- `.lu-btn` is a cyan-to-purple gradient (`linear-gradient(135deg, #0891b2, #7c3aed)` in index.css), and it is on
  nearly every primary button in the app: the exact gradient the checklist names.
- Almost every block is `rounded-2xl` with `p-5`, so the capture screen is a stack of identical cards.
- Spacing is uniform between sections, so the design (the thing the user came for) is not visually the loudest thing.
- The landing hero (components/Hero.tsx) is an abstract smile with a marketing sentence above the fold, and no
  screenshot of the engine's own output.
- The type system is Inter for text and Outfit for headings, with proportional figures: a mm column does not align.

## Order of work

1. Type system and accent: one accent, one display face for numbers and headings, tabular figures.
2. Landing page and hero: the engine's own output as the hero image, one sentence, one action.
3. Step screens: the design view becomes the loudest element; the check card becomes a quiet status line.
4. Remove decoration that carries no information (badges, duplicate labels, gradient fills).
