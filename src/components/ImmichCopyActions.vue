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
import { blockedTip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	copy: ImmichCopy
	connectionId: string
	/** The selected assets with their decisions, names and whether their copy is in Nextcloud. */
	assets: readonly (SelectedAsset & { readonly name: string, readonly inNextcloud: boolean })[]
	/** The open album's name, which fills the event; null for the library (IMMICH-008.1). */
	albumName: string | null
}>()

const copied = computed(() => props.assets.filter(({ inNextcloud }) => inNextcloud))

const removeLabel = computed(() => n('honeycomb', 'Remove {count} from Immich…', 'Remove {count} from Immich…', copied.value.length, { count: copied.value.length }))
/** Why a job holds both back; null while none runs. */
const running = computed(() => (props.copy.job.busy.value ? t('honeycomb', 'Still running') : null))

/** Opens the move to Nextcloud for the selected photos (IMMICH-008.1). */
function startCopy() {
	fireAndLog(props.copy.flow.start(props.connectionId, props.assets.map(({ assetId, decision }) => ({ assetId, decision })), props.albumName), 'Could not open the move to Nextcloud')
}
</script>

<template>
	<button
		type="button"
		v-bind="blockedTip(t('honeycomb', 'Move to Nextcloud…'), props.assets.length === 0 ? t('honeycomb', 'Select photos first') : running)"
		@click="startCopy">
		{{ t('honeycomb', 'Move to Nextcloud…') }}
	</button>
	<button
		v-if="props.copy.confirm.allowed && copied.length > 0"
		type="button"
		v-bind="blockedTip(removeLabel, running)"
		@click="props.copy.removeLater(props.connectionId, copied)">
		{{ removeLabel }}
	</button>
</template>
