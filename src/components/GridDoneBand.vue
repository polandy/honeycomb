<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { GridDoneOffer } from '../logic/grid-done.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { doneText } from '../folders/folders-text.ts'
import { allDecidedText, doneNoteText, nextFolderText } from '../folders/grid-done-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** What the grid offers for its folder; null when it may not mark it. */
	offer: GridDoneOffer | null
	/** Whether the all-decided banner shows (FOLDERS-008.16). */
	prompt: boolean
}>()

const emit = defineEmits<{
	markDone: []
	notYet: []
	openNext: []
}>()
</script>

<template>
	<div
		v-if="props.prompt && props.offer !== null"
		data-done-prompt
		class="grid-done grid-done--prompt"
		role="status">
		<div class="grid-done__text">
			<strong>{{ allDecidedText(props.offer.total) }}</strong>
			<span class="grid-done__note">{{ t('honeycomb', 'Mark this folder done? It leaves the Suggested list. Reopen any time.') }}</span>
		</div>
		<div class="grid-done__actions">
			<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Not yet'))" @click="emit('notYet')">
				{{ t('honeycomb', 'Not yet') }}
			</NcButton>
			<NcButton variant="primary" v-bind="tip(t('honeycomb', 'Mark done'))" @click="emit('markDone')">
				<template #icon>
					<AppIcon name="check" />
				</template>
				{{ t('honeycomb', 'Mark done') }}
			</NcButton>
		</div>
	</div>
	<div
		v-else-if="props.offer?.state === 'done'"
		data-done-band
		class="grid-done">
		<div class="grid-done__text">
			<strong>{{ doneText(props.offer.row) }}</strong>
			<span class="grid-done__note">{{ doneNoteText(props.offer.undecided, props.offer.total) }}</span>
		</div>
		<template v-if="props.offer.next !== null">
			<div class="grid-done__next">
				<span class="grid-done__note">{{ t('honeycomb', 'Next open folder') }}</span>
				<strong>{{ nextFolderText(props.offer.next) }}</strong>
			</div>
			<NcButton
				variant="primary"
				:ariaLabel="t('honeycomb', 'Open next folder')"
				v-bind="tip(t('honeycomb', 'Open next folder'))"
				@click="emit('openNext')">
				<template #icon>
					<AppIcon name="move" />
				</template>
				<span class="grid-done__label">{{ t('honeycomb', 'Open next folder') }}</span>
			</NcButton>
		</template>
	</div>
</template>

<style scoped>
.grid-done {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(3 * var(--default-grid-baseline));
	margin: calc(3 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline)) 0;
	padding: calc(3 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-large);
	background: var(--color-main-background);
}

.grid-done--prompt {
	border-color: var(--color-primary-element);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
}

.grid-done__text {
	display: flex;
	flex: 1 1 240px;
	flex-direction: column;
	min-width: 0;
}

.grid-done__next {
	display: flex;
	flex-direction: column;
}

.grid-done__note {
	color: var(--color-text-maxcontrast);
}

.grid-done--prompt .grid-done__note {
	color: inherit;
}

.grid-done__actions {
	display: flex;
	gap: calc(2 * var(--default-grid-baseline));
}

/* On a phone the banner is a card at the bottom with 48 px buttons, and Open next folder keeps its icon. */
@media (max-width: 599px) {
	.grid-done--prompt {
		position: fixed;
		z-index: 1000;
		inset-inline: calc(2 * var(--default-grid-baseline));
		bottom: calc(4 * var(--default-grid-baseline));
		margin: 0;
		box-shadow: 0 -6px 24px rgba(0, 0, 0, .3);
	}

	.grid-done--prompt .grid-done__actions {
		width: 100%;
		--default-clickable-area: 48px;
	}

	.grid-done--prompt .grid-done__actions > * {
		flex: 1;
	}

	.grid-done__label {
		display: none;
	}
}
</style>
