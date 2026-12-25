<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { SourceKind } from '../immich/immich-source.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{ source: SourceKind }>()

const emit = defineEmits<{ choose: [source: SourceKind] }>()
</script>

<template>
	<div class="source-switcher" role="group" :aria-label="t('honeycomb', 'Source')">
		<NcButton
			:pressed="props.source === 'nextcloud'"
			wide
			v-bind="tip(t('honeycomb', 'Nextcloud'))"
			@click="emit('choose', 'nextcloud')">
			<template #icon>
				<AppIcon name="folder" />
			</template>
			{{ t('honeycomb', 'Nextcloud') }}
		</NcButton>
		<NcButton
			:pressed="props.source === 'immich'"
			wide
			v-bind="tip(t('honeycomb', 'Immich'))"
			@click="emit('choose', 'immich')">
			<template #icon>
				<AppIcon name="server" />
			</template>
			{{ t('honeycomb', 'Immich') }}
		</NcButton>
	</div>
</template>

<style scoped>
.source-switcher {
	display: flex;
	gap: var(--default-grid-baseline);
	padding: var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
}
</style>
