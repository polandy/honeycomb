// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ServerHashRun } from '../logic/server-hash-runs.ts'

import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { isServerHashRun } from '../logic/server-hash-runs.ts'
import { API, ApiResponseError, isRecord } from './core.ts'

const RUNS = `${API}/visual-hashes/runs`

/** The user's server hash runs, sorted by path (SERIES-011.10). */
export async function listHashRuns(): Promise<ServerHashRun[]> {
	const { data } = await axios.get<unknown>(generateUrl(RUNS))
	return runsOf(data)
}

/** Queues a server hash run of each folder and answers the runs (SERIES-011.11). */
export async function queueHashRuns(paths: readonly string[]): Promise<ServerHashRun[]> {
	const { data } = await axios.post<unknown>(generateUrl(RUNS), { paths })
	return runsOf(data)
}

/** The runs of an answer, or an error for an answer without them. */
function runsOf(data: unknown): ServerHashRun[] {
	if (!isRecord(data) || !Array.isArray(data.runs) || !data.runs.every(isServerHashRun)) {
		throw new ApiResponseError('The server hash runs came without a runs array; check the server\'s version.')
	}
	return data.runs
}
