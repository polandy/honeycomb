// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Writes the folder to export once: per fixture a copy of its sample and a sidecar with its settings (docs/dev/edit-look.md).
import type { EditSettings, InputKind } from '../../src/logic/edit/schema.ts'
import type { XmpPacket } from '../../src/logic/xmp/model.ts'

import { Buffer } from 'node:buffer'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { parseArgs } from 'node:util'
import { registry } from '../../src/logic/edit/registry.ts'
import { mergeEdit } from '../../src/logic/xmp/edit-merge.ts'
import { EMPTY_PACKET, NAMESPACE } from '../../src/logic/xmp/model.ts'
import { serializeXmp } from '../../src/logic/xmp/serialize.ts'
import { fixturesOf } from './fixtures.ts'
import { kindOf, runCommand } from './import.ts'
import { EDIT_FIXTURES, LookError, sampleFolder } from './look-check.ts'

const START_OF_IMAGE = Buffer.of(0xFF, 0xD8)
const JFIF_MARKER = Buffer.of(0xFF, 0xE0)
const XMP_MARKER = Buffer.of(0xFF, 0xE1)
const MARKER_SIZE = 2
const LENGTH_SIZE = 2
/** What starts the segment of a JPEG that holds XMP. */
const XMP_IDENTIFIER = Buffer.from(`${NAMESPACE.xmp}\0`, 'latin1')
/** A fixed time, so that two runs write the same bytes. */
const WRITTEN_AT = { epochMs: Date.UTC(2026, 0, 1), offsetMinutes: 0 }
/** The wrapper that lets a program find and edit the packet inside a picture. */
const WRAPPED: XmpPacket = {
	...EMPTY_PACKET,
	wrapper: { xpacket: { begin: '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>', end: '<?xpacket end="w"?>' }, toolkit: null },
}

/** The sidecar of an edit, as the app writes it. */
function sidecarOf(settings: EditSettings, kind: InputKind): Uint8Array {
	// The size only places a crop, and no fixture has one.
	const size = { width: 1, height: 1 }
	return serializeXmp(mergeEdit(WRAPPED, { settings, size, source: { kind }, orientation: 1 }), WRITTEN_AT)
}

/** The JPEG with the packet embedded, because many programs read a sidecar only beside a RAW. */
function withPacket(jpeg: Buffer, packet: Uint8Array): Buffer {
	const hasJfif = jpeg.subarray(MARKER_SIZE, 2 * MARKER_SIZE).equals(JFIF_MARKER)
	const at = hasJfif ? 2 * MARKER_SIZE + jpeg.readUInt16BE(2 * MARKER_SIZE) : MARKER_SIZE
	const length = Buffer.alloc(LENGTH_SIZE)
	length.writeUInt16BE(LENGTH_SIZE + XMP_IDENTIFIER.length + packet.length)
	return Buffer.concat([jpeg.subarray(0, at), XMP_MARKER, length, XMP_IDENTIFIER, packet, jpeg.subarray(at)])
}

/** The bytes of a sample picture. */
function sampleJpeg(folder: string, name: string): Buffer {
	const path = join(folder, `${name}.jpg`)
	if (!existsSync(path)) {
		throw new LookError(`${path} is missing`)
	}
	const jpeg = readFileSync(path)
	if (!jpeg.subarray(0, MARKER_SIZE).equals(START_OF_IMAGE)) {
		throw new LookError(`${path} is not a JPEG`)
	}
	return jpeg
}

/** Writes the pictures and sidecars of a kind into a new or empty folder and returns how many fixtures it holds. */
export function prepareFolder(kind: InputKind, out: string, folder: string = EDIT_FIXTURES): number {
	if (existsSync(out) && readdirSync(out).length > 0) {
		throw new LookError(`${out} is not empty; name a new folder`)
	}
	const files = fixturesOf(registry, kind).map(({ id, sample, settings }) => {
		const sidecar = sidecarOf(settings, kind)
		return { id, sidecar, picture: withPacket(sampleJpeg(sampleFolder(folder, kind), sample), sidecar) }
	})
	mkdirSync(out, { recursive: true })
	for (const { id, sidecar, picture } of files) {
		writeFileSync(join(out, `${id}.jpg`), picture)
		writeFileSync(join(out, `${id}.xmp`), sidecar)
	}
	return files.length
}

if (process.argv[1] === import.meta.filename) {
	const { values, positionals } = parseArgs({ options: { kind: { type: 'string' } }, allowPositionals: true })
	const [out] = positionals
	if (out === undefined) {
		process.stderr.write('Usage: node scripts/edit-fit/prepare.ts [--kind rendered] <new folder>\n')
		process.exit(2)
	}
	await runCommand(() => {
		const count = prepareFolder(kindOf(values.kind), out)
		process.stdout.write(`${out}: ${count} pictures, each with its sidecar\n`)
		return true
	})
}
