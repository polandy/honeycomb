<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import { keyCap } from '../shared/hotkeys-flow.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

/** What the loupe shows in place of the photo on an empty view (LOUPE-002.31). */
const emit = defineEmits<{ grid: [] }>()
</script>

<template>
	<div class="loupe-empty">
		<NcEmptyContent
			:name="t('honeycomb', 'No photos in this folder')"
			:description="t('honeycomb', 'Nothing to cull here. The controls stay in place and are off.')">
			<template #action>
				<NcButton v-bind="tip(t('honeycomb', 'Back to the grid'), keyCap('grid'))" @click="emit('grid')">
					{{ t('honeycomb', 'Back to the grid') }}
				</NcButton>
			</template>
		</NcEmptyContent>
	</div>
</template>

<style scoped>
/* A phone held sideways has little height: the text scrolls rather than covering the controls. */
.loupe-empty {
	display: flex;
	flex-direction: column;
	justify-content: safe center;
	overflow: auto;
}
</style>
