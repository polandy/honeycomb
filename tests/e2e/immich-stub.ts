// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { STUB_URL } from './server.ts'

/** The error modes of the stub Immich; `null` answers normally. */
export type StubError = '429' | '5xx' | null

/** What the stub Immich remembers; each list holds upload indexes. */
export interface StubState {
	trashed?: number[]
	archived?: number[]
	favourite?: number[]
	albums?: number[]
	corrupt?: number[]
	screenshots?: number[]
	messenger?: number[]
	error?: StubError
	/** The body of every `DELETE /assets`, in order. */
	trashCalls?: { ids?: unknown, force?: unknown }[]
}

/** Sends the change to the stub's control route and returns its state. */
async function control(body?: { reset?: true, error?: StubError, albums?: number[], corrupt?: number[], screenshots?: number[], messenger?: number[] }): Promise<StubState> {
	const response = await fetch(`${STUB_URL}/__stub/state`, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) })
	if (!response.ok) {
		throw new Error(`The stub's control route answered ${response.status}`)
	}
	return await response.json() as StubState
}

/** Forgets every write and error mode of the stub Immich. */
export async function resetStub(): Promise<void> {
	await control({ reset: true })
}

/** Reads what the stub Immich remembers. */
export async function stubState(): Promise<StubState> {
	return await control()
}

/** Switches the stub's answers to the error mode; `null` ends it. */
export async function setStubError(error: StubError): Promise<void> {
	await control({ error })
}

/** Puts the uploads at the indexes in a shared album. */
export async function putInAlbum(albums: number[]): Promise<void> {
	await control({ albums })
}

/** Names the uploads at the indexes as screenshots (`Screenshot_E2E_0005`) and messenger images (`IMG-20261119-WA0008`), without camera data. */
export async function nameUploads(screenshots: number[], messenger: number[]): Promise<void> {
	await control({ screenshots, messenger })
}

/** Makes the originals of the uploads at the indexes differ from their checksum in Immich. */
export async function corruptOriginals(corrupt: number[]): Promise<void> {
	await control({ corrupt })
}
