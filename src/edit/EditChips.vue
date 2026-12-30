<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { computed, watch } from 'vue'
import EditGlyph from './EditGlyph.vue'
import { FOREIGN_STATE, foreignState } from '../logic/edit/foreign.ts'
import { isListingPicture } from '../logic/listing.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tapTip } from '../shared/tooltip-flow.ts'
import { useEditContext } from './edit-context.ts'

const props = defineProps<{
	picture: Picture<SourceEntry>
	/** Where it stands, if not in the loupe's title row: Edit's title row, the info sheet or *What is saved*. */
	edit?: boolean
	lines?: boolean
	saved?: boolean
}>()

const context = useEditContext()

const foreign = computed(() => context?.edits.foreignOf(props.picture) ?? [])
const isElsewhere = computed(() => foreignState({ foreign: foreign.value }) === FOREIGN_STATE.ELSEWHERE)
const isEdited = computed(() => context?.edits.isEdited(props.picture) ?? false)
/** *Edit* shows no *Edited* chip: the open edit is one. */
const namesEdit = computed(() => !props.edit && isEdited.value)
const note = () => t('honeycomb', 'Some settings from another program are not shown here.')

watch(() => props.picture, (picture) => {
	if (context !== null && isListingPicture(picture)) {
		fireAndLog(context.edits.load(picture), 'read the edit of a named photo')
	}
}, { immediate: true })
</script>

<template>
	<template v-if="props.lines">
		<p v-if="isEdited" class="edit-note">
			{{ t('honeycomb', 'Other programs may show this photo without the edit.') }}
		</p>
		<p v-if="isElsewhere" class="edit-note">
			{{ note() }}
		</p>
	</template>
	<template v-else-if="props.saved">
		<template v-if="isElsewhere">
			<h3 class="edit-kept__title">
				{{ t('honeycomb', 'Kept as they are') }}
			</h3>
			<ul class="edit-kept">
				<li v-for="name in foreign" :key="name">
					{{ name }}
				</li>
			</ul>
			<p class="edit-note">
				{{ note() }}
			</p>
		</template>
	</template>
	<span v-else-if="isElsewhere || namesEdit" class="edit-chips" :class="{ 'edit-chips--edit': props.edit }">
		<span v-if="namesEdit" class="edit-chip">
			<EditGlyph name="sliders" />
			<span class="edit-chip__word">{{ t('honeycomb', 'Edited') }}</span>
		</span>
		<span
			v-if="isElsewhere"
			class="edit-chip edit-chip--elsewhere"
			tabindex="0"
			v-bind="tapTip(note())">
			<EditGlyph name="code" />
			<span class="edit-chip__word">{{ t('honeycomb', 'Edited elsewhere') }}</span>
		</span>
	</span>
</template>

<style scoped>
.edit-chips {
	display: flex;
	flex: none;
	align-items: center;
	gap: var(--default-grid-baseline);
}

.edit-chip {
	display: flex;
	align-items: center;
	justify-content: center;
	gap: var(--default-grid-baseline);
	padding: 1px calc(var(--default-grid-baseline) * 2);
	border-radius: var(--border-radius-pill);
	background: var(--color-primary-element-light);
	color: var(--color-primary-element-light-text);
	font-size: var(--font-size-small, 13px);
	white-space: nowrap;
}

.edit-chip .edit-glyph {
	width: 16px;
	height: 16px;
}

/* The one chip with a tooltip is a target of its own. */
@media (pointer: coarse) {
	.edit-chip--elsewhere {
		min-width: var(--default-clickable-area);
		padding-inline: 0;
		min-height: var(--default-clickable-area);
	}
}

/* Edit's narrow title row, and a phone's, show the glyph; the word stays the accessible name. The loupe's row measures (LOUPE-001.51). */
@container (max-width: 1100px) {
	.edit-chips--edit .edit-chip__word {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
}

@media (max-width: 520px) {
	/* The glyph alone, so both chips fit beside a series chip at 412 px. */
	.edit-chips:not(.edit-chips--edit) .edit-chip:not(.edit-chip--elsewhere) {
		padding-inline: 2px;
	}

	.edit-chip__word {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
}

.edit-kept__title {
	margin: calc(var(--default-grid-baseline) * 4) 0 var(--default-grid-baseline);
	font-size: var(--font-size-small, 13px);
	color: var(--color-text-maxcontrast);
}

.edit-kept {
	margin: 0;
	padding: 0;
	font-family: var(--font-face-monospace, monospace);
	font-size: var(--font-size-small, 13px);
	list-style: none;
	overflow-wrap: anywhere;
}

.edit-note {
	margin: 0;
	font-size: var(--font-size-small, 13px);
	color: var(--color-text-maxcontrast);
}
</style>
