// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { containerShell, occ, sql } from './server.ts'

/** The library's photo years: a folder of empty photos and the capture time core's metadata holds for each of them. */
export const YEAR_FOLDERS = [
	{ name: 'North', photos: 30_000, year: 2024 },
	{ name: 'Middle', photos: 30_000, year: 2023 },
	// Created last and sorted last, yet the earliest by capture time: a cut by storage order drops it whole.
	{ name: 'South', photos: 1_200, year: 1999 },
] as const

export const PHOTOS_PER_DAY = 100
export const ZERO_DATE_FOLDER = 'Zero date'
export const NO_DATE_FOLDER = 'No date'
export const SIDECAR_FOLDER = 'Loose sidecars'
export const EMPTY_FOLDERS = ['No photos 1', 'No photos 2', 'No photos 3']
/** Photos in each of the zero-date and no-date folders. */
export const ODD_DATE_PHOTOS = 20
/** More than `Limits::PICTURES`, the 20,000 pictures one listing holds, even before the user's skeleton files. */
export const GENERATED_PHOTOS = YEAR_FOLDERS.reduce((sum, folder) => sum + folder.photos, 0)

const ZERO_CAPTURE_TIME = -62_169_984_000
const JUNE_15 = { month: 5, day: 15 }
const FILES_ROOT = '/var/www/html/data'

const metadataJson = (time: number) => JSON.stringify({ 'photos-original_date_time': { value: time, type: 'int', etag: '', indexed: true, editPermission: 0 } })

/** Shell that makes `count` empty `.jpg` files in `folder`, `PHOTOS_PER_DAY` to a day folder. */
function photosScript(folder: string, count: number) {
	return `
fill() { mkdir -p "$1"; d=0; i=0; while [ $i -lt $2 ]; do
  if [ $((i % ${PHOTOS_PER_DAY})) -eq 0 ]; then d=$((d+1)); mkdir -p "$1/Day $d"; fi
  : > "$1/Day $d/IMG_$i.jpg"; i=$((i+1)); done; }
fill '${folder}' ${count}`
}

/** Gives every `.jpg` below `folder` of `user` the capture time `time`, as core's metadata provider stores it. */
function setCaptureTime(user: string, folder: string, time: number): void {
	sql(
		'INSERT INTO *PREFIX*files_metadata (file_id, json, sync_token, last_update) SELECT c.fileid, ?, ?, ? FROM *PREFIX*filecache c JOIN *PREFIX*storages s ON s.numeric_id = c.storage WHERE s.id = ? AND c.path LIKE ? AND c.name LIKE ?',
		[metadataJson(time), 'fixture', '2026-01-01 00:00:00', `home::${user}`, `files/${folder}/%`, '%.jpg'],
	)
}

/**
 * Fills the files of `user` with a large and dirty library of empty photo files: 61,200 photos in three years, files with a zero and with
 * no capture date, orphaned sidecars and top-level folders without photos. Takes about 25 s; the user must exist and be new.
 */
export function generateDirtyLibrary(user: string): void {
	const sidecars = ['IMG_0001.xmp', 'IMG_0002.CR2.xmp', 'IMG_0003.xmp', 'IMG_0004.ARW.xmp', 'IMG_0005.xmp'].map((name) => `: > '${SIDECAR_FOLDER}/${name}'`)
	containerShell([
		'set -e',
		`mkdir -p ${FILES_ROOT}/${user}/files && cd ${FILES_ROOT}/${user}/files`,
		...YEAR_FOLDERS.map((folder) => photosScript(folder.name, folder.photos)),
		photosScript(ZERO_DATE_FOLDER, ODD_DATE_PHOTOS),
		photosScript(NO_DATE_FOLDER, ODD_DATE_PHOTOS),
		`mkdir -p '${SIDECAR_FOLDER}'`,
		...sidecars,
		...EMPTY_FOLDERS.map((folder) => `mkdir -p '${folder}' && echo notes > '${folder}/notes.txt'`),
	].join('\n'))
	occ(['files:scan', user])
	for (const folder of YEAR_FOLDERS) {
		setCaptureTime(user, folder.name, Date.UTC(folder.year, JUNE_15.month, JUNE_15.day) / 1000)
	}
	setCaptureTime(user, ZERO_DATE_FOLDER, ZERO_CAPTURE_TIME)
}
