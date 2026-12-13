<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichCopyFlow } from '../immich/immich-copy-flow.ts'

import { formatFileSize, n, t } from '../shared/l10n.ts'

const props = defineProps<{
	flow: ImmichCopyFlow
}>()

const flow = props.flow
</script>

<template>
	<div class="immich-copy-confirm">
		<ul class="immich-copy-confirm__facts">
			<li>
				<span>{{ t('honeycomb', 'Photos') }}</span>
				<span>{{ n('honeycomb', '{count} photo, {files} files, {size}', '{count} photos, {files} files, {size}', flow.counts.value.photos, { count: flow.counts.value.photos, files: flow.counts.value.files, size: formatFileSize(flow.counts.value.bytes) }) }}</span>
			</li>
			<li>
				<span>{{ t('honeycomb', 'Into') }}</span>
				<code>{{ flow.target.value }}</code>
			</li>
			<li v-if="flow.counts.value.notCopied > 0">
				<span>{{ t('honeycomb', 'Not copied') }}</span>
				<span>{{ n('honeycomb', '{count} photo already in Nextcloud or skipped', '{count} photos already in Nextcloud or skipped', flow.counts.value.notCopied, { count: flow.counts.value.notCopied }) }}</span>
			</li>
			<li>
				<span>{{ t('honeycomb', 'Decisions') }}</span>
				<span>{{ t('honeycomb', 'Flags, ratings and colour labels go along, in sidecars as digiKam writes them') }}</span>
			</li>
			<li>
				<span>{{ t('honeycomb', 'Checked') }}</span>
				<span>{{ t('honeycomb', 'Each file against Immich’s size and checksum before it gets its name') }}</span>
			</li>
		</ul>
		<h3>{{ t('honeycomb', 'Then') }}</h3>
		<p>{{ t('honeycomb', 'When the copy is verified, you can remove these photos from Immich. You confirm that separately; nothing leaves Immich before.') }}</p>
	</div>
</template>

<style scoped>
.immich-copy-confirm__facts {
	margin: 0;
	padding: 0;
	list-style: none;
}

.immich-copy-confirm__facts li {
	display: grid;
	grid-template-columns: minmax(6em, auto) 1fr;
	gap: calc(var(--default-grid-baseline) * 2);
	padding: var(--default-grid-baseline) 0;
	border-bottom: 1px solid var(--color-border);
}

.immich-copy-confirm__facts li > :first-child {
	color: var(--color-text-maxcontrast);
}

.immich-copy-confirm h3 {
	font-size: 1em;
}
</style>
