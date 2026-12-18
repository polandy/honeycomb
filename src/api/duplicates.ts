// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DuplicateTrashAnswer, DuplicateTrashGroup } from '../logic/duplicates-cleanup.ts'
import type { DuplicateGroupPage, DuplicateRun } from '../logic/duplicates.ts'
import type { FolderPairPage } from '../logic/folder-pairs.ts'
import type { PairRulePreview } from '../logic/pair-rule.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { isDuplicateGroup, isDuplicateRun } from '../logic/duplicates.ts'
import { isFolderPair } from '../logic/folder-pairs.ts'
import { isPairRulePreview } from '../logic/pair-rule.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

const GROUPS = `${API}/duplicates`
const RUN = `${GROUPS}/run`

/** The page of the duplicate groups of the user's library from `offset` on, at most `limit`, with the total (DUPLICATES-002.14). */
export async function listDuplicateGroups(offset: number, limit: number): Promise<DuplicateGroupPage> {
	const { data } = await axios.get<unknown>(generateUrl(`${GROUPS}?offset=${offset}&limit=${limit}`))
	if (!isRecord(data) || !Array.isArray(data.groups) || !data.groups.every(isDuplicateGroup)) {
		throw new ApiResponseError('The duplicate groups came without a groups array; check the server\'s version.')
	}
	if (typeof data.total !== 'number' || !Number.isInteger(data.total) || data.total < 0) {
		throw new ApiResponseError('The duplicate groups came without their total; check the server\'s version.')
	}
	return { groups: data.groups, total: data.total }
}

/** The page of the folder pairs from `offset` on, at most `limit`, with the total (DUPLICATES-008). */
export async function listFolderPairs(offset: number, limit: number): Promise<FolderPairPage> {
	const { data } = await axios.get<unknown>(generateUrl(`${GROUPS}/folders?offset=${offset}&limit=${limit}`))
	if (!isRecord(data) || !Array.isArray(data.pairs) || !data.pairs.every(isFolderPair)) {
		throw new ApiResponseError('The folder pairs came without a pairs array; check the server\'s version.')
	}
	if (typeof data.total !== 'number' || !Number.isInteger(data.total) || data.total < 0) {
		throw new ApiResponseError('The folder pairs came without their total; check the server\'s version.')
	}
	return { pairs: data.pairs, total: data.total }
}

/** Stores the rule of the pair of folders `a` and `b`: keep the copies in `keep`, or none (DUPLICATES-007.9). */
export async function savePairRule(a: string, b: string, keep: string | null): Promise<void> {
	await axios.put<unknown>(generateUrl(`${GROUPS}/folders/rule`), { a, b, keep })
}

/** What keeping `keep` between the folders `a` and `b` would do, changing nothing (DUPLICATES-007.10). */
export async function loadPairRulePreview(a: string, b: string, keep: string): Promise<PairRulePreview> {
	const { data } = await axios.get<unknown>(generateUrl(`${GROUPS}/folders/preview?${new URLSearchParams({ a, b, keep }).toString()}`))
	if (!isPairRulePreview(data)) {
		throw new ApiResponseError('The rule preview came without its counts; check the server\'s version.')
	}
	return data
}

/** Marks a group *Not duplicates*: the server leaves it out of the list until one of its files changes (DUPLICATES-005.7). */
export async function dismissDuplicateGroup(id: string): Promise<void> {
	await axios.post<unknown>(generateUrl(`${GROUPS}/dismissals`), { id })
}

/** Moves each group's removed copies into the trash bin once the server checked its keeper again; answers every file by group and copy (DUPLICATES-006.6). */
export async function trashDuplicates(groups: readonly DuplicateTrashGroup[]): Promise<DuplicateTrashAnswer[][][]> {
	const { data } = await axios.post<unknown>(generateUrl(`${GROUPS}/trash`), { groups })
	if (!isRecord(data) || !Array.isArray(data.groups) || data.groups.length !== groups.length || !data.groups.every(isGroupAnswer)) {
		throw new ApiResponseError('The duplicates trash came without an answer per group; check the server\'s version.')
	}
	return data.groups
}

/** Whether a group's answer is a list of copies, each a list of files with a result. */
function isGroupAnswer(group: unknown): group is DuplicateTrashAnswer[][] {
	return Array.isArray(group) && group.every((copy) => Array.isArray(copy) && copy.every((file) => isRecord(file) && typeof file.fileId === 'number' && typeof file.result === 'string'))
}

/** Where the library hashing stands (DUPLICATES-003). */
export async function loadDuplicateRun(): Promise<DuplicateRun> {
	return runOf((await axios.get<unknown>(generateUrl(RUN))).data)
}

/** Queues the library hashing and answers where it stands (DUPLICATES-003.2). */
export async function startDuplicateRun(): Promise<DuplicateRun> {
	return runOf((await axios.post<unknown>(generateUrl(RUN))).data)
}

/** Takes the queued library hashing away and answers where it stands (DUPLICATES-003.3). */
export async function stopDuplicateRun(): Promise<DuplicateRun> {
	return runOf((await axios.delete<unknown>(generateUrl(RUN))).data)
}

/** The run of an answer, or an error for an answer without one. */
function runOf(data: unknown): DuplicateRun {
	if (!isRecord(data) || !isDuplicateRun(data.run)) {
		throw new ApiResponseError('The duplicates run came without a run; check the server\'s version.')
	}
	return data.run
}
