<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Side } from '../logic/compare-pair.ts'
import type { Decision, Flag } from '../logic/decision.ts'
import type { ListingEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { NextCandidate } from '../series/compare-two.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import FileKindChip from './FileKindChip.vue'
import FlagButtons from './FlagButtons.vue'
import { fileKind } from '../logic/pair-badge.ts'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	pictures: readonly [Picture<ListingEntry>, Picture<ListingEntry>]
	decisionOf: (picture: Picture<ListingEntry>) => Decision
	active: Side
	/** Each side's note, e.g. "Sharper +12 %", or null. */
	notes: readonly (string | null)[]
	winnerOn: boolean
	next: NextCandidate | null
	canUndo: boolean
	/** Shows no flag buttons, next candidate or undo. */
	viewOnly?: boolean
}>()

const emit = defineEmits<{
	decide: [side: Side, flag: Flag]
	swap: []
	nextCandidate: []
	undo: []
}>()

const LETTERS = ['A', 'B'] as const
const SIDES: readonly Side[] = [0, 1]
</script>

<template>
	<div class="compare-two__decide">
		<div class="compare-two__captions">
			<div
				v-for="side in SIDES"
				:key="side"
				class="compare-two__caption"
				:class="{ 'compare-two__caption--active': props.active === side }">
				<span class="compare-two__name">{{ LETTERS[side] }} · {{ props.pictures[side].baseName }}</span>
				<FileKindChip :kind="fileKind(props.pictures[side], props.decisionOf(props.pictures[side]).keepRaw)" labelled />
				<span v-if="props.notes[side] !== null" class="compare-two__note">{{ props.notes[side] }}</span>
				<FlagButtons
					v-if="!props.viewOnly"
					:flag="props.decisionOf(props.pictures[side]).flag"
					:subject="LETTERS[side]"
					@flag="emit('decide', side, $event)" />
			</div>
		</div>
		<div class="compare-two__actions">
			<NcButton variant="secondary" v-bind="tip(t('honeycomb', 'Swap sides'), 'S')" @click="emit('swap')">
				{{ t('honeycomb', 'Swap') }}
			</NcButton>
			<template v-if="props.winnerOn || props.next !== null">
				<span class="compare-two__next">{{ props.next === null ? t('honeycomb', 'No candidate left') : t('honeycomb', 'Next candidate: {name} · {left} left', { name: props.next.name, left: props.next.left }) }}</span>
				<NcButton variant="secondary" v-bind="blockedTip(t('honeycomb', 'Next candidate'), props.next === null ? t('honeycomb', 'No candidate left') : null, 'N', true)" @click="emit('nextCandidate')">
					{{ t('honeycomb', 'Next candidate') }}
				</NcButton>
			</template>
			<NcButton
				v-if="!props.viewOnly"
				variant="secondary"
				v-bind="blockedTip(t('honeycomb', 'Undo'), props.canUndo ? null : t('honeycomb', 'Nothing to undo'), keyCap('undo'), true)"
				@click="emit('undo')">
				{{ t('honeycomb', 'Undo') }}
			</NcButton>
		</div>
	</div>
</template>

<style scoped>
.compare-two__decide {
	display: flex;
	flex-shrink: 0;
	flex-direction: column;
	gap: 4px;
}

.compare-two__actions {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
}

.compare-two__captions {
	display: grid;
	grid-template-columns: 1fr 1fr;
	gap: 4px 8px;
}

@media (max-width: 559px) {
	.compare-two__captions {
		grid-template-columns: 1fr;
	}
}

.compare-two__caption {
	display: flex;
	flex-wrap: wrap;
	gap: 8px;
	align-items: center;
	min-width: 0;
}

.compare-two__caption--active .compare-two__name {
	font-weight: bold;
}

.compare-two__note {
	padding: 0 6px;
	border-radius: var(--border-radius-element);
	background: var(--color-primary-element);
	color: var(--color-primary-element-text);
	font-weight: bold;
}

.compare-two__next {
	color: var(--color-text-maxcontrast);
}
</style>
