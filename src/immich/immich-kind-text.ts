// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ImmichKind } from '../logic/immich-asset.ts'

import { t } from '../shared/l10n.ts'

const KIND_NAMES: Readonly<Record<ImmichKind, () => string>> = {
	photo: () => t('honeycomb', 'Photo'),
	live: () => t('honeycomb', 'Motion photo'),
	video: () => t('honeycomb', 'Video'),
	screenshot: () => t('honeycomb', 'Screenshot'),
	messenger: () => t('honeycomb', 'Messenger image'),
}

const nameRule = (name: string) => t('honeycomb', 'Name {name}, no camera data', { name })

/** What each rule of the server's classifier table looks at, by the rule's name (IMMICH-006). */
const RULE_TEXTS: Readonly<Record<string, () => string>> = {
	'screenshot-name': () => t('honeycomb', 'Name starts with Screenshot, Screen Shot or Bildschirmfoto'),
	'png-without-camera': () => t('honeycomb', 'PNG without camera data'),
	'whatsapp-name': () => nameRule('IMG-YYYYMMDD-WA…'),
	'signal-name': () => nameRule('signal-…'),
	'facebook-name': () => nameRule('FB_IMG_…'),
	'telegram-name': () => nameRule('photo_…@…'),
	'messenger-name': () => nameRule('received_…'),
}

/** One asset's kind, as the tile's label and the photo info name it. */
export function kindName(kind: ImmichKind): string {
	return KIND_NAMES[kind]()
}

/** The rule that classified an asset, its bare name when this version does not know it (IMMICH-006.11). */
export function kindRuleText(rule: string): string {
	return Object.hasOwn(RULE_TEXTS, rule) ? RULE_TEXTS[rule]!() : rule
}
