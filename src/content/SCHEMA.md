# Content layer schema — contract

Every content module in `src/content/` obeys these rules. **Do not change this file
without updating the resolver in `resolve.js`.**

## The one rule

Split every entity into two halves:

| half | where | examples |
|---|---|---|
| **structure** — locale-neutral, machine-usable | top level of the object | `id`, `status`, `progress`, `tech`, `date`, `category`, `url`, `usage`, `tier`, `imageStatus` |
| **copy** — human-visible, translatable | inside `i18n.<locale>` | `title`, `description`, `excerpt`, `full`, `role`, `context`, `location`, `includes[]`, `evidence[]` |

Never put a user-visible sentence at the top level. Never put a number/date/enum inside `i18n`.

### Documented exception: proper nouns stay at the top level

`name` (a person, an organisation, a technology, a language) stays at the **top level**, even
though it is human-visible. Two reasons:

1. It is an identity, not prose — it is what you look an entity up by, and it must stay
   stable when the locale changes.
2. Translating it is often wrong (you do not translate `Vue.js` or `Python`), and where it
   *is* transliterated (`Dr. Peter Schütz` → `彼得·舒茨`) a future `i18n.<locale>.name`
   overrides the top-level value through the normal per-field merge — no schema change needed.

So: `name` at the top level, and `i18n.<locale>.name` only when a locale genuinely
transliterates it. This is the *only* sanctioned exception.

## `i18n` shape

```js
i18n: {
  en: { title: '…', description: '…' },   // REQUIRED — `en` is the fallback for every locale
  zh: { title: '…', description: '…' },   // REQUIRED for shipped content — see below
}
```

`en` must always be present and complete. Missing locales fall back to `en` at runtime,
so a half-finished translation file is never fatal.

### Bilingual policy (decided 2026-09)

The site is **bilingual by design, not by translation**. The Chinese is written for the
Chinese client deciding whether to make contact; the English for the international one.
Same facts and same promises, but not mechanically parallel sentences — which is why the
two are not literal translations of each other.

The rule the checker enforces is mechanical, not stylistic:

> If `i18n.en` has a key, `i18n.zh` must have the **same key, in the same position**, and
> vice versa. Arrays must have the same length.

`verify-content.mjs` asserts this for every collection. It exists because the failure mode
is silent: a missing `zh` field does not error, it quietly renders the English sentence to
a Chinese visitor, and nobody notices. Do not "fix" the checker by relaxing it.

Two consequences worth knowing:

- **Copy must not live at the top level.** `skills[].evidence[]` used to, and the result
  was that the one part of the skills page a Chinese visitor most needs to read — the
  checkable facts — could not be translated at all. It now lives in `i18n.<locale>.evidence`.
  `pick()` spreads it back onto the flat object, so consumers are unaffected.
- **Skills are the one place `i18n.<locale>.name` is used in bulk.** `English` → `英语`,
  `Mandarin Chinese` → `普通话`, `NAS & Home Server Setup` → keep the English name. Use it
  where the name is genuinely translated; leave it out where the name is a technology.

### Quotations are not translatable copy

`testimonials[].excerpt` and `.full` are **real words written by real people**. Their
Chinese versions are prefixed with `（译文）` so the visitor can see they are a translation
of an original English statement. Publishing a Chinese translation of a quotation without
saying so would misrepresent the person who wrote it. Any future quoted material follows
the same rule.

## Nested translatable objects

If a child object has copy of its own (e.g. a project stage), give that child its own `i18n`
and keep the child's structural fields beside it. The resolver recurses automatically into
`stages` only.

```js
{
  id: 'concept',
  completed: true,
  i18n: { en: { name: 'Concept & Branding', description: 'Defining brand identity…' } },
}
```

## Enums (use these exact strings)

| field | allowed values |
|---|---|
| `projects[].status` | `'in-progress'` \| `'paused'` \| `'completed'` |
| `timeline[].category` | `'career'` \| `'personal'` \| `'education'` \| `'hobby'` |
| `skills[].category` | `'programming'` \| `'language'` \| `'other'` |
| `skills[].usage` | `'professional'` \| `'working'` \| `'learning'` — HOW it is used, not how skilled he is |
| `gallery[].category` | `'events'` \| `'sports'` \| `'volunteer'` \| `'campus'` \| `'travel'` |
| `posts[].category` | `'tech'` \| `'language'` \| `'culture'` \| `'life'` |
| `services[].domain` | `'language'` \| `'trade'` \| `'tech'` — a **filter facet**, not a ranking |
| `awards[].kind` | `'exam'` \| `'competition'` \| `'certificate'` \| `'sport'` |

Enum values are **lowercase kebab-case** and are also the i18n lookup key
(`projects.status.in-progress`, `skills.category.language`, …). Never store a
display-string enum (the old `'Programming Language'` / `'In Progress'` strings are banned).

## Dates

`date` is an ISO-prefixed string at **whatever precision is known**, so plain
lexicographic sort is also chronological sort:

`'2002-03-22'` > `'2024-06'` > `'2024'` — all valid.

If there is genuinely no date, use `date: null` and set `datePrecision: 'none'`,
then supply the human-readable stand-in as **translatable** copy:
`i18n.en.dateLabel: 'The Time for Learning to Speak'`.

`datePrecision` ∈ `'day' | 'month' | 'year' | 'none'`.

## Empty values

Use `null`, never `''` and never `'#'`. An empty string is treated as "absent" by the
resolver and by the UI's safe-degradation rules.

## IDs

- `projects`, `skills`, `gallery`, `posts`, `testimonials`: `id` is a **number**, unique.
- `timeline`: `id` is a **stable kebab-case slug string** (e.g. `'born-wenzhou'`), unique.
  The old file had 40 entries sharing only 30 numeric ids — do not reproduce that.

## Files

| file | export | notes |
|---|---|---|
| `projects.js` | `projects` | 25 entries. `tech` is a **string array**, not a comma string. `tier` ∈ `'featured'` \| `'listed'` \| `'archived'`. |
| `timeline.js` | `timeline` | 50 entries. Ordered **newest first**. |
| `skills.js` | `skills` | 21 entries. `evidence[]` lives inside `i18n.<locale>` and holds checkable facts; `usage` replaced a self-rated `level` percentage. |
| `gallery.js` | `gallery` | 14 entries. Event records; none has an image yet, so each renders the drawn placeholder. |
| `photos.js` | `photos` | 32 entries, **generated** — never edit by hand. `npm run photos` rebuilds it from `待添加内容/`. `spec.*` fields are nullable independently; readers omit an absent row instead of printing an unknown. |
| `testimonials.js` | `testimonials` | 5 entries. Quotations — see the `（译文）` rule above. |
| `posts.js` | `posts` | 3 entries. |
| `profile.js` | `profile` | site identity, positioning, contact, socials. Objects, not arrays. |
| `awards.js` | `awards` | 15 entries. `result: null` means the CV states no outcome — see the TODO list at the foot of that file. |
| `services.js` | `services` | 9 entries. What can be *hired*, as opposed to what has been *built*. `order` is a curated render order; `includes` is an array of strings inside `i18n.<locale>`. |
| `audiences.js` | `audiences` | 4 identities plus the `all` option. Drives the visitor-identity control and the CV variant mapping. |
| `links.js` | `links` | The footer's outgoing links. `name` is a proper noun at the top level; `url` must be a real absolute `http(s)` address, asserted by `verify-content` — a control with no destination is a defect here, not a placeholder. `order` is curated. |

### `photos.js` is generated, and generated means disposable

`scripts/import-photos.mjs` reads the images in `待添加内容/`, extracts capture metadata
with a pure-JS EXIF reader (`scripts/lib/exif.mjs` — deliberately NOT `mdls`, which reads
Spotlight and routinely returns nothing for a file dragged in moments ago), writes two
web-sized JPEGs per photograph into `public/photos/`, and rewrites this file. Re-running it
deletes every generated file in that folder it no longer references.

Three consequences:

- a manual edit to `photos.js` is lost on the next import;
- `title` is the **edit date plus a per-day sequence**, because a title is the owner's words
  and the importer must not invent one — `spec` is the substance of each entry. The edit
  date is the file's modification time (what Finder calls "Date Modified"), NOT the EXIF
  `DateTime` tag: that tag is specified as a modification time but cameras write the capture
  time into it, and it matched the capture timestamp on 28 of these 32 files. Being a
  filesystem property, it changes if the folder is copied;
- `spec` is nullable FIELD BY FIELD. One photograph here carries aperture, shutter and ISO
  but no body, lens or capture date, so every reader omits an absent row rather than
  rendering an empty cell or a placeholder character.

Filtering by camera body or lens is deliberately NOT offered, on the owner's instruction.
`category` is tagged `'photography'` in the page, not in the generated file, so the file
stays a pure reflection of the folder.

### Field additions beyond the original contract

- `gallery[].imageStatus` ∈ `'placeholder'` \| `'real'` — `image` is `null` on all 14
  entries: the gallery fetches nothing from a third-party image host and the page draws its
  own placeholder. The value stays `'placeholder'` per entry so that one flag flips to
  `'real'` when a real photograph arrives; it is a statement about the entry, not something
  derived from `image`.

## Known limitations (deliberate, not oversights)

- **`gallery[].year` is a display string, not a sortable date.** Some values are ranges
  (`'2020–2024'`, en dash U+2013), so string comparison is meaningless. Values were kept
  verbatim during migration. If the UI ever needs to sort or filter gallery by time, add a
  separate ISO field plus `datePrecision` per the Dates section — do not parse `year`.
- **`posts[].excerpt` duplicates the first sentence of `content`.** Preserved verbatim from
  the source; de-duplicating is a content decision, not a migration one.
- **`profile.socials` keeps 7 entries with `url: null`.** These are accounts with no public
  URL. The UI must render them as non-interactive (safe degradation), never as `'#'` links.
- **`testimonials[].name` / `skills[].name` are proper nouns at the top level** — see the
  documented exception above.

### Field additions beyond the original contract (continued)

- `services[].billing` states the UNIT a service is charged in, inside `i18n.<locale>`.
  It never carries a figure or a commercial term. Two rules apply to it, and
  `verify-content` enforces only the first because the second is a judgement: it must be
  present in every locale like any other copy, and it must AGREE with every other surface
  that states a billing basis. There are three such surfaces, and changing one is changing
  all three:

  1. `services[].billing` itself — the unit printed on the service card.
  2. `locale.services.pricingBody` — the "how I work" panel on /services.
  3. `locale.quote.noNumbers` — the no-price-list paragraph on /contact.

  `verify-content` can only assert that `billing` exists in every locale; it cannot tell
  whether a sentence in a locale file agrees with it, so re-reading all three by hand is the
  check. They have contradicted each other twice already: hourly advisory against a monthly
  retainer, and "commission on completed orders" against `cross-border-trade`'s fixed price
  per project. The second one went unnoticed because the rule above named only surface 2 —
  the false clause was on surface 3. Trade sourcing was never commission-based; the clause
  was removed from all six locales.

  One deliberate exception to "no rates": /tutoring publishes a full rate card by explicit
  decision, because teaching is sold in comparable hourly units with no scope left to
  discover. This rule governs the nine service cards, not the site as a whole — which is
  also why `quote.noNumbers` says "no price list HERE" rather than "no price list".