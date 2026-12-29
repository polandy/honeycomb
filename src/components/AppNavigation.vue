<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Ref } from 'vue'
import type { NavigationModes } from '../browse/mode-words.ts'
import type { Page } from '../folders/navigation-items.ts'
import type { ImmichAlbums as AlbumsShown } from '../immich/immich-album-list.ts'
import type { SourceKind } from '../immich/immich-source.ts'
import type { ConnectionLine } from '../immich/immich-text.ts'
import type { PageView } from '../logic/browse-preset.ts'
import type { AlbumsDoneTally } from '../logic/immich-albums.ts'
import type { RecentFolderSet } from '../logic/recent.ts'
import type { ResumePosition } from '../logic/resume-position.ts'
import type { BrowserStorage } from '../shared/browser-storage.ts'
import type { JobKind, Jobs } from '../shared/jobs.ts'

import { emit as emitEvent } from '@nextcloud/event-bus'
import { useIsMobile } from '@nextcloud/vue/composables/useIsMobile'
import NcAppNavigation from '@nextcloud/vue/components/NcAppNavigation'
import NcAppNavigationCaption from '@nextcloud/vue/components/NcAppNavigationCaption'
import NcAppNavigationItem from '@nextcloud/vue/components/NcAppNavigationItem'
import NcButton from '@nextcloud/vue/components/NcButton'
import AppIcon from './AppIcon.vue'
import ImmichAlbums from './ImmichAlbums.vue'
import ImmichConnections from './ImmichConnections.vue'
import JobsIndicator from './JobsIndicator.vue'
import RecentFolderSets from './RecentFolderSets.vue'
import SourceSwitcher from './SourceSwitcher.vue'
import { NO_MODES } from '../browse/mode-words.ts'
import { viewEntryName, viewEntryTitle } from '../browse/view-text.ts'
import { useNavigationChoice } from '../folders/navigation-choice.ts'
import { useNavigationItems } from '../folders/navigation-items.ts'
import { BROWSE_VIEW, CULL_VIEW } from '../logic/browse-preset.ts'
import { ABOUT_SECTION } from '../settings/sections.ts'
import { readAppVersion, versionLabel } from '../shared/app-version.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = withDefaults(defineProps<{
	items: readonly RecentFolderSet[]
	/** Where the user's choice to open or close the navigation stays. */
	storage: BrowserStorage
	/** The viewport's width in CSS pixels when the page opens. */
	viewportWidth?: () => number
	/** The year whose year-in-review hint shows, none for no hint (STATS-001.26). */
	hintYear?: number | null
	/** The source the page shows (IMMICH-001). */
	source?: SourceKind
	/** Whether the source switcher offers Immich. */
	offersImmich?: boolean
	/** The user's connections with their status lines. */
	connections?: readonly ConnectionLine[]
	/** The opened connection's id. */
	connectionId?: string | null
	/** The opened connection's albums, none outside the Immich source (IMMICH-005.4). */
	albums?: AlbumsShown & { tally?: Readonly<Ref<AlbumsDoneTally | null>> } | null
	/** The opened album, null for the library. */
	albumId?: string | null
	/** The page of its own shown, none on the cull page. */
	page?: Page | null
	/** The Nextcloud user whose navigation choice is kept, none when unknown; the logged-in user by default. */
	user?: string | null | undefined
	/** The pages shown inside the app: their entries open them without a page load (SERIES-004.34). */
	inAppPages?: readonly Page[]
	/** The background jobs of the app shell, none on a page of its own (APP-001.32). */
	jobs?: Jobs | null
	/** The marked view and the view entries' second words (BROWSE-002). */
	modes?: NavigationModes
}>(), {
	viewportWidth: () => window.innerWidth,
	hintYear: null,
	source: 'nextcloud',
	offersImmich: false,
	connections: () => [],
	connectionId: null,
	albums: null,
	albumId: null,
	page: null,
	user: undefined,
	inAppPages: () => [],
	jobs: null,
	modes: () => NO_MODES,
})

const emit = defineEmits<{
	/** Shows the *Folders* list (FOLDERS-007.16). */
	openFolders: []
	/** The view entry *Browse* or *Cull* is pressed (BROWSE-002). */
	chooseView: [view: PageView]
	chooseFolders: []
	openRecent: [position: ResumePosition]
	/** The user opens the settings, at the section when one is named. */
	openSettings: [section?: string]
	closeHint: []
	chooseSource: [source: SourceKind]
	openConnection: [connectionId: string]
	/** Opens an album of the opened connection, null for its library (IMMICH-005.21). */
	openAlbum: [albumId: string | null]
	connectionDetails: []
	/** Opens a page shown inside the app. */
	openPage: [page: Page]
}>()

const isMobile = useIsMobile()
const VIEWS: readonly PageView[] = [BROWSE_VIEW, CULL_VIEW]
const VIEW_ICONS = { browse: 'browse', cull: 'flag' } as const
const pageItems = useNavigationItems()
const statisticsHref = pageItems.find((item) => item.page === 'statistics')!.href
// Nextcloud names the logged-in user on the page's head, as @nextcloud/auth reads it.
useNavigationChoice(props.storage, props.viewportWidth, props.user === undefined ? (document.head.dataset.user ?? null) : props.user)

const version = readAppVersion()

/** NcAppNavigation closes only through this event, as NcAppNavigationItem does for router links. */
function closeOnNarrowScreen() {
	if (isMobile.value) {
		emitEvent('toggle-navigation', { open: false })
	}
}

/** Closes the navigation on a narrow screen and keeps the entry's `#` out of the address, which reads as leaving the cull (BROWSE-006.13). */
function choose(event: Event) {
	event.preventDefault()
	closeOnNarrowScreen()
}

/** Opens the settings at *About* and closes the navigation on a narrow screen (APP-001.41). */
function openAbout() {
	closeOnNarrowScreen()
	emit('openSettings', ABOUT_SECTION)
}

/** The page of a job that has one; a move has none. */
const JOB_PAGES: Readonly<Partial<Record<JobKind, Page>>> = { similarity: 'similarity', 'orphaned-sidecars': 'orphaned-sidecars', duplicates: 'duplicates', 'duplicates-cleanup': 'duplicates', 'selection-folders-scan': 'selection-folders', 'selection-folders-tag': 'selection-folders', 'selection-folders-trash': 'selection-folders', 'selection-folders-move': 'selection-folders' }

/** Opens the page of a job; a job without one shows its own view through the job list. */
function openJob(kind: JobKind) {
	const page = JOB_PAGES[kind]
	if (page !== undefined) {
		closeOnNarrowScreen()
		emit('openPage', page)
	}
}

/** Opens a page shown inside the app; a page of its own follows its link. */
function openInApp(page: Page) {
	if (props.inAppPages.includes(page)) {
		closeOnNarrowScreen()
		emit('openPage', page)
	}
}
</script>

<template>
	<NcAppNavigation
		:ariaLabel="t('honeycomb', 'honeycomb navigation')"
		:class="{ 'app-navigation--jobs-running': (props.jobs?.running.value ?? 0) > 0 }">
		<template #list>
			<li v-if="props.offersImmich">
				<SourceSwitcher :source="props.source" @choose="emit('chooseSource', $event)" />
			</li>
			<template v-if="props.source === 'immich'">
				<ImmichConnections
					:connections="props.connections"
					:connectionId="props.connectionId"
					@open="closeOnNarrowScreen(); emit('openConnection', $event)"
					@details="closeOnNarrowScreen(); emit('connectionDetails')" />
				<ImmichAlbums
					v-if="props.connectionId !== null && props.albums !== null"
					:list="props.albums.list.value"
					:summaries="props.albums.summaries.value"
					:albumId="props.albumId"
					:tally="props.albums.tally?.value"
					@open="closeOnNarrowScreen(); emit('openAlbum', $event)"
					@more="props.albums.more()"
					@retry="props.albums.retry()" />
			</template>
			<template v-else>
				<NcAppNavigationItem :name="t('honeycomb', 'Folders')" v-bind="tip(t('honeycomb', 'Folders'))" @click="choose($event); emit('openFolders')">
					<template #icon>
						<AppIcon name="folders" />
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem
					v-for="view in VIEWS"
					:key="view"
					:name="viewEntryName(view)"
					:title="viewEntryTitle(view)"
					:active="props.modes.shown === view"
					v-bind="!isMobile && props.modes.words[view] !== null ? { ...tip(viewEntryTitle(view)), ariaDescription: props.modes.words[view]! } : tip(viewEntryTitle(view))"
					@click="choose($event); emit('chooseView', view)">
					<template #icon>
						<AppIcon :name="VIEW_ICONS[view]" />
					</template>
					<template v-if="!isMobile && props.modes.words[view] !== null" #counter>
						<span class="app-navigation__target" aria-hidden="true">{{ props.modes.words[view] }}</span>
					</template>
				</NcAppNavigationItem>
				<NcAppNavigationItem
					:name="t('honeycomb', 'Folder')"
					class="app-navigation__action"
					v-bind="tip(t('honeycomb', 'Folder'))"
					@click="choose($event); emit('chooseFolders')">
					<template #icon>
						<AppIcon name="folder" />
					</template>
				</NcAppNavigationItem>
			</template>
			<NcAppNavigationItem
				v-for="item in pageItems"
				:key="item.page"
				:name="item.name"
				v-bind="props.inAppPages.includes(item.page) ? tip(item.name) : { ...tip(item.name), href: item.href }"
				:active="item.page === props.page"
				@click="openInApp(item.page)">
				<template #icon>
					<AppIcon :name="item.icon" />
				</template>
			</NcAppNavigationItem>
			<template v-if="props.source === 'nextcloud'">
				<NcAppNavigationCaption :name="t('honeycomb', 'Recent')" />
				<li v-if="props.items.length > 0" class="app-navigation__recent">
					<RecentFolderSets
						:items="props.items"
						@open="closeOnNarrowScreen(); emit('openRecent', $event)" />
				</li>
				<li v-else class="app-navigation__empty">
					{{ t('honeycomb', 'Folder sets you cull show here.') }}
				</li>
			</template>
			<li v-if="props.hintYear !== null" class="app-navigation__hint">
				<a :href="statisticsHref" v-bind="tip(t('honeycomb', 'See the year in review on the statistics page.'))" @click="closeOnNarrowScreen()">
					<strong>{{ t('honeycomb', 'Your {year} in honeycomb', { year: String(props.hintYear) }) }}</strong>
					<span>{{ t('honeycomb', 'See the year in review on the statistics page.') }}</span>
				</a>
				<NcButton
					variant="tertiary"
					:ariaLabel="t('honeycomb', 'Close')"
					v-bind="tip(t('honeycomb', 'Close'))"
					@click="emit('closeHint')">
					<template #icon>
						<AppIcon name="close" />
					</template>
				</NcButton>
			</li>
		</template>
		<template #footer>
			<ul class="app-navigation__footer">
				<JobsIndicator
					v-if="props.jobs !== null"
					:jobs="props.jobs"
					:narrow="isMobile"
					@open="openJob($event)" />
				<NcAppNavigationItem :name="t('honeycomb', 'Settings')" v-bind="tip(t('honeycomb', 'Settings'))" @click="choose($event); emit('openSettings')">
					<template #icon>
						<AppIcon name="settings" />
					</template>
				</NcAppNavigationItem>
				<li v-if="version !== null" class="app-navigation__version">
					<button
						type="button"
						:aria-label="t('honeycomb', 'About honeycomb {version}', { version: version.honeycomb })"
						v-bind="tip(t('honeycomb', 'About honeycomb {version}', { version: version.honeycomb }))"
						@click="openAbout()">
						{{ versionLabel(version) }}
					</button>
				</li>
			</ul>
		</template>
	</NcAppNavigation>
</template>

<style scoped>
.app-navigation__target {
	display: block;
	max-width: 120px;
	overflow: hidden;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	font-weight: normal;
	text-overflow: ellipsis;
	white-space: nowrap;
}

[aria-current="page"] .app-navigation__target {
	color: inherit;
}

.app-navigation__version button {
	display: flex;
	align-items: center;
	width: 100%;
	min-height: var(--default-clickable-area);
	padding-block: 0;
	padding-inline: calc(3 * var(--default-grid-baseline));
	border: 0;
	background: none;
	color: var(--color-text-maxcontrast);
	font-size: 13px;
	text-align: start;
	cursor: pointer;
}

.app-navigation__recent,
.app-navigation__footer {
	list-style: none;
	margin: 0;
	padding: 0;
}

.app-navigation__hint {
	display: flex;
	align-items: flex-start;
	list-style: none;
	margin: var(--default-grid-baseline);
	padding: var(--default-grid-baseline) var(--default-grid-baseline) var(--default-grid-baseline) calc(2 * var(--default-grid-baseline));
	border-radius: var(--border-radius-element);
	background: var(--color-primary-element-light);
}

.app-navigation__hint a {
	display: flex;
	flex: 1;
	flex-direction: column;
	color: inherit;
	text-decoration: none;
}

.app-navigation__hint span {
	color: var(--color-text-maxcontrast);
}

.app-navigation__empty {
	list-style: none;
	padding: var(--default-grid-baseline) calc(3 * var(--default-grid-baseline));
	color: var(--color-text-maxcontrast);
}
</style>
