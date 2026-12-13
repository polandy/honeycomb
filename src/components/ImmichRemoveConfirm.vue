<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichRemoveConfirm } from '../immich/immich-remove-confirm.ts'

import ConfirmDialog from './ConfirmDialog.vue'
import { n, PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	confirm: ImmichRemoveConfirm
}>()

const confirm = props.confirm
</script>

<template>
	<ConfirmDialog
		v-if="confirm.open.value"
		class="immich-remove-confirm"
		:title="n('honeycomb', 'Remove {count} photo from Immich?', 'Remove {count} photos from Immich?', confirm.count.value, { count: confirm.count.value })"
		:confirmLabel="n('honeycomb', 'Remove {count} from Immich', 'Remove {count} from Immich', confirm.count.value, { count: confirm.count.value })"
		:confirmDisabled="confirm.checking.value || confirm.failed.value || !confirm.canDelete.value"
		cancel
		danger
		focusCancel
		@cancel="confirm.cancel()"
		@confirm="confirm.confirm()">
		<ul class="immich-remove-confirm__facts">
			<li>{{ t('honeycomb', 'Only photos whose copy in Nextcloud is verified. Each is checked again right before it leaves.') }}</li>
			<li>{{ t('honeycomb', 'They go to Immich’s trash and can be restored there for 30 days.') }}</li>
			<li>{{ t('honeycomb', 'Pairs and live photos leave whole.') }}</li>
			<li v-for="album in confirm.albums.value" :key="album.name">
				{{ n('honeycomb', 'In the shared album “{album}”: they disappear there for {count} other person too.', 'In the shared album “{album}”: they disappear there for {count} other people too.', album.others, { album: album.name, count: album.others }, PLAIN_TEXT) }}
			</li>
		</ul>
		<p v-if="confirm.checking.value" role="status">
			{{ t('honeycomb', 'Checking the photos in Immich…') }}
		</p>
		<p v-else-if="confirm.failed.value" role="alert">
			{{ t('honeycomb', 'Could not check the photos in Immich. Cancel and try again; nothing left Immich.') }}
		</p>
		<p v-else-if="!confirm.canDelete.value" role="alert">
			{{ t('honeycomb', 'Your API key lacks asset.delete; the photos stay in Immich.') }}
		</p>
	</ConfirmDialog>
</template>

<style scoped>
.immich-remove-confirm__facts {
	padding-inline-start: calc(var(--default-grid-baseline) * 4);
	list-style: disc;
}
</style>
