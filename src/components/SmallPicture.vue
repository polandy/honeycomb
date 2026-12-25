<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { GridTier } from '../logic/image-tiers.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'
import type { EditWrite } from '../logic/xmp/edit-merge.ts'

import EditedMark from '../edit/EditedMark.vue'
import EditedThumb from '../edit/EditedThumb.vue'

const props = withDefaults(defineProps<{
	/** The unedited preview. */
	src: string
	/** The photo and its edit; null for an unedited one. */
	thumb?: { readonly picture: Picture<SourceEntry>, readonly edit: EditWrite | null } | null
	/** The preview tier `src` is. */
	tier?: GridTier | undefined
	/** Whether the edited picture is fitted into its box. */
	contain?: boolean
}>(), { thumb: null, tier: undefined })

const emit = defineEmits<{
	/** The preview did not load. */
	error: []
}>()
</script>

<template>
	<EditedThumb
		v-if="props.thumb === null"
		:plain="props.src"
		@error="emit('error')" />
	<span v-else class="small-picture">
		<EditedThumb
			:picture="props.thumb.picture"
			:edit="props.thumb.edit"
			:tier="props.tier"
			:contain="props.contain"
			@unloaded="emit('error')" />
		<EditedMark small class="small-picture__mark" />
	</span>
</template>

<style scoped>
.small-picture {
	position: relative;
	display: block;
	overflow: hidden;
}

.small-picture__mark {
	position: absolute;
	inset-block-start: 2px;
	inset-inline-end: 2px;
}
</style>
