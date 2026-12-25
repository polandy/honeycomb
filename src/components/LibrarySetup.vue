<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'

import { nextTick, ref, useTemplateRef, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import LibraryRoots from './LibraryRoots.vue'
import PageTitleRow from './PageTitleRow.vue'
import { PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip, tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	listFolders: (path: string) => Promise<Folder[]>
	/** Whether the server takes the folder as a root: one of the user's own storage (FOLDERS-005). */
	check: (root: string) => Promise<boolean>
}>()

const emit = defineEmits<{
	/** The chosen roots, in their order. */
	save: [roots: string[]]
}>()

/** The page that says what honeycomb changes in the files and what it stores. */
const PRIVACY_URL = 'https://github.com/polandy/honeycomb/blob/main/docs/user/your-files-and-privacy.md'
const EXAMPLE_PATH = '/Photos/2026'

const roots = ref<string[]>([])
const showFolders = useTemplateRef<InstanceType<typeof NcButton>>('showFolders')

// On a phone the tree fills the screen: bring the new root and Show folders into view.
watch(() => roots.value.length, async (now, before) => {
	if (now > before) {
		await nextTick()
		const button = showFolders.value?.$el as HTMLElement | undefined
		button?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
	}
})
</script>

<template>
	<div class="library-setup">
		<PageTitleRow class="library-setup__title" titleId="library-setup-heading">
			{{ t('honeycomb', 'Where is your library?') }}
		</PageTitleRow>
		<section class="library-setup__body" aria-labelledby="library-setup-heading">
			<p class="library-setup__hint">
				{{ t('honeycomb', 'Choose the folders that hold your photos. The list shows the folders below them.') }}
			</p>
			<p class="library-setup__hint">
				{{ t('honeycomb', 'Decisions save as you go and can be undone; deleting only moves files to the Nextcloud trash bin. Your decisions are also written to XMP sidecar files next to the photos.') }}
			</p>
			<NcButton
				variant="tertiary"
				:href="PRIVACY_URL"
				target="_blank"
				v-bind="tip(t('honeycomb', 'Your files and privacy'), undefined, true)">
				{{ t('honeycomb', 'Your files and privacy') }}
				<AppIcon name="chevronRight" />
			</NcButton>
			<p class="library-setup__hint">
				{{ t('honeycomb', 'For example, {path} holds your photos by year.', { path: EXAMPLE_PATH }, undefined, PLAIN_TEXT) }}
			</p>
			<LibraryRoots
				:roots="roots"
				:listFolders="props.listFolders"
				:check="props.check"
				@update="roots = $event" />
			<NcButton
				ref="showFolders"
				variant="primary"
				v-bind="blockedTip(t('honeycomb', 'Show folders'), roots.length === 0 ? t('honeycomb', 'Add a folder first') : null)"
				@click="emit('save', roots)">
				{{ t('honeycomb', 'Show folders') }}
			</NcButton>
		</section>
	</div>
</template>

<style scoped>
.library-setup__title {
	--page-title-width: 640px;
}

.library-setup__body {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: calc(3 * var(--default-grid-baseline));
	box-sizing: border-box;
	width: min(640px, 100%);
	margin: 0 auto;
	padding: 0 calc(4 * var(--default-grid-baseline)) calc(4 * var(--default-grid-baseline));
}

.library-setup__hint {
	color: var(--color-text-maxcontrast);
}
</style>
