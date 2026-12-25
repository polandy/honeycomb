<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Flag } from '../logic/decision.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import { computed } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import FlagMark from './FlagMark.vue'
import PathText from './PathText.vue'
import SmallPicture from './SmallPicture.vue'
import { FLAG_ICONS, FLAG_KEYS, flagLabel } from '../cull/flag-icons.ts'
import { FLAG } from '../logic/decision.ts'
import { toggledFlag } from '../logic/lookalike-flags.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	name: string
	folder: string
	/** How close it is and when, in words, or *This photo* for the shown one. */
	line: string
	/** Its marks in words: *Series*, a lock, a done folder. */
	marks: readonly string[]
	preview: string
	/** The photo and its edit, null for an unedited one. */
	thumb?: { readonly picture: Picture<SourceEntry>, readonly edit: EditWrite | null } | null
	/** Its flag, with *Pick* and *Reject*; null for a card that is not flagged here, the shown photo's or a locked one (LOUPE-005.13). */
	flag: Flag | null
	/** Whether the flag buttons wait, while the flags are read. */
	disabled: boolean
	/** The buttons' tabindex: the card's, so only the Tab stop's card reaches them. */
	buttonTabindex: number
}>(), { thumb: null })

const emit = defineEmits<{
	/** The flag a button sets: the pressed one, unflagged when it was set. */
	flag: [flag: Flag]
}>()

/** The flag in words, for the card and its name. */
const flagWord = computed(() => {
	if (props.flag === FLAG.PICKED) {
		return t('honeycomb', 'Picked')
	}
	return props.flag === FLAG.REJECTED ? t('honeycomb', 'Rejected') : ''
})
/** The card's name: everything it shows, in words (LOUPE-005.9). */
const label = computed(() => [props.name, props.folder, props.line, ...props.marks, flagWord.value].filter((part) => part !== '').join(', '))
/** The two toggles: *Pick* and *Reject*, with the glossary's flag icons. */
const TOGGLES = [FLAG.PICKED, FLAG.REJECTED] as const
/** The key of a toggle, on the Tab stop's card only, as the flag keys act on that one (LOUPE-005.13). */
const capOf = (toggle: Flag) => (props.buttonTabindex === 0 ? keyCap(FLAG_KEYS[toggle]) : undefined)
/** The flag the card's mark shows, none while unflagged. */
const marked = computed(() => (props.flag === FLAG.PICKED || props.flag === FLAG.REJECTED ? props.flag : null))
</script>

<template>
	<li class="lookalike-card" :aria-label="label">
		<SmallPicture
			class="lookalike-card__photo"
			loading="lazy"
			:src="props.preview"
			:thumb="props.thumb"
			contain />
		<span class="lookalike-card__name">{{ props.name }}</span>
		<PathText class="lookalike-card__folder" :path="props.folder" />
		<span class="lookalike-card__line">{{ props.line }}</span>
		<span v-if="props.marks.length > 0" class="lookalike-card__marks">
			<span v-for="mark in props.marks" :key="mark" class="lookalike-card__mark">{{ mark }}</span>
		</span>
		<span v-if="props.flag !== null" class="lookalike-card__flag" :data-flag="props.flag">
			<FlagMark v-if="marked !== null" :flag="marked" />
			{{ flagWord }}
		</span>
		<span v-if="props.flag !== null" class="lookalike-card__flags">
			<NcButton
				v-for="toggle in TOGGLES"
				:key="toggle"
				variant="secondary"
				:tabindex="props.buttonTabindex"
				v-bind="blockedTip(flagLabel(toggle), props.disabled ? t('honeycomb', 'Still loading') : null, capOf(toggle), true)"
				:pressed="props.flag === toggle"
				@update:pressed="emit('flag', toggledFlag(props.flag ?? FLAG.UNFLAGGED, toggle))">
				<template #icon>
					<AppIcon :name="FLAG_ICONS[toggle]" />
				</template>
				{{ flagLabel(toggle) }}
			</NcButton>
		</span>
	</li>
</template>

<style scoped>
/* The look of the series compare's card (SeriesCompareCard), read only. */
.lookalike-card {
	display: flex;
	flex-direction: column;
	gap: 2px;
	min-width: 0;
	padding: 4px;
	border: 2px solid transparent;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	list-style: none;
	overflow-wrap: anywhere;
}

.lookalike-card:focus-visible {
	border-color: var(--color-primary-element);
	outline: none;
}

.lookalike-card__photo {
	display: block;
	width: 100%;
	aspect-ratio: 3 / 2;
	object-fit: contain;
	border-radius: var(--border-radius-element);
}

.lookalike-card__name {
	font-weight: bold;
}

.lookalike-card__folder,
.lookalike-card__line {
	color: var(--color-text-maxcontrast);
}

/* The flag line keeps its room while unflagged, so no button moves after a flag (design concept §5.5). */
.lookalike-card__flag {
	display: flex;
	align-items: center;
	gap: 4px;
	min-height: 24px;
	font-weight: bold;
}

.lookalike-card__flags {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.lookalike-card__marks {
	display: flex;
	flex-wrap: wrap;
	gap: 4px;
}

.lookalike-card__mark {
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-dark);
	border-radius: var(--border-radius-pill);
}
</style>
