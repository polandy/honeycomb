<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import BusyButton from './BusyButton.vue'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	/** Whether the user is an admin, who may clean up the orphaned data. */
	admin: boolean
	/** Forgets the sidecars and photos honeycomb read. */
	clearCache: () => Promise<void>
	/** Removes the flags of deleted and trashed files. */
	cleanUp: () => Promise<void>
}>()
</script>

<template>
	<p id="clear-cache-hint" class="cache-settings__hint settings-text">
		{{ t('honeycomb', 'Removes what honeycomb remembers of the sidecars and photos it read; it reads them again on the next visit. Sidecars and decisions stay.') }}
	</p>
	<BusyButton
		aria-describedby="clear-cache-hint"
		:busyLabel="t('honeycomb', 'Clearing the cache…')"
		:action="props.clearCache"
		v-bind="tip(t('honeycomb', 'Clear cache'))">
		{{ t('honeycomb', 'Clear cache') }}
	</BusyButton>
	<template v-if="props.admin">
		<p id="clean-up-hint" class="cache-settings__hint settings-text">
			{{ t('honeycomb', 'Removes the picks and rejects of files that were deleted or lie in a trash bin, for every user.') }}
		</p>
		<BusyButton
			aria-describedby="clean-up-hint"
			:busyLabel="t('honeycomb', 'Cleaning up…')"
			:action="props.cleanUp"
			v-bind="tip(t('honeycomb', 'Clean up orphaned data'))">
			{{ t('honeycomb', 'Clean up orphaned data') }}
		</BusyButton>
	</template>
</template>

<style scoped src="./settings-text.css" />

<style scoped>
.cache-settings__hint {
	color: var(--color-text-maxcontrast);
	margin-block-end: calc(2 * var(--default-grid-baseline));
}
</style>
