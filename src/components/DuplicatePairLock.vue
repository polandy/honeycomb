<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderPairSide } from '../logic/folder-pairs.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { lockAfterText, lockNoteText, lockWithoutModuleText } from '../duplicates/folder-pairs-text.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** The selection or slideshow folder whose copies are locked here. */
	side: FolderPairSide
	/** Opens *Selection folders* on the folder; null while the module is removed (ADR 0104). */
	open: ((folder: { folderId: number, path: string }) => void) | null
}>()
</script>

<template>
	<NcNoteCard type="info" class="pair-lock" data-pair-lock>
		<template v-if="props.open !== null">
			<p>
				<strong>{{ t('honeycomb', 'Locked: selection folder.') }}</strong>
				{{ lockNoteText(props.side.path) }}
			</p>
			<NcButton
				variant="primary"
				data-open-selection-folder
				v-bind="tip(t('honeycomb', 'Open in Selection folders'))"
				@click="props.open({ folderId: props.side.folderId, path: props.side.path })">
				{{ t('honeycomb', 'Open in Selection folders') }}
			</NcButton>
			<p class="pair-lock__after">
				{{ lockAfterText() }}
			</p>
		</template>
		<p v-else>
			{{ lockWithoutModuleText() }}
		</p>
	</NcNoteCard>
</template>

<style scoped>
.pair-lock p {
	margin: var(--default-grid-baseline) 0;
	overflow-wrap: anywhere;
}

.pair-lock__after {
	color: var(--color-text-maxcontrast);
}
</style>
