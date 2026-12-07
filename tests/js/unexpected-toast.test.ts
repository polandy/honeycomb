// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import type { App as VueApp } from 'vue'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiStatusError, reportClientError } from '../../src/api/index.ts'
import { installUnexpectedToast, unexpectedToast } from '../../src/shared/unexpected-toast.ts'

vi.mock('@nextcloud/router', () => ({ generateUrl: (url: string) => `/index.php${url}` }))

afterEach(() => {
	document.body.replaceChildren()
	vi.unstubAllGlobals()
})

/** A page whose data says whether to report and the version of its scripts. */
function page(clientErrorLog: string) {
	const root = document.createElement('div')
	Object.assign(root.dataset, { clientErrorLog, version: '0.6.0' })
	document.body.append(root)
}

function raise(error: unknown) {
	const app = { config: {} } as unknown as VueApp
	const logger = { error: vi.fn() }
	installUnexpectedToast(app, logger as never, reportClientError)
	app.config.errorHandler?.(error, null, 'render function')
	return logger
}

describe('installUnexpectedToast', () => {
	// spec: APP-004.12
	it('offers the reference of an internal answer as a detail of the toast', () => {
		raise(new ApiStatusError(500, { error: 'internal', ref: 'a1b2c3d4' }, null))

		unexpectedToast.openDetails()

		expect(unexpectedToast.detailed.value?.details).toEqual(['Reference: a1b2c3d4'])
	})

	// spec: APP-004.12
	it('shows no reference for any other error', () => {
		raise(new Error('boom'))

		expect(unexpectedToast.current.value?.message).toBe('Something went wrong. Reload the page before you continue.')
		expect(unexpectedToast.current.value?.details).toBeUndefined()
	})

	// spec: APP-001.35, APP-001.37
	it('reports an error to the server only when the page data says so, and shows the toast either way', () => {
		const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
		vi.stubGlobal('fetch', fetchMock)

		page('false')
		raise(new Error('off'))
		expect(fetchMock).not.toHaveBeenCalled()
		expect(unexpectedToast.current.value?.message).toBe('Something went wrong. Reload the page before you continue.')

		document.body.replaceChildren()
		page('true')
		raise(new Error('on'))
		expect(fetchMock).toHaveBeenCalledTimes(1)
		const [url, init] = fetchMock.mock.calls[0]!
		expect(url).toBe('/index.php/apps/honeycomb/api/v1/client-errors')
		expect(JSON.parse((init as RequestInit).body as string)).toMatchObject({ name: 'Error', message: 'on', version: '0.6.0', count: 1 })
	})
})
