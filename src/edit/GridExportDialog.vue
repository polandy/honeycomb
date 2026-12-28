<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { useGridExport } from './use-grid-export.ts'

import ExportDialog from './ExportDialog.vue'
import ExportManyDialog from './ExportManyDialog.vue'

const props = defineProps<{
	/** The export of the grid's selection. */
	exporting: ReturnType<typeof useGridExport>
}>()

const { one, many } = props.exporting
</script>

<template>
	<ExportDialog v-if="one !== null" :exporting="one" />
	<ExportManyDialog v-else-if="many !== null" :exporting="many" />
</template>
