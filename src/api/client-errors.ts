// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ClientErrorReport } from '../shared/client-errors.ts'

import { generateUrl } from '@nextcloud/router'
import { API, ApiStatusError } from './core.ts'

/** Posts one unexpected browser error to the server log; the route answers `204` without a body (ADR 0087, APP-004.13). */
export async function reportClientError(report: ClientErrorReport, { keepalive }: { keepalive: boolean }): Promise<void> {
	const response = await fetch(generateUrl(`${API}/client-errors`), {
		method: 'POST',
		keepalive,
		headers: { 'Content-Type': 'application/json', requesttoken: document.head.dataset.requesttoken ?? '' },
		body: JSON.stringify(report),
	})
	if (!response.ok) {
		throw new ApiStatusError(response.status, null, null)
	}
}
