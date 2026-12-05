// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Decision } from '../../../../src/logic/decision.ts'
import type { Tag } from '../../../../src/logic/tag.ts'
import type { XmpPacket } from '../../../../src/logic/xmp/model.ts'

import { describe, expect, it } from 'vitest'
import { COLOUR_LABELS, FLAGS } from '../../../../src/logic/decision.ts'
import { sortedTags } from '../../../../src/logic/tag.ts'
import { sidecarDecision } from '../../../../src/logic/xmp/decision.ts'
import { LABEL_TEXTS } from '../../../../src/logic/xmp/fields.ts'
import { writeSidecar } from '../../../../src/logic/xmp/merge.ts'
import { readXmp } from '../../../../src/logic/xmp/parse.ts'
import { serializeXmp } from '../../../../src/logic/xmp/serialize.ts'
import { mergeTags, sidecarTags } from '../../../../src/logic/xmp/tags.ts'
import { CANONICAL_TIME, itemsOf, textOf } from './xmp-builders.ts'

/** Generated cases per property; the seed makes every run the same. */
const CASES = 300
const SEED = 0x96

/** A deterministic generator (mulberry32) returning integers below a bound. */
function generator(seed: number): (bound: number) => number {
	let state = seed
	return (bound) => {
		state = (state + 0x6D2B79F5) | 0
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
		return (((mixed ^ (mixed >>> 14)) >>> 0) % bound)
	}
}

type Pick = (bound: number) => number

/** One of the items. */
function oneOf<T>(pick: Pick, items: readonly T[]): T {
	return items[pick(items.length)] as T
}

function decisionOf(pick: Pick, isPair: boolean): Decision {
	return {
		rating: pick(6),
		colourLabel: pick(10) === 0 ? null : oneOf(pick, COLOUR_LABELS),
		flag: oneOf(pick, FLAGS),
		keepRaw: isPair && pick(2) === 0,
	}
}

/** Characters a keyword holds in practice: letters, accents, CJK, emoji, XML specials, quotes and a backslash. */
const NAME_CHARS = [...'abcXYZ019 éüß日本語🙂<>&"\'\\.,-_#']

/** A tag name with no separator, no edge space and at least one character. */
function nameOf(pick: Pick): string {
	const length = 1 + pick(8)
	const text = Array.from({ length }, () => oneOf(pick, NAME_CHARS)).join('').replaceAll(/\s+/g, ' ').trim()
	return text === '' ? 'x' : text
}

/** A tag of one to four names. */
function tagOf(pick: Pick): Tag {
	return Array.from({ length: 1 + pick(4) }, () => nameOf(pick)).join('/')
}

function tagsOf(pick: Pick): Tag[] {
	return sortedTags([...new Set(Array.from({ length: pick(7) }, () => tagOf(pick)))])
}

/** Reads the bytes of a sidecar written with the tags into a new sidecar. */
function writeTags(tags: readonly Tag[], base: XmpPacket, removed: readonly Tag[] = []): XmpPacket {
	return readXmp(serializeXmp(mergeTags(base, { tags, removed }), CANONICAL_TIME))
}

describe('XMP round trips with generated values', () => {
	// spec: XMP-001.30
	it('reads back the decision it wrote, for a pair and a single', () => {
		const pick = generator(SEED)
		for (let run = 0; run < CASES; run++) {
			const isPair = pick(2) === 0
			const decision = decisionOf(pick, isPair)
			const read = sidecarDecision(readXmp(writeSidecar(null, decision, isPair, CANONICAL_TIME)), isPair)
			expect(read, JSON.stringify({ isPair, decision })).toEqual(decision)
		}
	})

	// spec: XMP-001.30
	it('keeps digiKam\'s fields as digiKam reads them', () => {
		const pick = generator(SEED + 1)
		for (let run = 0; run < CASES; run++) {
			const decision = decisionOf(pick, false)
			const packet = readXmp(writeSidecar(null, decision, false, CANONICAL_TIME))
			const colour = decision.colourLabel === null ? 0 : COLOUR_LABELS.indexOf(decision.colourLabel) + 1
			const label = {
				picked: { pickLabel: '3', pick: '1', good: 'True' },
				rejected: { pickLabel: '1', pick: '-1', good: 'False' },
				unflagged: { pickLabel: undefined, pick: undefined, good: undefined },
			}[decision.flag]
			const context = JSON.stringify(decision)
			expect(textOf(packet, 'xmp:Rating'), context).toBe(String(decision.rating))
			expect(textOf(packet, 'digiKam:ColorLabel'), context).toBe(String(colour))
			expect(textOf(packet, 'xmp:Label'), context).toBe(colour === 0 ? undefined : LABEL_TEXTS[colour])
			expect(textOf(packet, 'digiKam:PickLabel'), context).toBe(label.pickLabel)
			expect(textOf(packet, 'xmpDM:pick'), context).toBe(label.pick)
			expect(textOf(packet, 'xmpDM:good'), context).toBe(label.good)
		}
	})

	// spec: XMP-001.30
	it('writes the same decision again to the same bytes', () => {
		const pick = generator(SEED + 2)
		for (let run = 0; run < CASES; run++) {
			const isPair = pick(2) === 0
			const decision = decisionOf(pick, isPair)
			const once = writeSidecar(null, decision, isPair, CANONICAL_TIME)
			expect(writeSidecar(once, decision, isPair, CANONICAL_TIME), JSON.stringify(decision)).toEqual(once)
		}
	})

	// spec: XMP-004.12
	it('reads back the tags it wrote from every field digiKam reads', () => {
		const pick = generator(SEED + 3)
		for (let run = 0; run < CASES; run++) {
			const tags = tagsOf(pick)
			const packet = writeTags(tags, readXmp(writeSidecar(null, decisionOf(pick, false), false, CANONICAL_TIME)))
			const context = JSON.stringify(tags)
			expect(sidecarTags(packet), context).toEqual(tags)
			expect(itemsOf(packet, 'digiKam:TagsList'), context).toEqual(tags.length === 0 ? undefined : tags)
			expect(itemsOf(packet, 'lr:hierarchicalSubject'), context).toEqual(tags.length === 0 ? undefined : tags.map((tag) => tag.replaceAll('/', '|')))
		}
	})

	// spec: XMP-004.12
	it('keeps the decision a tag write follows', () => {
		const pick = generator(SEED + 4)
		for (let run = 0; run < CASES; run++) {
			const isPair = pick(2) === 0
			const decision = decisionOf(pick, isPair)
			const packet = writeTags(tagsOf(pick), readXmp(writeSidecar(null, decision, isPair, CANONICAL_TIME)))
			expect(sidecarDecision(packet, isPair), JSON.stringify(decision)).toEqual(decision)
		}
	})

	// spec: XMP-004.12
	it('rewrites tags to the new set whatever the old one was', () => {
		const pick = generator(SEED + 5)
		for (let run = 0; run < CASES; run++) {
			const [before, after] = [tagsOf(pick), tagsOf(pick)]
			const first = writeTags(before, readXmp(writeSidecar(null, decisionOf(pick, false), false, CANONICAL_TIME)))
			const packet = writeTags(after, first, before.filter((tag) => !after.includes(tag)))
			expect(sidecarTags(packet), JSON.stringify({ before, after })).toEqual(after)
		}
	})
})
