<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { BrowseTreeFlow } from '../browse/browse-tree-flow.ts'

import { nextTick, onBeforeUnmount, useTemplateRef, watch } from 'vue'
import BrowseTree from './BrowseTree.vue'
import { t } from '../shared/l10n.ts'
import { useMediaQuery } from '../shared/media-query.ts'
import { lockScroll } from '../shared/scroll-lock.ts'

const props = defineProps<{
	flow: BrowseTreeFlow
}>()

const drawerEl = useTemplateRef<HTMLElement>('drawerEl')
const mainEl = useTemplateRef<HTMLElement>('mainEl')
const paneEl = useTemplateRef<HTMLElement>('paneEl')
/** From this width the tree stands beside the grid, and the folder button that opened the drawer is gone. */
const sidebarWidth = useMediaQuery('(min-width: 1000px)')
/** The control that opened the drawer; a remounted grid gets it back by this class. */
const OPENER_CLASS = 'grid-toolbar__folder-button'
/** The tree's one focusable row, the open folder's. */
const FOCUS_ROW = '[role="treeitem"][tabindex="0"]'
let opener: HTMLElement | null = null
let releaseScroll = () => {}
let awaitOpener: MutationObserver | null = null
let widened = false

/** Focuses the opener, or its successor once a grid opened on the chosen folder renders it. */
function returnFocus(element: HTMLElement | null) {
	if (element === null || element.isConnected) {
		element?.focus()
		return
	}
	const main = mainEl.value
	if (!element.classList.contains(OPENER_CLASS) || main === null) {
		return
	}
	awaitOpener = new MutationObserver(() => {
		const successor = main.querySelector<HTMLElement>(`.${OPENER_CLASS}`)
		if (successor !== null) {
			stopAwaiting()
			successor.focus()
		}
	})
	awaitOpener.observe(main, { childList: true, subtree: true })
}

/** Stops waiting for the opener's successor. */
function stopAwaiting() {
	awaitOpener?.disconnect()
	awaitOpener = null
}

// The drawer takes the focus and the page's scroll, and hands both back when it closes (BROWSE-001.6).
watch(props.flow.drawerOpen, async (open) => {
	stopAwaiting()
	if (open) {
		opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
		releaseScroll = lockScroll(document.documentElement)
		await nextTick()
		const drawer = drawerEl.value
		;(drawer?.querySelector<HTMLElement>(FOCUS_ROW) ?? drawer)?.focus()
		return
	}
	releaseScroll()
	const sidebarItem = widened ? paneEl.value?.querySelector<HTMLElement>(`:scope > .browse-tree ${FOCUS_ROW}`) : null
	returnFocus(sidebarItem ?? opener)
	widened = false
	opener = null
}, { flush: 'post' })
// A page turned or widened to 1,000 px closes the drawer, or it would keep the grid inert out of sight.
watch(sidebarWidth, (wide) => {
	if (wide && props.flow.drawerOpen.value) {
		widened = true
		props.flow.closeDrawer()
	}
})
onBeforeUnmount(() => {
	releaseScroll()
	stopAwaiting()
})

/** Esc closes the drawer before the tree or the page's key map sees it. */
function onDrawerKey(event: KeyboardEvent) {
	if (event.key === 'Escape') {
		event.preventDefault()
		event.stopPropagation()
		props.flow.closeDrawer()
	}
}
</script>

<template>
	<div ref="paneEl" class="browse-pane">
		<BrowseTree
			v-if="props.flow.shown.value"
			:tree="props.flow.tree.value"
			:selected="props.flow.selected.value"
			:includeSubfolders="props.flow.includeSubfolders.value"
			:openName="props.flow.openName.value"
			@select="props.flow.select"
			@update:includeSubfolders="props.flow.setIncludeSubfolders"
			@hide="props.flow.toggle" />
		<!-- The grid's toolbar, grid and bands stack in a column beside the tree (BROWSE-001.1). -->
		<div ref="mainEl" class="browse-pane__main" :inert="props.flow.drawerOpen.value">
			<slot />
		</div>
		<template v-if="props.flow.drawerOpen.value">
			<div class="browse-pane__scrim" aria-hidden="true" @click="props.flow.closeDrawer" />
			<div
				ref="drawerEl"
				class="browse-pane__drawer"
				role="dialog"
				aria-modal="true"
				tabindex="-1"
				:aria-label="t('honeycomb', 'Folders')"
				@keydown.capture="onDrawerKey">
				<BrowseTree
					class="browse-tree--drawer"
					:tree="props.flow.tree.value"
					:selected="props.flow.selected.value"
					:includeSubfolders="props.flow.includeSubfolders.value"
					:openName="props.flow.openName.value"
					@select="props.flow.select"
					@update:includeSubfolders="props.flow.setIncludeSubfolders"
					@hide="props.flow.closeDrawer" />
			</div>
		</template>
	</div>
</template>

<style scoped>
.browse-pane {
	display: flex;
	flex: 1;
	min-height: 0;
}

.browse-pane__main {
	display: flex;
	flex: 1;
	flex-direction: column;
	min-width: 0;
	min-height: 0;
}

/* Over the page below Nextcloud's header, below its modals; 600-999 px a drawer from the left. */
.browse-pane__scrim,
.browse-pane__drawer {
	position: fixed;
	z-index: 2000;
}

.browse-pane__scrim {
	inset: var(--header-height, 50px) 0 0;
	background-color: var(--honeycomb-scrim);
}

.browse-pane__drawer {
	display: flex;
	inset-block: var(--header-height, 50px) 0;
	inset-inline-start: 0;
	width: min(320px, 85vw);
	box-shadow: 0 0 10px var(--color-box-shadow);
}

/* Below 600 px a bottom sheet (BROWSE-001.7). */
@media (max-width: 599px) {
	.browse-pane__drawer {
		inset-block-start: auto;
		inset-inline-end: 0;
		width: auto;
		max-height: 78vh;
		border-radius: var(--border-radius-container-large, 16px) var(--border-radius-container-large, 16px) 0 0;
		overflow: hidden;
		padding-block-end: env(safe-area-inset-bottom, 0px);
		background-color: var(--color-main-background);
	}
}

/* From 1,000 px the tree stands beside the grid, so the drawer never shows. */
@media (min-width: 1000px) {
	.browse-pane__scrim,
	.browse-pane__drawer {
		display: none;
	}
}
</style>
