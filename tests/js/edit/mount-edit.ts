// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Component } from 'vue'
import type { CopyActions, EditEntry } from '../../../src/edit/edit-button.ts'
import type { EditContext } from '../../../src/edit/edit-context.ts'
import type { EditSource } from '../../../src/edit/edit-source.ts'
import type { Size } from '../../../src/logic/loupe-zoom.ts'
import type { Faults } from './fake-webgl.ts'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, vi } from 'vitest'
import { defineComponent, h, ref, shallowReactive } from 'vue'
import { provideEditEntry } from '../../../src/edit/edit-button.ts'
import { EDIT_CONTEXT } from '../../../src/edit/edit-context.ts'
import { buildAux } from '../../../src/logic/edit/aux.ts'
import { ActionsStub, DialogStub } from '../components/stubs.ts'
import { fakeWebGl } from './fake-webgl.ts'

const mounted: { unmount: () => void }[] = []
let frames: (() => void)[] = []

/** Lets the test run the browser's frames by hand, and closes what it mounted. */
export function withFrames() {
	beforeEach(() => {
		frames = []
		vi.stubGlobal('requestAnimationFrame', (run: () => void) => frames.push(run))
		vi.stubGlobal('cancelAnimationFrame', (id: number) => void (frames[id - 1] = () => undefined))
	})
	afterEach(() => {
		mounted.splice(0).forEach((wrapper) => wrapper.unmount())
		vi.unstubAllGlobals()
		vi.restoreAllMocks()
	})
}

/** Runs the frames asked for so far. */
export function runFrames(): number {
	const due = frames
	frames = []
	due.forEach((run) => run())
	return due.length
}

/** Gives every canvas a WebGL2 context that records, or none for `null`. */
export function useWebGl(faults: Faults | null = {}) {
	const fake = fakeWebGl(faults ?? {})
	const context = fake.canvas.getContext('webgl2')
	vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((kind: string) => (faults !== null && kind === 'webgl2' ? context : null)) as never)
	return fake
}

/** A grey source of the size, as the loads give it. */
export function greySource(size: Size): EditSource {
	const pixels: ImageBitmap = { ...size, close: () => undefined }
	return { kind: 'rendered', ...size, pixels, aux: buildAux({ source: { kind: 'rendered' }, width: 1, height: 1, data: Float32Array.from([0.5, 0.5, 0.5]) }) }
}

/** Mounts the component below a parent with the edit context and the loupe's way into Edit, with props a test may change. */
export function mountWithEdit<C extends Component>(component: C, props: Record<string, unknown>, { context = null, entry = null, slots, provide = {}, stubs = {} }: { context?: EditContext | null, entry?: EditEntry | null, stubs?: Record<string, Component>, slots?: Record<string, (slot: never) => unknown>, provide?: Record<symbol, unknown> } = {}) {
	const live = shallowReactive({ ...props })
	const Parent = defineComponent({
		setup() {
			if (entry !== null) {
				provideEditEntry(entry)
			}
			return () => h(component, live, slots)
		},
	})
	const parent = mount(Parent, { attachTo: document.body, global: { stubs: { NcDialog: DialogStub, NcActions: ActionsStub, ...stubs }, provide: { ...provide, ...(context === null ? {} : { [EDIT_CONTEXT as symbol]: context }) } } })
	mounted.push(parent)
	return { wrapper: parent.findComponent(component), live, close: () => mounted.splice(mounted.indexOf(parent), 1).forEach((each) => each.unmount()) }
}

/** Copy and paste of the shown photo, which record what was taken; each blocked by its reason. */
export function copyActions(taken: string[] = [], { paste = null, next = null }: { paste?: string | null, next?: string | null } = {}): CopyActions {
	return { pasteBlocked: ref(paste), nextBlocked: ref(next), copy: () => void taken.push('copy'), paste: () => void taken.push('paste'), copyNext: () => void taken.push('copyNext') }
}

/** The loupe's way into Edit, which records that it was taken. */
export function editEntry({ offered = true, editable = true, inMenu = false, copying = copyActions() } = {}) {
	const opened: string[] = []
	const entry: EditEntry = { offered: ref(offered), editable: ref(editable), inMenu: ref(inMenu), copying, open: () => void opened.push('open'), exportCopy: () => void opened.push('export') }
	return { entry, opened }
}

/** A stage of 300 × 300 CSS pixels that a test can resize. */
export function fakeStageSize(width = 300, height = 300) {
	const watchers = new Set<(width: number, height: number) => void>()
	return {
		observeSize: (_element: Element, onSize: (width: number, height: number) => void) => {
			watchers.add(onSize)
			onSize(width, height)
			return () => void watchers.delete(onSize)
		},
		resize: (nextWidth: number, nextHeight: number) => watchers.forEach((onSize) => onSize(nextWidth, nextHeight)),
		watchers,
	}
}
