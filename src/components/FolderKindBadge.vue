<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { FolderKind } from '../logic/folder-pairs.ts'

import { kindText } from '../duplicates/folder-pairs-text.ts'

const props = defineProps<{
	kind: FolderKind
}>()
</script>

<template>
	<span class="folder-kind" :class="`folder-kind--${props.kind}`">{{ kindText(props.kind) }}</span>
</template>

<style scoped>
.folder-kind {
	display: inline-block;
	padding: 0 calc(2 * var(--default-grid-baseline));
	border: 1px solid var(--color-border-maxcontrast);
	border-left-width: calc(var(--default-grid-baseline));
	border-radius: var(--border-radius-pill);
	background: var(--color-background-dark);
	color: var(--color-main-text);
	font-size: 0.85em;
	white-space: nowrap;
}

.folder-kind--trip {
	border-left-color: var(--color-success);
}

.folder-kind--backup,
.folder-kind--export,
.folder-kind--import {
	border-left-color: var(--color-warning);
}

.folder-kind--selection,
.folder-kind--slideshow {
	border-left-color: var(--color-primary-element);
}
</style>
