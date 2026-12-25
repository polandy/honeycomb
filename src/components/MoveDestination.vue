<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { Folder } from '../api/index.ts'
import type { FolderSet } from '../logic/folder-set.ts'
import type { MoveFlow } from '../move/move-flow.ts'

import { computed, useTemplateRef } from 'vue'
import FolderTree from './FolderTree.vue'
import MoveFolderPattern from './MoveFolderPattern.vue'
import MoveJobCode from './MoveJobCode.vue'
import MoveLanding from './MoveLanding.vue'
import NewFolder from './NewFolder.vue'
import { folderName, parentName } from '../logic/move-targets.ts'
import { fireAndLog } from '../shared/fire-and-log.ts'
import { t } from '../shared/l10n.ts'
import { tip } from '../shared/tooltip-flow.ts'

const props = defineProps<{
	flow: MoveFlow
	folderSet: FolderSet
	listFolders: (path: string) => Promise<Folder[]>
	createFolder: (parent: string, name: string) => Promise<{ name: string, path: string }>
}>()

const flow = props.flow
const tree = useTemplateRef('tree')
const ticked = computed(() => (flow.target.value === null ? [] : [flow.target.value]))

/** Lists the folder just created and chooses it as the target (MOVE-005.13). */
async function onCreated({ parent, path }: { parent: string, path: string }) {
	await tree.value?.reveal(parent)
	flow.choose(path)
}
</script>

<template>
	<div class="move-destination">
		<section class="move-destination__folder">
			<h3>{{ t('honeycomb', 'Folder') }}</h3>
			<div
				v-if="flow.chips.value.length > 0"
				class="move-dialog__to"
				role="group"
				:aria-label="t('honeycomb', 'Recent folders')">
				<button
					v-for="chip in flow.chips.value"
					:key="chip.path"
					type="button"
					class="move-dialog__chip"
					:aria-pressed="flow.target.value === chip.path"
					v-bind="tip(`/${chip.path}`, String(chip.key))"
					@click="flow.choose(chip.path)">
					<kbd>{{ chip.key }}</kbd>{{ chip.favourite ? '★ ' : '' }}{{ folderName(chip.path) }}<small>{{ parentName(chip.path) }}</small>
				</button>
			</div>
			<div class="move-destination__tools">
				<NewFolder :parent="flow.target.value ?? ''" :create="props.createFolder" @created="fireAndLog(onCreated($event), 'Could not show the new folder')" />
				<button
					v-if="flow.target.value !== null"
					type="button"
					class="move-dialog__favourite"
					:aria-pressed="flow.favourite.value"
					v-bind="tip(flow.favourite.value ? t('honeycomb', '★ Favourite') : t('honeycomb', '☆ Add to favourites'))"
					@click="flow.toggleFavourite()">
					{{ flow.favourite.value ? t('honeycomb', '★ Favourite') : t('honeycomb', '☆ Add to favourites') }}
				</button>
			</div>
			<div class="move-destination__tree">
				<FolderTree
					ref="tree"
					:ticked="ticked"
					:listFolders="props.listFolders"
					single
					:blocked="props.folderSet.paths"
					@toggle="flow.choose($event)" />
			</div>
		</section>
		<MoveLanding v-if="flow.target.value !== null" :flow="flow" />
		<section class="move-destination__job">
			<h3>{{ t('honeycomb', 'Job code') }}</h3>
			<MoveJobCode :flow="flow" />
		</section>
		<MoveFolderPattern :flow="flow" />
	</div>
</template>

<style scoped>
.move-destination {
	display: flex;
	flex-direction: column;
	gap: calc(var(--default-grid-baseline) * 4);
}

.move-destination h3 {
	margin: 0 0 calc(var(--default-grid-baseline) * 2);
	font-size: 1em;
}

.move-destination__tools {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	gap: calc(var(--default-grid-baseline) * 2);
	margin: calc(var(--default-grid-baseline) * 2) 0;
}

.move-destination__tree {
	max-height: 40vh;
	overflow-y: auto;
	border: 1px solid var(--color-border);
	border-radius: var(--border-radius-element, var(--border-radius-large));
}
</style>

<style scoped src="./move-dialogs.css" />
