<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { RecentFolderSet } from '../logic/recent.ts'
import type { ResumePosition } from '../logic/resume-position.ts'

import NcListItem from '@nextcloud/vue/components/NcListItem'
import DecidedCount from './DecidedCount.vue'
import { decidedText } from '../cull/decision-text.ts'
import { folderSetName } from '../folders/recent-text.ts'

const props = defineProps<{
	items: readonly RecentFolderSet[]
}>()

const emit = defineEmits<{
	open: [position: ResumePosition]
}>()
</script>

<template>
	<ul class="recent-folder-sets">
		<!-- The key holds the count: NcListItem keeps the subname it rendered first (DECISIONS-002.24). -->
		<NcListItem
			v-for="item in props.items"
			:key="`${item.position.folderSet.paths.join('\n')}${item.position.folderSet.subfolders}:${item.decided}/${item.total}:${item.count}`"
			:name="folderSetName(item.position.folderSet)"
			:active="item.current"
			compact
			@click="emit('open', item.position)">
			<template #subname>
				<DecidedCount
					:decided="item.decided"
					:total="item.total"
					:count="item.count"
					:text="(label) => decidedText(item.decided, item.total, label)" />
			</template>
		</NcListItem>
	</ul>
</template>
