<!--
  - SPDX-FileCopyrightText: 2026 honeycomb contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->
<script setup lang="ts">
import type { ComparePhase } from '../loupe/use-lookalike-compare.ts'

import NcButton from '@nextcloud/vue/components/NcButton'
import { COMPARE_PHASE } from '../loupe/use-lookalike-compare.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { blockedTip } from '../shared/tooltip-flow.ts'

/** The photos not compared yet and the button that queues the server hash run for them (LOUPE-005.26, .27). */
const props = defineProps<{
	count: number
	/** Whether a folder can be queued; photos outside the library roots cannot. */
	canCompare: boolean
	phase: ComparePhase
}>()
const emit = defineEmits<{ compare: [] }>()
</script>

<template>
	<p class="lookalike-compare" data-lookalike-compare>
		<template v-if="props.phase === COMPARE_PHASE.RUNNING">
			{{ n('honeycomb', 'Comparing {count} photo on the server. The group updates when it is done.', 'Comparing {count} photos on the server. The group updates when it is done.', props.count, { count: formatNumber(props.count) }, PLAIN_TEXT) }}
		</template>
		<template v-else>
			{{ n('honeycomb', '{count} photo not compared yet.', '{count} photos not compared yet.', props.count, { count: formatNumber(props.count) }, PLAIN_TEXT) }}
			<NcButton
				v-if="props.canCompare"
				variant="secondary"
				v-bind="blockedTip(t('honeycomb', 'Compare them'), props.phase === COMPARE_PHASE.QUEUING ? t('honeycomb', 'Queuing…') : null)"
				@click="emit('compare')">
				{{ props.phase === COMPARE_PHASE.QUEUING ? t('honeycomb', 'Queuing…') : t('honeycomb', 'Compare them') }}
			</NcButton>
		</template>
		<span v-if="props.phase === COMPARE_PHASE.FAILED" class="lookalike-compare__failed" role="alert">
			{{ t('honeycomb', 'Could not start the comparison. Try again.') }}
		</span>
	</p>
</template>

<style scoped>
.lookalike-compare {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
	color: var(--color-text-maxcontrast);
}

.lookalike-compare__failed {
	color: var(--color-error-text);
}
</style>
