<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import { ref } from 'vue'
import NcPopover from '@nextcloud/vue/components/NcPopover'
import StarRating from './StarRating.vue'
import { formatNumber, t } from '../shared/l10n.ts'

const props = withDefaults(defineProps<{
	/** The rating, or undefined where a selection's ratings differ. */
	rating: number | undefined
	/** Why the rating cannot be set; null when it can (APP-002.14). */
	blocked?: string | null
}>(), { blocked: null })

const emit = defineEmits<{ rate: [rating: number] }>()

const shown = ref(false)

/** Rates and closes, so one tap picks the stars. */
function rate(value: number) {
	shown.value = false
	emit('rate', value)
}
</script>

<template>
	<NcPopover v-model:shown="shown" placement="top">
		<template #trigger>
			<button
				type="button"
				class="rating-button"
				:aria-expanded="shown"
				:aria-label="props.rating === undefined ? t('honeycomb', 'Rating') : t('honeycomb', 'Rating: {count}', { count: formatNumber(props.rating) })"
				v-bind="blockedTip(t('honeycomb', 'Rating'), props.blocked, undefined, true)">
				{{ props.rating === undefined || props.rating === 0 ? '★' : `${formatNumber(props.rating)}★` }}
			</button>
		</template>
		<div class="rating-button__stars">
			<StarRating :rating="props.rating" @rate="rate" />
		</div>
	</NcPopover>
</template>

<style scoped>
.rating-button {
	min-width: 34px;
	min-height: 34px;
	padding: 0 6px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.rating-button:disabled {
	cursor: default;
	opacity: .5;
}

.rating-button__stars {
	padding: calc(2 * var(--default-grid-baseline));
}

@media (pointer: coarse) {
	.rating-button {
		min-width: 44px;
		min-height: 44px;
	}
}
</style>
