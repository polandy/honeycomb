// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { EmbeddedXmpAnswer } from '../logic/embedded-xmp.ts'
import type { SidecarLookupAnswer, SidecarSaveAnswer, SidecarSaveItem } from '../logic/sidecar-sync.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { KEEPALIVE_QUOTA, packRequests, SAVE_PACK_LIMITS } from '../logic/request-chunks.ts'
import { API, ApiResponseError, inPacks, isRecord } from './core.ts'

/** The most bytes handed to `String.fromCharCode` at once, well under the engines' argument limits. */
const CHARACTER_CHUNK = 0x8000

const HTTP_BAD_REQUEST = 400
/** The `reason` of a save refused because a sidecar's content is no XMP packet. */
const NOT_XMP = 'not-xmp'

/** The bytes, ETag, size and mtime of each sidecar, or why it could not be read, in the order asked, packed by the listed `sizes`; ids the server deferred are asked again in the next round (ADR 0017, ADR 0032, XMP-002.20). */
export async function lookupSidecars(fileIds: readonly number[], sizes: ReadonlyMap<number, number> = new Map()): Promise<SidecarLookupAnswer[]> {
	const results = new Map<number, SidecarLookupAnswer>()
	const deferredBefore = new Set<number>()
	let pending = [...fileIds]
	while (pending.length > 0) {
		const deferred: number[] = []
		for (const batch of packRequests(pending, (fileId) => sizes.get(fileId) ?? 0)) {
			const answers = answersOf(await axios.post<unknown>(generateUrl(`${API}/sidecars/lookup`), { fileIds: batch }), 'sidecars', batch.length)
			answers.forEach((answer, index) => {
				const fileId = batch[index]!
				if (answer.result !== 'deferred') {
					results.set(fileId, lookupAnswerOf(answer))
				} else if (batch.length === 1 && deferredBefore.has(fileId)) {
					results.set(fileId, { result: 'failed' })
				} else {
					deferredBefore.add(fileId)
					deferred.push(fileId)
				}
			})
		}
		pending = deferred
	}
	return fileIds.map((fileId) => results.get(fileId) as SidecarLookupAnswer)
}

/** The lookup answer of the wire form of one sidecar. */
function lookupAnswerOf(answer: Record<string, unknown>): SidecarLookupAnswer {
	return (answer.result === 'read' ? { result: 'read', bytes: fromBase64(answer.content as string), etag: answer.etag, size: answer.size, mtime: answer.mtime } : { result: answer.result }) as SidecarLookupAnswer
}

/** The XMP packet each JPEG embeds, or why there is none, in the order asked (ADR 0023). */
export async function lookupEmbeddedXmp(fileIds: readonly number[]): Promise<EmbeddedXmpAnswer[]> {
	const answers = await inPacks(packRequests(fileIds, () => 0), async (batch) => answersOf(await axios.post<unknown>(generateUrl(`${API}/embedded-xmp/lookup`), { fileIds: batch }), 'packets', batch.length))
	return answers.map((answer) => (answer.result === 'read' ? { result: 'read', bytes: fromBase64(answer.content as string) } : { result: answer.result }) as EmbeddedXmpAnswer)
}

/** Saves each sidecar, existing ones only unchanged since read, and answers each one's result in order; the packs are sent together, those within the `keepalive` quota as `keepalive` so a hiding page still sends them (ADR 0017, XMP-003.53). */
export async function saveSidecars(items: readonly SidecarSaveItem[], limits = SAVE_PACK_LIMITS): Promise<SidecarSaveAnswer[]> {
	const packs = packRequests(items, ({ bytes }) => bytes.length, limits)
	let quota = KEEPALIVE_QUOTA
	const answers = await Promise.all(packs.map((batch) => {
		const body = JSON.stringify({ sidecars: batch.map(({ bytes, ...item }) => ({ ...item, content: toBase64(bytes) })) })
		const size = new TextEncoder().encode(body).length
		const keepalive = size <= quota
		if (keepalive) {
			quota -= size
		}
		return saveBody(body, batch.length, keepalive)
	}))
	return answers.flat() as SidecarSaveAnswer[]
}

/** One pack as a PUT, which axios cannot send as `keepalive`, with the request token Nextcloud names on the page's head. */
async function saveBody(body: string, sent: number, keepalive: boolean): Promise<Record<string, unknown>[]> {
	let response: Response
	try {
		response = await fetch(generateUrl(`${API}/sidecars`), {
			method: 'PUT',
			keepalive,
			headers: { 'Content-Type': 'application/json', requesttoken: document.head.dataset.requesttoken ?? '' },
			body,
		})
	} catch (error) {
		throw new ApiResponseError('The sidecars could not be sent.', { cause: error })
	}
	if (response.status === HTTP_BAD_REQUEST && await isNotXmp(response)) {
		return Array.from({ length: sent }, () => ({ result: 'failed' }))
	}
	if (!response.ok) {
		throw new ApiResponseError(`The sidecars were refused with status ${response.status}.`)
	}
	return answersOf({ data: await response.json() }, 'sidecars', sent)
}

/** Whether a `400` answer refuses the content as no XMP packet; the server wrote nothing. */
async function isNotXmp(response: Response): Promise<boolean> {
	const body: unknown = await response.json().catch(() => null)
	return isRecord(body) && body.error === 'request' && body.reason === NOT_XMP
}

/** The answers under `key` of a response, one per item sent. */
function answersOf({ data }: { data: unknown }, key: 'sidecars' | 'packets', sent: number): Record<string, unknown>[] {
	const answers = isRecord(data) ? data[key] : undefined
	if (!Array.isArray(answers) || answers.length !== sent) {
		throw new ApiResponseError(`The ${key} response came without an answer for each file; check the server's version.`)
	}
	return answers as Record<string, unknown>[]
}

/** The bytes in base64, as the sidecar endpoints carry them. */
function toBase64(bytes: Uint8Array): string {
	let binary = ''
	for (let start = 0; start < bytes.length; start += CHARACTER_CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(start, start + CHARACTER_CHUNK))
	}
	return btoa(binary)
}

/** The bytes of base64 text. */
function fromBase64(text: string): Uint8Array {
	return Uint8Array.from(atob(text), (character) => character.charCodeAt(0))
}
