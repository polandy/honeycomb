<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichRemoveConfirm } from '../immich/immich-remove-confirm.ts'

import { computed } from 'vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { n, PLAIN_TEXT, t } from '../shared/l10n.ts'

const props = defineProps<{
	confirm: ImmichRemoveConfirm
}>()

const confirm = props.confirm
const blocked = computed(() => {
	if (confirm.checking.value) {
		return t('honeycomb', 'Checking the photos in Immich…')
	}
	if (confirm.failed.value) {
		return t('honeycomb', 'Could not check the photos in Immich. Cancel and try again; nothing left Immich.')
	}
	return confirm.canDelete.value ? null : t('honeycomb', 'Your API key lacks asset.delete; the photos stay in Immich.')
})
</script>

<template>
	<ConfirmDialog
		v-if="confirm.open.value"
		class="immich-remove-confirm"
		:title="n('honeycomb', 'Remove {count} photo from Immich?', 'Remove {count} photos from Immich?', confirm.count.value, { count: confirm.count.value })"
		:confirmLabel="n('honeycomb', 'Remove {count} from Immich', 'Remove {count} from Immich', confirm.count.value, { count: confirm.count.value })"
		:confirmBlocked="blocked"
		cancel
		danger
		focusCancel
		@cancel="confirm.cancel()"
		@confirm="confirm.confirm()">
		<ul class="immich-remove-confirm__facts">
			<li>{{ t('honeycomb', 'Only photos whose copy in Nextcloud is verified. Each is checked again right before it leaves.') }}</li>
			<li>{{ t('honeycomb', 'They go to Immich’s trash and can be restored there for 30 days.') }}</li>
			<li>{{ t('honeycomb', 'Pairs and live photos leave whole.') }}</li>
			<li>{{ t('honeycomb', 'A live photo copied without its motion part stays in Immich.') }}</li>
			<li v-for="album in confirm.albums.value" :key="album.name">
				{{ n('honeycomb', 'In the shared album “{album}”: they disappear there for {count} other person too.', 'In the shared album “{album}”: they disappear there for {count} other people too.', album.others, { album: album.name, count: album.others }, PLAIN_TEXT) }}
			</li>
		</ul>
		<p v-if="blocked !== null" :role="confirm.checking.value ? 'status' : 'alert'">
			{{ blocked }}
		</p>
	</ConfirmDialog>
</template>

<style scoped>
.immich-remove-confirm__facts {
	padding-inline-start: calc(var(--default-grid-baseline) * 4);
	list-style: disc;
}
</style>
