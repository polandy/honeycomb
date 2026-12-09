<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ImmichFolders } from '../immich/immich-folders.ts'
import type { ObserveNear } from '../shared/observe-near.ts'

import { onBeforeUnmount, useId, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import FolderCover from './FolderCover.vue'
import ImmichAlbumRow from './ImmichAlbumRow.vue'
import { imageUrl } from '../api/index.ts'
import { photosText } from '../folders/folders-text.ts'
import { albumsFailedText } from '../immich/immich-album-text.ts'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { observeNearEnd } from '../shared/observe-near.ts'

const props = withDefaults(defineProps<{
	/** The user's Immich connections, each with the uploads it holds when known. */
	connections: readonly { readonly id: string, readonly label: string, readonly total: number | null }[]
	folders: ImmichFolders
	observeNear?: ObserveNear
}>(), { observeNear: observeNearEnd })

const emit = defineEmits<{
	/** Cull the connection's library, or one album of it (IMMICH-005.21). */
	cull: [connectionId: string, albumId: string | null]
}>()

const headId = useId()
const ends = new Map<string, { target: Element, stop: () => void }>()

watch(() => props.connections, (connections) => {
	for (const connection of connections) {
		props.folders.albums(connection.id)
	}
}, { immediate: true })

/** Observes the sentinel below the connection's last album while a further page is left (IMMICH-005.5). */
function observeEnd(connectionId: string, target: unknown) {
	const next = target instanceof Element ? target : null
	const seen = ends.get(connectionId)
	if (seen?.target === next) {
		return
	}
	seen?.stop()
	ends.delete(connectionId)
	if (next !== null) {
		ends.set(connectionId, { target: next, stop: props.observeNear(next, null, () => props.folders.albums(connectionId).more()) })
	}
}
onBeforeUnmount(() => ends.forEach((each) => each.stop()))
</script>

<template>
	<section v-if="props.connections.length > 0" class="immich-roots" :aria-labelledby="headId">
		<h2 :id="headId" class="immich-roots__title">
			{{ t('honeycomb', 'Immich') }}
		</h2>
		<div v-for="connection in props.connections" :key="connection.id" class="immich-roots__connection">
			<div class="immich-roots__head">
				<h3 class="immich-roots__name" translate="no">
					{{ connection.label }}
				</h3>
				<span class="immich-roots__source">{{ t('honeycomb', 'Immich') }}</span>
			</div>
			<p
				v-if="props.folders.albums(connection.id).list.value.state === 'failed'"
				class="immich-roots__state"
				role="alert">
				{{ albumsFailedText(props.folders.albums(connection.id).list.value.failure) }}
				<NcButton class="immich-roots__retry" @click="props.folders.albums(connection.id).retry()">
					{{ t('honeycomb', 'Try again') }}
				</NcButton>
			</p>
			<article class="folder-row immich-roots__library" :aria-label="t('honeycomb', 'Library')">
				<FolderCover
					class="folder-row__cover"
					:previews="[]"
					:done="false"
					:imageUrl="imageUrl" />
				<div class="folder-row__head">
					<span class="folder-row__name">{{ t('honeycomb', 'Library') }}</span>
				</div>
				<div class="folder-row__counts">
					<span>{{ connection.total === null ? t('honeycomb', 'All uploads') : photosText(connection.total) }}</span>
				</div>
				<div class="folder-row__actions">
					<NcButton
						class="folder-row__cull"
						variant="secondary"
						:aria-label="t('honeycomb', 'Cull {name}', { name: t('honeycomb', 'Library') }, undefined, PLAIN_TEXT)"
						@click="emit('cull', connection.id, null)">
						{{ t('honeycomb', 'Cull') }}
					</NcButton>
				</div>
			</article>
			<ImmichAlbumRow
				v-for="album in props.folders.albums(connection.id).list.value.albums"
				:key="album.albumId"
				:album="album"
				:summary="props.folders.albums(connection.id).summaries.value[album.albumId]"
				:busy="props.folders.marking.value.has(album.albumId)"
				:observeNear="props.observeNear"
				@near="props.folders.albums(connection.id).request(album.albumId)"
				@retry="props.folders.albums(connection.id).recount(album.albumId)"
				@markDone="props.folders.markDone(connection.id, album)"
				@reopen="props.folders.reopen(connection.id, album)"
				@cull="emit('cull', connection.id, album.albumId)" />
			<div
				v-if="props.folders.albums(connection.id).list.value.nextCursor !== null"
				:ref="(target) => observeEnd(connection.id, target)"
				class="immich-roots__end" />
			<p
				v-if="props.folders.albums(connection.id).list.value.started && props.folders.albums(connection.id).list.value.albums.length === 0 && props.folders.albums(connection.id).list.value.state !== 'failed'"
				class="immich-roots__note">
				{{ t('honeycomb', 'No albums yet.') }}
			</p>
		</div>
	</section>
</template>

<style scoped src="./folder-row.css" />

<style scoped>
.immich-roots {
	display: grid;
	gap: calc(3 * var(--default-grid-baseline));
	padding: calc(3 * var(--default-grid-baseline)) calc(3.5 * var(--default-grid-baseline));
}

.immich-roots__title,
.immich-roots__name {
	margin: 0;
	font-size: 16px;
}

.immich-roots__connection {
	display: grid;
	gap: calc(2 * var(--default-grid-baseline));
}

.immich-roots__head {
	display: flex;
	align-items: baseline;
	gap: calc(2 * var(--default-grid-baseline));
}

.immich-roots__source,
.immich-roots__note {
	margin: 0;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}

.immich-roots__state {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: calc(2 * var(--default-grid-baseline));
	margin: 0;
	color: var(--color-text-maxcontrast);
}
</style>
