<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichCopy } from '../immich/immich-copy.ts'
import type { SelectedAsset } from '../logic/immich-copy-pictures.ts'

import { computed } from 'vue'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { n, t } from '../shared/l10n.ts'

const props = defineProps<{
	copy: ImmichCopy
	connectionId: string
	/** The selected assets with their decisions, names and whether their copy is in Nextcloud. */
	assets: readonly (SelectedAsset & { readonly name: string, readonly inNextcloud: boolean })[]
	/** The open album's name, which fills the event; null for the library (IMMICH-008.1). */
	albumName: string | null
}>()

const copied = computed(() => props.assets.filter(({ inNextcloud }) => inNextcloud))

/** Opens the move to Nextcloud for the selected photos (IMMICH-008.1). */
function startCopy() {
	fireAndLog(props.copy.flow.start(props.connectionId, props.assets.map(({ assetId, decision }) => ({ assetId, decision })), props.albumName), 'Could not open the move to Nextcloud')
}
</script>

<template>
	<button
		type="button"
		:disabled="props.assets.length === 0 || props.copy.job.busy.value"
		@click="startCopy">
		{{ t('honeycomb', 'Move to Nextcloud…') }}
	</button>
	<button
		v-if="props.copy.confirm.allowed && copied.length > 0"
		type="button"
		:disabled="props.copy.job.busy.value"
		@click="props.copy.removeLater(props.connectionId, copied)">
		{{ n('honeycomb', 'Remove {count} from Immich…', 'Remove {count} from Immich…', copied.length, { count: copied.length }) }}
	</button>
</template>
