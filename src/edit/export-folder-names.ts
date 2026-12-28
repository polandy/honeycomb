// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { FolderNames } from '../logic/edit/export-name.ts'
import type { EditContext } from './edit-context.ts'

import { splitFolder } from '../logic/file-name.ts'
import { isPairingSubfolder, pairingFolder, rawNamesAround, SAME_FOLDER } from '../logic/pairing.ts'
import { logger } from '../shared/logger.ts'
import { EXPORT_ENDING } from './export-text.ts'

const ROOT = '/'

/** Reads the names a copy into the folder must not get; rejects when the folder itself cannot be listed (EDIT-008.5, .18). */
export async function readFolderNames({ listEntries, listFolders, pairing }: Pick<EditContext['app'], 'listEntries' | 'listFolders' | 'pairing'>, folder: string, signal: AbortSignal): Promise<FolderNames> {
	const settings = pairing()
	const pathsIn = async (path: string) => (await listEntries(path, false, [], { signal })).entries.map((entry) => entry.path)

	/** The files of the other folders that pair with this one; without them the server still refuses. */
	async function pathsBeside(): Promise<string[]> {
		const home = pairingFolder(folder, settings.folderMode) || ROOT
		try {
			const subfolders = (await listFolders(home)).filter(({ name }) => isPairingSubfolder(name, settings.folderMode)).map(({ path }) => path)
			return (await Promise.all([home, ...subfolders].filter((path) => path !== folder).map(pathsIn))).flat()
		} catch (error) {
			if (!signal.aborted) {
				logger.warn('Could not read the folders that pair with the export folder', { error })
			}
			return []
		}
	}

	const [own, beside] = await Promise.all([pathsIn(folder), settings.folderMode.kind === SAME_FOLDER ? [] : pathsBeside()])
	const copy = `${folder === ROOT ? '' : folder}/${EXPORT_ENDING}`
	return { taken: new Set(own.map((path) => splitFolder(path).name)), raws: rawNamesAround([...own, ...beside], copy, settings) }
}
