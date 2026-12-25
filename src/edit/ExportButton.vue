<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import EditGlyph from './EditGlyph.vue'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { tip } from '../shared/tooltip-flow.ts'
import { useEditEntry } from './edit-button.ts'
import { exportText, exportTip } from './export-text.ts'

const entry = useEditEntry()
</script>

<template>
	<NcButton
		v-if="entry !== null && entry.editable.value"
		variant="tertiary"
		aria-haspopup="dialog"
		:aria-label="exportText()"
		v-bind="tip(exportTip(), keyCap('export'))"
		@click="entry.exportCopy()">
		<template #icon>
			<EditGlyph name="export" />
		</template>
	</NcButton>
	<!-- The place stays on a photo that cannot be edited, so no button moves while the user pages. -->
	<span v-else-if="entry !== null && entry.offered.value" class="export-button__place" />
</template>

<style scoped>
.export-button__place {
	flex-shrink: 0;
	width: var(--default-clickable-area);
}
</style>
