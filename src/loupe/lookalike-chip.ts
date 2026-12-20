// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { LookalikeAnswer, LookalikeChip } from '../logic/lookalikes.ts'
import type { LookalikeState } from './loupe-lookalikes.ts'

import { CHIP_KIND } from '../logic/lookalikes.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'
import { LOOKALIKE_PHASE } from './loupe-lookalikes.ts'

/** The chip for a look-up state; null while the loupe is closed. The shown photo is not counted as its own copy. */
export function lookalikeChip(state: LookalikeState<LookalikeAnswer>): LookalikeChip | null {
	switch (state.phase) {
		case LOOKALIKE_PHASE.IDLE:
			return null
		case LOOKALIKE_PHASE.WAITING:
			return { kind: CHIP_KIND.WAITING }
		case LOOKALIKE_PHASE.CHECKING:
			return { kind: CHIP_KIND.CHECKING }
		case LOOKALIKE_PHASE.FAILED:
			return { kind: CHIP_KIND.FAILED }
		case LOOKALIKE_PHASE.READY: {
			const copies = Math.max(0, (state.answer.copies?.copies.length ?? 0) - 1)
			const similar = state.answer.similar.length
			return copies === 0 && similar === 0 ? { kind: CHIP_KIND.NONE } : { kind: CHIP_KIND.FOUND, copies, similar }
		}
	}
}

/** The words of the copies, "3 copies"; empty for none. */
const copiesWords = (count: number) => (count === 0 ? [] : [n('honeycomb', '{count} copy', '{count} copies', count, { count: formatNumber(count) }, PLAIN_TEXT)])

/** The words the chip shows, the name a screen reader gets and the result said once (LOUPE-001.44). */
export function lookalikeChipText(chip: LookalikeChip): { label: string, name: string, spoken: string } {
	switch (chip.kind) {
		case CHIP_KIND.WAITING:
			return { label: '', name: '', spoken: '' }
		case CHIP_KIND.CHECKING:
			return { label: t('honeycomb', 'Checking…'), name: t('honeycomb', 'Copies and similar: checking'), spoken: '' }
		case CHIP_KIND.FAILED:
			return { label: t('honeycomb', 'Check failed'), name: t('honeycomb', 'Copies and similar: check failed, try again'), spoken: t('honeycomb', 'Check failed') }
		case CHIP_KIND.NONE:
			return { label: '', name: t('honeycomb', 'No copies or similar photos'), spoken: '' }
		case CHIP_KIND.FOUND: {
			const similar = chip.similar === 0 ? [] : [t('honeycomb', '{count} similar', { count: formatNumber(chip.similar) }, undefined, PLAIN_TEXT)]
			const spoken = [...copiesWords(chip.copies), ...(chip.similar === 0 ? [] : [n('honeycomb', '{count} similar photo', '{count} similar photos', chip.similar, { count: formatNumber(chip.similar) }, PLAIN_TEXT)])]
			const both = chip.copies > 0 && chip.similar > 0
			return {
				label: both ? t('honeycomb', '{copies} · {similar}', { copies: copiesWords(chip.copies)[0]!, similar: similar[0]! }, undefined, PLAIN_TEXT) : [...copiesWords(chip.copies), ...similar][0]!,
				name: t('honeycomb', 'Copies and similar: {found}', { found: spoken.join(', ') }, undefined, PLAIN_TEXT),
				spoken: spoken.join(', '),
			}
		}
	}
}
