// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { CullWrite } from '../../../src/cull/cull-core.ts'
import type { DecisionIntent } from '../../../src/logic/decision-change.ts'
import type { Decision } from '../../../src/logic/decision.ts'
import type { PictureId } from '../../../src/logic/picture-id.ts'

import { describe, expect, it } from 'vitest'
import { useCullSteps } from '../../../src/cull/cull-core.ts'
import { withRows } from '../../../src/logic/decision-change.ts'
import { COLOUR_LABELS, FLAGS, pictureDecision, UNDECIDED } from '../../../src/logic/decision.ts'
import { generator } from '../seeded.ts'
import { pairedPictures } from './scale-fixture.ts'

/** 2,500 pairs: a select-all changes 5,000 rows. */
const listing = pairedPictures(2500)
const STEPS = 30

/** An intent a seeded generator draws. */
function randomIntent(pick: (bound: number) => number): DecisionIntent {
	const intents: DecisionIntent[] = [
		{ kind: 'rating', rating: pick(6) },
		{ kind: 'flag', flag: FLAGS[pick(FLAGS.length)]! },
		{ kind: 'colourLabel', colourLabel: COLOUR_LABELS[pick(COLOUR_LABELS.length)]! },
		{ kind: 'keepRaw' },
	]
	return intents[pick(intents.length)]!
}

/** Every picture's decision as the decisions by file id give it. */
const shown = (decisions: ReadonlyMap<PictureId, Decision>) => listing.map((picture) => pictureDecision(picture, decisions))

describe('undo and redo across 5,000 rows', () => {
	it('restore exactly the decisions the copying withRows gives, and hand each write the decisions its rows held', () => {
		const pick = generator(0x150)
		let oracle: ReadonlyMap<PictureId, Decision> = new Map()
		const writes: CullWrite[] = []
		const steps = useCullSteps({ storedOf: () => UNDECIDED, write: (write) => writes.push(write), effects: () => undefined })
		const states = [shown(oracle)]
		for (let index = 0; index < STEPS; index++) {
			const start = pick(listing.length)
			const targets = index % 10 === 0 ? listing : listing.slice(start, start + pick(500) + 1)
			const step = steps.decide(randomIntent(pick), targets)
			if (step !== null) {
				expect(new Map([...writes.at(-1)!.before])).toEqual(new Map(step.after.flatMap(({ fileId }) => (oracle.has(fileId) ? [[fileId, oracle.get(fileId)]] : []))))
				oracle = withRows(oracle, step.after)
				states.push(shown(oracle))
			}
		}
		expect(writes[0]!.to).toHaveLength(5000)

		for (const state of states.slice(0, -1).reverse()) {
			steps.undo()
			expect(listing.map(steps.decisionOf)).toEqual(state)
		}
		for (const state of states.slice(1)) {
			steps.redo()
			expect(listing.map(steps.decisionOf)).toEqual(state)
		}
	})
})
