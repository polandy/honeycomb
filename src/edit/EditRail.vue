<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CopyEntry } from './copy-entries.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from '../components/AppIcon.vue'
import CompareButtons from './CompareButtons.vue'
import EditGlyph from './EditGlyph.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { cropToolText, resetText, whatIsSavedText } from './edit-text.ts'
import { exportText, exportTip } from './export-text.ts'

const props = defineProps<{
	/** Why nothing can change now, null while it can. */
	waitText: string | null
	/** Why *Before* and the split view cannot run, null while they can. */
	compareText: string | null
	/** Whether the split view is on. */
	split: boolean
	/** Whether the crop tools are open, not the sliders. */
	cropping: boolean
	/** *Copy settings*, *Paste settings* and *Copy to next*. */
	copying: readonly CopyEntry[]
}>()

const emit = defineEmits<{
	/** Goes to the sliders. */
	adjust: []
	/** Opens the crop tools. */
	crop: []
	reset: []
	/** Saves and opens *Export*. */
	export: []
	/** Opens *What is saved*. */
	saved: []
	/** *Before* is pressed or let go. */
	hold: [down: boolean]
	toggleSplit: []
}>()
</script>

<template>
	<div
		class="edit-rail"
		role="toolbar"
		aria-orientation="vertical"
		:aria-label="t('honeycomb', 'Edit tools')">
		<NcButton
			:variant="props.cropping ? 'tertiary' : 'secondary'"
			:aria-pressed="props.cropping ? 'false' : 'true'"
			:aria-label="t('honeycomb', 'Adjust')"
			v-bind="tip(t('honeycomb', 'Adjust'))"
			@click="emit('adjust')">
			<template #icon>
				<AppIcon name="settings" />
			</template>
		</NcButton>
		<CompareButtons
			:class="{ 'edit-rail__compare--away': props.cropping }"
			layout="rail"
			:waitText="props.compareText"
			:split="props.split"
			@hold="emit('hold', $event)"
			@toggle="emit('toggleSplit')" />
		<NcButton
			:variant="props.cropping ? 'secondary' : 'tertiary'"
			:aria-pressed="props.cropping ? 'true' : 'false'"
			:aria-label="cropToolText()"
			v-bind="tip(cropToolText())"
			@click="emit('crop')">
			<template #icon>
				<EditGlyph name="crop" />
			</template>
		</NcButton>
		<hr class="edit-rail__line">
		<NcButton
			v-for="entry in props.copying"
			:key="entry.glyph"
			variant="tertiary"
			:aria-label="entry.label"
			:aria-haspopup="entry.opensDialog ? 'dialog' : undefined"
			:aria-disabled="entry.blocked ? 'true' : undefined"
			v-bind="entry.tip"
			@click="entry.run()">
			<template #icon>
				<EditGlyph :name="entry.glyph" />
			</template>
		</NcButton>
		<NcButton
			variant="tertiary"
			:aria-label="resetText()"
			:aria-disabled="props.waitText === null ? undefined : 'true'"
			v-bind="tip(props.waitText ?? resetText())"
			@click="props.waitText === null && emit('reset')">
			<template #icon>
				<EditGlyph name="reset" />
			</template>
		</NcButton>
		<NcButton
			variant="tertiary"
			aria-haspopup="dialog"
			:aria-label="exportText()"
			:aria-disabled="props.waitText === null ? undefined : 'true'"
			v-bind="props.waitText === null ? tip(exportTip(), keyCap('export')) : tip(props.waitText)"
			@click="props.waitText === null && emit('export')">
			<template #icon>
				<EditGlyph name="export" />
			</template>
		</NcButton>
		<NcButton
			variant="tertiary"
			aria-haspopup="dialog"
			:aria-label="whatIsSavedText()"
			v-bind="tip(whatIsSavedText())"
			@click="emit('saved')">
			<template #icon>
				<EditGlyph name="code" />
			</template>
		</NcButton>
	</div>
</template>

<style scoped>
.edit-rail {
	display: flex;
	flex: none;
	flex-direction: column;
	align-items: center;
	overflow-y: auto;
	gap: var(--default-grid-baseline);
	padding: calc(var(--default-grid-baseline) * 3) calc(var(--default-grid-baseline) * 2);
	border-inline-start: 1px solid var(--color-border);
}

.edit-rail__line {
	width: calc(var(--default-grid-baseline) * 6);
	margin: var(--default-grid-baseline) 0;
	border: 0;
	border-top: 1px solid var(--color-border);
}

/* The crop tool offers neither; their room stays, so that no button moves. */
.edit-rail__compare--away {
	visibility: hidden;
}

.edit-rail [aria-disabled='true'] {
	opacity: .5;
}
</style>
