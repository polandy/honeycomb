// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createRenderer } from '../../../src/edit/renderer.ts'
import { canEdit, EditingUnavailableError } from '../../../src/edit/webgl-support.ts'
import { fakeWebGl } from './fake-webgl.ts'

/** A canvas whose WebGL2 context is the given one. */
function canvasWith(context: object | null): HTMLCanvasElement {
	return Object.assign(document.createElement('canvas'), { getContext: (kind: string) => kind === 'webgl2' ? context : {} })
}

describe('canEdit', () => {
	// spec: EDIT-002.12
	it('is false without WebGL2, where a renderer throws the typed error', () => {
		expect(canEdit(canvasWith(null))).toBe(false)
		expect(() => createRenderer(canvasWith(null))).toThrow(EditingUnavailableError)
	})

	it('is true with WebGL2 and gives the context it tried back', () => {
		const loseContext = vi.fn()
		const getExtension = vi.fn(() => ({ loseContext }))

		expect(canEdit(canvasWith({ getExtension, isContextLost: () => false }))).toBe(true)
		expect(getExtension).toHaveBeenCalledExactlyOnceWith('WEBGL_lose_context')
		expect(loseContext).toHaveBeenCalledOnce()
	})

	it('is true where the browser cannot give a context back', () => {
		expect(canEdit(canvasWith({ getExtension: () => null, isContextLost: () => false }))).toBe(true)
	})

	// spec: EDIT-002.12
	it('is false when the browser hands out a context that is already lost', () => {
		const fake = fakeWebGl()
		fake.loseSilently()

		expect(canEdit(fake.canvas)).toBe(false)
		expect(() => createRenderer(fake.canvas)).toThrow(EditingUnavailableError)
	})
})
