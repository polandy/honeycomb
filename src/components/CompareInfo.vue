<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ExifRow, ExifRowId } from '../logic/compare-exif.ts'

import { t } from '../shared/l10n.ts'

const props = defineProps<{
	/** The EXIF rows of A and B. */
	rows: readonly ExifRow[]
}>()

const LETTERS = ['A', 'B'] as const
const DIFFERS_MARK = '≠'

const HEADINGS: Readonly<Record<ExifRowId, string>> = {
	time: t('honeycomb', 'Time'),
	exposure: t('honeycomb', 'Exposure'),
	aperture: t('honeycomb', 'Aperture'),
	iso: t('honeycomb', 'ISO'),
	focal: t('honeycomb', 'Focal length'),
	camera: t('honeycomb', 'Camera'),
}
</script>

<template>
	<table class="compare-two__info">
		<thead>
			<tr>
				<td />
				<th v-for="letter in LETTERS" :key="letter" scope="col">
					{{ letter }}
				</th>
				<td />
			</tr>
		</thead>
		<tbody>
			<tr v-for="row in props.rows" :key="row.id" :class="{ 'compare-two__differs': row.differs }">
				<th scope="row">
					{{ HEADINGS[row.id] }}
				</th>
				<td v-for="(value, side) in row.values" :key="side" class="compare-two__value">
					{{ value }}
				</td>
				<td class="compare-two__mark">
					<template v-if="row.differs">
						<span aria-hidden="true">{{ DIFFERS_MARK }}</span>
						<span class="hidden-visually">{{ t('honeycomb', 'differs') }}</span>
					</template>
				</td>
			</tr>
		</tbody>
	</table>
</template>

<style scoped>
.compare-two__info {
	border-collapse: collapse;
	font-variant-numeric: tabular-nums;
}

.compare-two__info th,
.compare-two__info td {
	padding: 2px 12px 2px 0;
	text-align: start;
}

.compare-two__info tbody th {
	color: var(--color-text-maxcontrast);
	font-weight: normal;
}

.compare-two__differs td {
	background: var(--color-warning-hover, var(--color-background-dark));
	font-weight: bold;
}
</style>
