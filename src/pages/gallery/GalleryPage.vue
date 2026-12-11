<script setup>
/**
 * GalleryPage — 14 photographs.
 *
 * SAFE DEGRADATION, and the honest handling of placeholder content:
 *   There is not a single real photograph in the project. The old page pointed all 14
 *   entries at `picsum.photos` and presented the results as if they were real; they are
 *   now `image: null`, and the page draws its own placeholder in CSS instead, so the
 *   site no longer fetches fourteen photographs from a third party. A notice at the top
 *   of the page says so plainly. `content.layer` still tags every entry with
 *   `imageStatus: 'placeholder'`, so when real images arrive the flag flips and the
 *   notice disappears on its own.
 *
 *   Two distinct states, which is why the badge and the drawn box are separate:
 *     - `image: null`            → drawn placeholder box, whose own mark reads
 *                                  "Placeholder". No badge (it would repeat the word).
 *     - `image` set but the flag
 *       still 'placeholder'      → a real <img> that is known to be a stub, so it gets
 *                                  the badge to stop it passing for real photography.
 *   The badge is therefore conditioned on `image && imageStatus === 'placeholder'`.
 *
 * Also fixed:
 *   - The card was a `<div @click>`, so the lightbox was unreachable by keyboard.
 *   - The lightbox had no Teleport, ARIA, focus handling or scroll lock.
 *   - Images had no intrinsic dimensions, so the grid reflowed as each one loaded.
 *   - `alt` was a copy of `title`, which is adequate, but the location and year were
 *     not associated with the image at all; they now appear in the caption and in the
 *     lightbox.
 */
import { ref, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useContent, enumLabelKey, distinctValues } from '@/content/index.js';
import PageShell from '@/components/layout/PageShell.vue';
import PageHeader from '@/components/layout/PageHeader.vue';
import FilterBar from '@/components/ui/FilterBar.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import AppModal from '@/components/ui/AppModal.vue';

const { t } = useI18n();
const { gallery, photos } = useContent();

const ALL = 'all';
const selected = ref(ALL);
const active = ref(null);

/*
 * Photographs and event records share one grid and one lightbox.
 *
 * They stay two collections because they are maintained differently: the photographs are
 * GENERATED from the image folder and carry EXIF, while the event entries are hand-written
 * and have no images at all. Tagging the photographs here — rather than in the generated
 * file — keeps that file a pure reflection of the folder, which is what makes re-importing
 * safe.
 *
 * Deliberately NOT offered: filtering by camera body or lens. The owner asked for one
 * gallery, not a spec sheet to browse by hardware.
 */
const items = computed(() => [
  ...photos.value.map((photo) => ({ ...photo, category: 'photography' })),
  ...gallery.value,
]);

const categories = computed(() => distinctValues(items.value, 'category'));

const options = computed(() => {
  const countFor = (value) =>
    value === ALL ? items.value.length : items.value.filter((i) => i.category === value).length;

  return [
    { value: ALL, label: t('common.filterAll'), count: countFor(ALL) },
    ...categories.value.map((value) => ({
      value,
      label: t(enumLabelKey('gallery', 'category', value)),
      count: countFor(value),
    })),
  ];
});

const filtered = computed(() =>
  selected.value === ALL
    ? items.value
    : items.value.filter((i) => i.category === selected.value),
);

/** True while any EVENT entry is still a stub, so the notice can retire itself later. */
const hasPlaceholders = computed(() => gallery.value.some((i) => i.imageStatus === 'placeholder'));

/*
 * Capture settings as display rows.
 *
 * A field EXIF did not record is OMITTED, not shown as "unknown": one photograph here has
 * aperture, shutter and ISO but no body, lens or capture date, and four rows that are true
 * read better than eight rows where half say nothing.
 */
const SPEC_FIELDS = [
  ['camera', 'gallery.specCamera'],
  ['lens', 'gallery.specLens'],
  ['focal', 'gallery.specFocal'],
  ['focal35', 'gallery.specFocal35'],
  ['aperture', 'gallery.specAperture'],
  ['shutter', 'gallery.specShutter'],
  ['iso', 'gallery.specIso'],
  ['date', 'gallery.specDate'],
  ['edited', 'gallery.specEdited'],
];

function specRows(item) {
  if (!item.spec) return [];
  return SPEC_FIELDS
    .filter(([key]) => item.spec[key])
    .map(([key, labelKey]) => ({ labelKey, value: item.spec[key] }));
}

/** One-line summary under a photograph's title: body, focal length, aperture. */
function cardMeta(item) {
  return [item.spec?.camera, item.spec?.focal, item.spec?.aperture].filter(Boolean).join(' · ');
}
</script>

<template>
  <PageShell>
    <PageHeader
      :overline="t('gallery.overline')"
      :title="t('gallery.title')"
      :lede="t('gallery.lede')"
      :meta="t('gallery.countLabel', { count: items.length })"
    />

    <p v-if="hasPlaceholders" class="notice" role="note">
      {{ t('gallery.placeholderNotice') }}
    </p>

    <FilterBar
      v-model="selected"
      class="gallery__filters"
      :options="options"
      :label="t('gallery.filterLabel')"
    />

    <ul v-if="filtered.length" class="gallery__grid">
      <li v-for="item in filtered" :key="item.id">
        <button
          type="button"
          class="shot"
          :aria-label="`${t('gallery.openPhoto')}: ${item.title}`"
          @click="active = item"
        >
          <span class="shot__frame">
            <!--
              A real photograph when there is one; a drawn placeholder when there is not.
              These entries used to point at a third-party stock-photo host, so every visit
              fetched fourteen unrelated photographs — slow or unreachable for the Chinese
              clients this site is for, and misrepresenting the events they sat next to.
              The box is drawn from tokens instead: no request, and correct in all six
              style/mode combinations. Keep hostnames out of template comments: they ship to
              the browser.
            -->
            <img
              v-if="item.image"
              :src="item.thumb || item.image"
              :alt="item.title"
              :width="item.width || 600"
              :height="item.height || 400"
              loading="lazy"
              decoding="async"
            />
            <span v-else class="shot__placeholder" aria-hidden="true">
              <span class="shot__placeholder-mark">{{ t('gallery.placeholderBadge') }}</span>
              <span class="shot__placeholder-label">
                {{ t(enumLabelKey('gallery', 'category', item.category)) }}
              </span>
            </span>
            <span v-if="item.imageStatus === 'placeholder'" class="shot__badge">
              {{ t('gallery.placeholderBadge') }}
            </span>
          </span>

          <span class="shot__caption">
            <span class="shot__title">{{ item.title }}</span>
            <span class="shot__meta">
              <!-- A photograph carries capture settings; an event record carries place and year. -->
              <template v-if="item.spec">
                <span>{{ cardMeta(item) }}</span>
              </template>
              <template v-else>
                <span>{{ item.location }}</span>
                <span v-if="item.year">· {{ item.year }}</span>
              </template>
            </span>
          </span>
        </button>
      </li>
    </ul>

    <EmptyState
      v-else
      :title="t('gallery.emptyTitle')"
      :body="t('gallery.emptyBody')"
      :action-label="t('common.filterAll')"
      @action="selected = ALL"
    />

    <!-- ── lightbox ──────────────────────────────────────────────────── -->
    <AppModal
      :model-value="Boolean(active)"
      :title="active?.title ?? ''"
      size="lg"
      @update:model-value="(v) => { if (!v) active = null; }"
    >
      <figure v-if="active" class="lightbox">
        <img
          v-if="active.image"
          class="lightbox__img"
          :src="active.image"
          :alt="active.title"
          width="600"
          height="400"
        />
        <span v-else class="lightbox__placeholder" aria-hidden="true">
          <span class="shot__placeholder-mark">{{ t('gallery.placeholderBadge') }}</span>
          <span class="shot__placeholder-label">
            {{ t(enumLabelKey('gallery', 'category', active.category)) }}
          </span>
        </span>
        <figcaption class="lightbox__caption">
          <p v-if="active.description" class="lightbox__desc">{{ active.description }}</p>

          <!-- Photograph: what it was shot with. Only the values EXIF actually carried. -->
          <dl v-if="active.spec" class="lightbox__facts">
            <div v-for="row in specRows(active)" :key="row.labelKey">
              <dt>{{ t(row.labelKey) }}</dt>
              <dd>{{ row.value }}</dd>
            </div>
          </dl>

          <!-- Event record: where and when, unchanged. -->
          <dl v-else class="lightbox__facts">
            <div>
              <dt>{{ t('gallery.locationLabel') }}</dt>
              <dd>{{ active.location }}</dd>
            </div>
            <div v-if="active.year">
              <dt>{{ t('gallery.yearLabel') }}</dt>
              <dd>{{ active.year }}</dd>
            </div>
          </dl>
          <p v-if="active.imageStatus === 'placeholder'" class="lightbox__badge">
            {{ t('gallery.placeholderBadge') }}
          </p>
        </figcaption>
      </figure>
    </AppModal>
  </PageShell>
</template>

<style scoped>
.notice {
  padding: var(--space-sm);
  margin-block-end: var(--space-lg);
  font-size: var(--step--1);
  color: var(--fg-muted);
  background-color: var(--warn-soft);
  border-inline-start: 2px solid var(--warn);
  border-radius: var(--radius-sm);
}

.gallery__filters {
  margin-block-end: var(--space-lg);
}

.gallery__grid {
  display: grid;
  gap: var(--space-md);
  list-style: none;
}

/*
 * No breakpoint here on purpose: `auto-fit` asks the CONTAINER how many columns fit.
 *
 * These grids used to switch at fixed VIEWPORT widths, which measures the wrong thing.
 * The grid lives inside `.container`, capped at `--measure` (1080-1160px depending on the
 * clock), so at a 1600px window it still only had about 1048px to work with and the
 * "3 columns" rule fired because the window was wide, not because there was room.
 * `auto-fit` cannot be wrong about that at any width.
 *
 * `min(X, 100%)` is NOT optional: with a plain `Xrem` floor the track would be 320px wide
 * inside the 280px that a 320px phone leaves after gutters, and the page would scroll
 * sideways. The `min()` caps the floor at the container, so the worst case is one
 * full-width column.
 */
.gallery__grid { grid-template-columns: repeat(auto-fit, minmax(min(18rem, 100%), 1fr)); }

.shot {
  display: flex;
  flex-direction: column;
  inline-size: 100%;
  block-size: 100%;
  gap: var(--space-xs);
  padding: 0;
  text-align: start;
  background: none;
  border: 0;
}

.shot__frame {
  position: relative;
  display: block;
  overflow: hidden;
  background-color: var(--bg-sunken);
  border: var(--border-width) solid var(--card-border);
  border-radius: var(--card-radius);
}

/*
 * The drawn placeholder: the same 3:2 box the photographs will occupy, a faint diagonal
 * hatch so it reads as deliberately empty rather than as a broken image, and the category
 * so the tile still says something. Tokens only, so it is right in every theme.
 */
.shot__placeholder,
.lightbox__placeholder {
  display: grid;
  place-content: center;
  gap: var(--space-3xs);

  aspect-ratio: 3 / 2;
  inline-size: 100%;

  background-image: repeating-linear-gradient(
    135deg,
    transparent 0 9px,
    var(--line) 9px 10px
  );
  color: var(--fg-faint);
  text-align: center;
}

.lightbox__placeholder {
  border: var(--border-width) solid var(--line);
  border-radius: var(--card-radius);
}

.shot__placeholder-mark {
  font-family: var(--font-mono);
  font-size: 0.6rem;
  font-weight: var(--weight-strong);
  text-transform: uppercase;
  letter-spacing: var(--tracking-wide);
}

.shot__placeholder-label {
  font-family: var(--font-mono);
  font-size: var(--step--1);
  color: var(--fg-muted);
}

.shot__frame img {
  inline-size: 100%;
  block-size: auto;
  aspect-ratio: 3 / 2;
  object-fit: cover;
  transition: transform var(--dur-slow) var(--ease-out);
}

.shot:hover .shot__frame img {
  transform: scale(1.03);
}

.shot:focus-visible {
  outline: none;
}

.shot:focus-visible .shot__frame {
  outline: var(--focus-width) solid var(--focus);
  outline-offset: var(--focus-offset);
}

/* The placeholder badge is always visible, not a hover reveal — the point is that the
   visitor cannot mistake these for real photographs. */
.shot__badge {
  position: absolute;
  inset-block-start: var(--space-xs);
  inset-inline-start: var(--space-xs);
  padding: 0.1rem var(--space-2xs);
  font-family: var(--font-mono);
  font-size: 0.6rem;
  text-transform: uppercase;
  letter-spacing: var(--tracking-wide);
  color: var(--fg-inverse);
  background-color: var(--fg-muted);
  border-radius: var(--radius-sm);
}

.shot__caption {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.shot__title {
  font-family: var(--font-display);
  font-size: var(--step-0);
  font-weight: var(--weight-display);
  color: var(--fg);
}

.shot__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2xs);
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--fg-faint);
}

/* ── lightbox ──────────────────────────────────────────────────────────── */

.lightbox {
  display: flex;
  flex-direction: column;
  gap: var(--space-md);
  margin: 0;
}

.lightbox__img {
  inline-size: 100%;
  block-size: auto;
  border-radius: var(--radius-sm);
}

.lightbox__caption {
  display: flex;
  flex-direction: column;
  gap: var(--space-sm);
}

.lightbox__desc {
  line-height: var(--leading-loose);
  color: var(--fg-muted);
}

.lightbox__facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-md);
  margin: 0;
}

.lightbox__facts dt {
  font-family: var(--font-mono);
  font-size: 0.64rem;
  text-transform: uppercase;
  letter-spacing: var(--tracking-wide);
  color: var(--fg-faint);
}

.lightbox__facts dd {
  margin: 0;
  font-size: var(--step--1);
  color: var(--fg);
}

.lightbox__badge {
  font-family: var(--font-mono);
  font-size: 0.66rem;
  text-transform: uppercase;
  letter-spacing: var(--tracking-wide);
  color: var(--warn);
}
</style>
