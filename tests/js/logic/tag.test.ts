// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from 'vitest'
import { changedTags, combinedChange, hasEveryTag, leafOf, sortedTags, storableTags, tagOf, withTagRows } from '../../../src/logic/tag.ts'

describe('tagOf', () => {
	// spec: XMP-004.1
	it.each([
		[' Places / Italy /Bolzano ', 'Places/Italy/Bolzano'],
		['Anna', 'Anna'],
	])('makes %j the tag %j', (typed, tag) => {
		expect(tagOf(typed)).toBe(tag)
	})

	// spec: XMP-004.1
	it.each(['Places//Italy', 'a|b', '   ', '', 'Places/'])('refuses %j', (typed) => {
		expect(tagOf(typed)).toBeNull()
	})

	// spec: TAGS-003.15
	it.each([
		['An\u0001na', 'Anna'],
		['Places/ \u001FLisbon\uFFFF', 'Places/Lisbon'],
		['Ana \u{1F600}', 'Ana \u{1F600}'],
	])('drops the characters XML forbids from %j', (typed, tag) => {
		expect(tagOf(typed)).toBe(tag)
	})

	// spec: TAGS-003.15
	it.each(['\u0001\u0002', 'Places/\uFFFF'])('refuses %j, a name of only characters XML forbids', (typed) => {
		expect(tagOf(typed)).toBeNull()
	})
})

describe('leafOf', () => {
	// spec: XMP-004.2
	it.each([
		['Places/Italy/Dolomites', 'Dolomites'],
		['Anna', 'Anna'],
	])('takes the last name of %j', (tag, leaf) => {
		expect(leafOf(tag)).toBe(leaf)
	})
})

describe('sortedTags', () => {
	it('keeps each tag once, in code-unit order', () => {
		expect(sortedTags(['b', 'B', 'a', 'b'])).toEqual(['B', 'a', 'b'])
	})
})

describe('changedTags', () => {
	// spec: TAGS-002.7
	it('removes the removed tags and adds the added ones, sorted', () => {
		expect(changedTags(['Places/Lisbon', 'People/Anna'], { added: ['Events/Wedding', 'People/Anna'], removed: ['Places/Lisbon'] })).toEqual(['Events/Wedding', 'People/Anna'])
	})
})

describe('combinedChange', () => {
	// spec: XMP-003.16
	it('changes tags as the two changes do one after the other', () => {
		const first = { added: ['Events/Wedding', 'Kids'], removed: ['Places/Lisbon', 'People/Anna'] }
		const then = { added: ['People/Anna'], removed: ['Kids'] }
		const tags = ['Kids', 'People/Anna', 'Places/Lisbon', 'Places/Porto']

		expect(changedTags(tags, combinedChange(first, then))).toEqual(changedTags(changedTags(tags, first), then))
		expect(combinedChange(first, then)).toEqual({ added: ['Events/Wedding', 'People/Anna'], removed: ['Kids', 'Places/Lisbon'] })
	})
})

describe('storableTags', () => {
	// spec: TAGS-002.5
	it('leaves out a tag over 255 characters and the tags beyond the first 100 in sort order', () => {
		const long = 'x'.repeat(256)
		const many = Array.from({ length: 101 }, (_, index) => `t${String(index).padStart(3, '0')}`)

		expect(storableTags(['b', long, 'a', 'y'.repeat(255)])).toEqual({ kept: ['a', 'b', 'y'.repeat(255)], leftOut: [long] })
		expect(storableTags(many)).toEqual({ kept: many.slice(0, 100), leftOut: ['t100'] })
	})
})

describe('withTagRows', () => {
	const before = new Map([[1, ['a']], [2, ['b']]])

	it('sets each row and drops the file of an empty one', () => {
		expect(withTagRows(before, [{ fileId: 1, tags: [] }, { fileId: 3, tags: ['c'] }])).toEqual(new Map([[2, ['b']], [3, ['c']]]))
	})
})

describe('hasEveryTag', () => {
	// spec: TAGS-004.1
	it('needs every chosen tag, and nothing chosen passes all', () => {
		expect(hasEveryTag(['Anna', 'Sunrise'], ['Sunrise', 'Anna'])).toBe(true)
		expect(hasEveryTag(['Anna'], ['Sunrise', 'Anna'])).toBe(false)
		expect(hasEveryTag([], [])).toBe(true)
	})

	// spec: TAGS-004.2
	it('matches a chosen parent by the tag itself or one beneath it, not by a longer name', () => {
		expect(hasEveryTag(['Places/Italy'], ['Places/Italy'])).toBe(true)
		expect(hasEveryTag(['Places/Italy/Dolomites'], ['Places/Italy'])).toBe(true)
		expect(hasEveryTag(['Places/Italy/Dolomites'], ['Places'])).toBe(true)
		expect(hasEveryTag(['Places/Italyx'], ['Places/Italy'])).toBe(false)
		expect(hasEveryTag(['Places'], ['Places/Italy'])).toBe(false)
	})
})
