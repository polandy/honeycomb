<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { EmptyReason } from '../logic/picture-filter.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	reason: EmptyReason | null
	/** How many pictures are rejected; *Review rejects* shows when there are any. */
	rejected: number
	/** Whether an admin protects the originals, which hides *Review rejects* (DELETE-002.37). */
	originalsProtected?: boolean
}>()

const emit = defineEmits<{
	clearFilters: []
	changeFolders: []
	showAll: []
	reviewRejects: []
}>()
</script>

<template>
	<NcEmptyContent
		v-if="props.reason === 'no-pictures'"
		:name="t('honeycomb', 'No photos in these folders')"
		:description="t('honeycomb', 'If your photos use other file types, add them in Settings › File types.')">
		<template #action>
			<NcButton v-bind="tip(t('honeycomb', 'Change folders'))" @click="emit('changeFolders')">
				{{ t('honeycomb', 'Change folders') }}
			</NcButton>
		</template>
	</NcEmptyContent>
	<NcEmptyContent v-else-if="props.reason === 'no-match'" :name="t('honeycomb', 'Nothing matches these filters')">
		<template #action>
			<NcButton v-bind="tip(t('honeycomb', 'Clear filters'))" @click="emit('clearFilters')">
				{{ t('honeycomb', 'Clear filters') }}
			</NcButton>
		</template>
	</NcEmptyContent>
	<NcEmptyContent v-else :name="t('honeycomb', 'No photos left to cull')">
		<template #action>
			<NcButton
				v-if="props.rejected > 0 && !props.originalsProtected"
				variant="primary"
				v-bind="tip(t('honeycomb', 'Review rejects'))"
				@click="emit('reviewRejects')">
				{{ t('honeycomb', 'Review rejects') }}
			</NcButton>
			<NcButton v-bind="tip(t('honeycomb', 'Show all'))" @click="emit('showAll')">
				{{ t('honeycomb', 'Show all') }}
			</NcButton>
		</template>
	</NcEmptyContent>
</template>
