// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { TileBadges, TilePill } from '../components/tile-badges.ts'
import type { ImmichSourceEntry } from '../logic/immich-asset.ts'
import type { AssetPill } from '../logic/immich-pills.ts'
import type { SourceEntry } from '../logic/listing.ts'
import type { Picture } from '../logic/pairing.ts'

import { imageMember } from '../logic/image-tiers.ts'
import { assetPills, clockDuration } from '../logic/immich-pills.ts'
import { formatNumber, n, PLAIN_TEXT, t } from '../shared/l10n.ts'

/** The pill as the tile shows it. */
function tilePill(pill: AssetPill): TilePill {
	switch (pill.kind) {
		case 'live':
			return { icon: 'live', text: t('honeycomb', 'LIVE') }
		case 'video':
			return { icon: 'play', text: pill.duration === null ? '' : clockDuration(pill.duration) }
		case 'stack':
			return { icon: 'stack', text: formatNumber(pill.size) }
	}
}

/** The asset's kind as the label says it, a video with its duration. */
function kindText(pills: readonly AssetPill[]): string {
	const kind = pills.find((pill) => pill.kind !== 'stack')
	if (kind?.kind === 'live') {
		return t('honeycomb', 'Motion photo')
	}
	if (kind?.kind === 'video') {
		return kind.duration === null ? t('honeycomb', 'Video') : t('honeycomb', 'Video, {duration}', { duration: clockDuration(kind.duration) }, undefined, PLAIN_TEXT)
	}
	return t('honeycomb', 'Photo')
}

/** An Immich tile's pills, mark and label: its kind, its stack, whether it is pending and whether its copy is in Nextcloud (IMMICH-002.37, IMMICH-004.32, IMMICH-009.17). */
export function immichBadges(picture: Picture<SourceEntry>, pending: boolean, inNextcloud = false): TileBadges {
	const pills = assetPills((imageMember(picture) as ImmichSourceEntry).asset)
	const stack = pills.find((pill) => pill.kind === 'stack')
	const mark = pending ? t('honeycomb', 'Not written to Immich yet') : null
	const copied = inNextcloud ? [t('honeycomb', 'In Nextcloud')] : []
	return {
		label: [kindText(pills), ...(stack === undefined ? [] : [n('honeycomb', 'Stack of {count} photo', 'Stack of {count} photos', stack.size, { count: formatNumber(stack.size) }, PLAIN_TEXT)]), ...copied, ...(mark === null ? [] : [mark])].join(', '),
		pills: [...pills.map(tilePill), ...copied.map((text) => ({ icon: 'folder' as const, text }))],
		mark,
	}
}
