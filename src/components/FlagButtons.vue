<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Flag } from '../logic/decision.ts'

import AppIcon from './AppIcon.vue'
import { FLAG_ICONS, flagLabel } from '../cull/flag-icons.ts'
import { FLAG } from '../logic/decision.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	/** The flag, or undefined where a selection's flags differ. */
	flag: Flag | undefined
	disabled?: boolean
	/** Large buttons carry their label: a row of their own in portrait, the side edges and the bottom centre in landscape. */
	size?: 'small' | 'large'
	/** Whom the buttons decide, named in their labels: "Pick A" (SERIES-010.4). */
	subject?: string | undefined
}>(), { disabled: false, size: 'small', subject: undefined })

const emit = defineEmits<{ flag: [flag: Flag] }>()

defineSlots<{
	/** One more button after *Unflag*, such as the loupe's *Edit* (EDIT-004.1). */
	afterUnflag?: () => unknown
}>()

/** A button's accessible name, with the subject where there is one. */
const labelOf = (flag: Flag) => props.subject === undefined ? flagLabel(flag) : t('honeycomb', '{action} {subject}', { action: flagLabel(flag), subject: props.subject })

// One order everywhere, so a hand learns it once (GRID-003.15).
const FLAGS: readonly { flag: Flag, key: string }[] = [
	{ flag: 'picked', key: 'pick' },
	{ flag: 'unflagged', key: 'unflag' },
	{ flag: 'rejected', key: 'reject' },
]
</script>

<template>
	<div
		class="flag-buttons"
		:class="{ 'flag-buttons--large': props.size === 'large' }"
		role="group"
		:aria-label="t('honeycomb', 'Flag')">
		<template v-for="button in FLAGS" :key="button.flag">
			<button
				type="button"
				class="flag-buttons__button"
				:class="`flag-buttons__button--${button.flag}`"
				:disabled="props.disabled"
				:aria-pressed="props.flag === button.flag"
				:aria-label="labelOf(button.flag)"
				v-bind="tip(labelOf(button.flag), keyCap(button.key), true)"
				@click="emit('flag', button.flag)">
				<AppIcon :name="FLAG_ICONS[button.flag]" />
				<span class="flag-buttons__label" :class="{ 'flag-buttons__label--wide': props.size !== 'large' }">{{ flagLabel(button.flag) }}</span>
			</button>
			<div v-if="button.flag === FLAG.UNFLAGGED && $slots.afterUnflag" class="flag-buttons__extra">
				<slot name="afterUnflag" />
			</div>
		</template>
	</div>
</template>

<style scoped>
.flag-buttons {
	display: flex;
	gap: 2px;
}

.flag-buttons__button {
	display: flex;
	align-items: center;
	justify-content: center;
	min-width: 34px;
	min-height: 34px;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element);
	background: var(--color-main-background);
	color: var(--color-main-text);
	cursor: pointer;
}

.flag-buttons__label--wide {
	display: none;
	margin-inline-start: 6px;
	font-size: 13px;
	white-space: nowrap;
}

@media (min-width: 1200px) {
	.flag-buttons__label--wide {
		display: inline;
	}

	.flag-buttons__button {
		padding: 0 10px;
	}
}

/* Pick is green and Reject red before they are pressed, Unflag stays neutral; the icon's shape says it too. */
.flag-buttons__button--picked {
	border-color: var(--honeycomb-pick-fill);
	color: var(--color-success-text, var(--honeycomb-pick-fill));
}

.flag-buttons__button--rejected {
	border-color: var(--honeycomb-reject-fill);
	color: var(--color-error-text, var(--honeycomb-reject-fill));
}

.flag-buttons__button--picked[aria-pressed='true'] {
	border-color: var(--honeycomb-pick-fill);
	background: var(--honeycomb-pick-fill);
	color: #fff;
}

.flag-buttons__button--rejected[aria-pressed='true'] {
	border-color: var(--honeycomb-reject-fill);
	background: var(--honeycomb-reject-fill);
	color: #fff;
}

.flag-buttons__button--unflagged[aria-pressed='true'] {
	border-color: var(--honeycomb-unflag-fill);
	background: var(--honeycomb-unflag-fill);
	color: #fff;
}

.flag-buttons__button:disabled {
	cursor: default;
	opacity: .5;
}

@media (pointer: coarse) {
	.flag-buttons__button {
		min-width: 44px;
		min-height: 44px;
	}
}

.flag-buttons--large {
	gap: calc(2.5 * var(--default-grid-baseline));
}

.flag-buttons--large .flag-buttons__extra {
	flex: 1;
	min-height: 56px;
	/* The margin Nextcloud gives the buttons beside it. */
	margin: 3px;
}

/* A narrow phone shows only the glyph there and leaves the room to the words of the flags (EDIT-004.1). */
@media (max-width: 399px) {
	.flag-buttons--large .flag-buttons__extra {
		flex: none;
		width: 44px;
	}
}

.flag-buttons--large .flag-buttons__button {
	flex: 1;
	gap: calc(2 * var(--default-grid-baseline));
	min-height: 56px;
	font-size: 16px;
	font-weight: bold;
}

@media (orientation: landscape) {
	.flag-buttons--large {
		position: absolute;
		inset: 0 var(--photo-loupe-panel, 0px) 0 0;
		display: grid;
		grid-template-columns: var(--flag-buttons-rail) 1fr auto 1fr var(--flag-buttons-rail);
		grid-template-rows: 1fr auto 1fr;
		gap: 0;
		pointer-events: none;
		--flag-buttons-rail: 96px;
	}

	.flag-buttons--large .flag-buttons__button {
		flex-direction: column;
		width: calc(var(--flag-buttons-rail) - 12px);
		height: clamp(120px, 36vh, 240px);
		margin: 0 6px;
		font-size: 14px;
		pointer-events: auto;
	}

	.flag-buttons--large .flag-buttons__button--picked {
		grid-area: 2 / 1;
	}

	.flag-buttons--large .flag-buttons__button--rejected {
		grid-area: 2 / 5;
	}

	.flag-buttons--large .flag-buttons__button--unflagged,
	.flag-buttons--large .flag-buttons__extra {
		grid-row: 3;
		align-self: end;
		width: auto;
		height: 56px;
		min-height: 0;
		margin: 0 6px calc(var(--photo-loupe-row, 56px) + var(--photo-loupe-filmstrip, 0px) + 2 * var(--default-grid-baseline));
		pointer-events: auto;
	}

	/* Beside Unflag, which stays in the middle whether or not the photo has it. */
	.flag-buttons--large .flag-buttons__extra {
		grid-column: 4;
		justify-self: start;
	}

	.flag-buttons--large .flag-buttons__button--unflagged {
		grid-column: 3;
		flex-direction: row;
		padding: 0 calc(4 * var(--default-grid-baseline));
	}
}

@media (orientation: landscape) and (pointer: fine) {
	.flag-buttons--large .flag-buttons__button {
		height: clamp(88px, 20vh, 140px);
		font-size: 13px;
	}

	.flag-buttons--large .flag-buttons__button--unflagged,
	.flag-buttons--large .flag-buttons__extra {
		height: 44px;
	}
}
</style>
