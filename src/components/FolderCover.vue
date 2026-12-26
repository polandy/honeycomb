<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { CoverPicture } from '../logic/folder-row.ts'
import type { ImageUrlFor } from '../logic/image-tiers.ts'
import type { ObserveNear } from '../shared/observe-near.ts'

import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import EditedThumb from '../edit/EditedThumb.vue'
import AppIcon from './AppIcon.vue'
import { useCachedThumbs } from '../edit/thumb-edits.ts'
import { smallSource } from '../logic/image-tiers.ts'
import { observeNearOnce } from '../shared/observe-near.ts'

const props = withDefaults(defineProps<{
	previews: readonly CoverPicture[]
	done: boolean
	imageUrl: ImageUrlFor
	/** One ready-made image URL in place of the previews, as an Immich album's cover. */
	src?: string | null
	/** Tells when the cover comes near the view; a test replaces it. */
	observeNear?: ObserveNear
}>(), { src: null, observeNear: observeNearOnce })

/** The keys of the images that failed to load; they leave the cover. */
const failed = ref<ReadonlySet<number>>(new Set())
const COVER_KEY = -1
/** Whether the cover has come near the view: the edits are read and rendered from then on. */
const near = ref(false)
const cover = useTemplateRef<HTMLElement>('cover')
let stopObserving: (() => void) | null = null
onMounted(() => {
	stopObserving = props.observeNear(cover.value!, null, () => {
		near.value = true
	})
})
onBeforeUnmount(() => stopObserving?.())
const thumbOf = useCachedThumbs(() => near.value && !props.src ? props.previews : [])
const shown = computed(() => {
	const images = props.src ? [{ key: COVER_KEY, url: props.src }] : props.previews.map((preview) => ({ key: preview.fileId, url: smallSource(preview, props.imageUrl) }))
	return images.filter((image) => !failed.value.has(image.key))
})

/** Drops the image that failed to load. */
function fail(key: number) {
	failed.value = new Set([...failed.value, key])
}
</script>

<template>
	<span
		ref="cover"
		class="folder-cover"
		:class="shown.length > 0 ? `folder-cover--${shown.length}` : 'folder-cover--none'"
		aria-hidden="true">
		<template v-if="shown.length > 0">
			<EditedThumb
				v-for="image in shown"
				:key="image.key"
				:plain="image.url"
				:picture="thumbOf(image.key)?.picture"
				:edit="thumbOf(image.key)?.edit"
				loading="lazy"
				@error="fail(image.key)"
				@unloaded="fail(image.key)" />
			<span v-if="props.done" class="folder-cover__done"><AppIcon name="check" /></span>
		</template>
		<span v-else class="folder-cover__icon">
			<AppIcon :name="props.done ? 'check' : 'folder'" />
		</span>
	</span>
</template>

<style scoped>
.folder-cover {
	position: relative;
	display: grid;
	overflow: hidden;
	width: var(--folder-cover-size);
	height: var(--folder-cover-size);
	gap: 2px;
	border-radius: var(--border-radius-element);
	background: var(--color-background-dark);
}

.folder-cover img {
	width: 100%;
	height: 100%;
	object-fit: cover;
}

.folder-cover--2 {
	grid-template-columns: 1fr 1fr;
}

.folder-cover--3 {
	grid-template-columns: 2fr 1fr;
	grid-template-rows: 1fr 1fr;
}

.folder-cover > :first-child:not(.folder-cover__icon) {
	min-width: 0;
	min-height: 0;
}

.folder-cover--3 > :first-child {
	grid-row: 1 / 3;
}

.folder-cover__icon {
	display: flex;
	align-items: center;
	justify-content: center;
	color: var(--color-text-maxcontrast);
}

.folder-cover__done {
	position: absolute;
	right: 2px;
	bottom: 2px;
	display: flex;
	align-items: center;
	justify-content: center;
	width: 20px;
	height: 20px;
	border-radius: 50%;
	background: var(--color-element-success, var(--color-success));
	color: var(--color-main-background);
}
</style>
