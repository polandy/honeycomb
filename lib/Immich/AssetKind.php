<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** What an Immich asset is to the culling view; the values are the wire form (IMMICH-002, IMMICH-006). */
enum AssetKind: string {
	case Photo = 'photo';
	case Live = 'live';
	case Video = 'video';
	case Screenshot = 'screenshot';
	case Messenger = 'messenger';

	/** The kinds Immich tells itself. */
	public const array NATIVE = [self::Photo, self::Live, self::Video];
	/** The kinds only honeycomb's classifier tells; Immich holds their assets as photos. */
	public const array CLASSIFIED = [self::Screenshot, self::Messenger];

	/** The kind a request names, null for an unknown one or a classified one, which the facet does not offer yet (IMMICH-006). */
	public static function fromRequest(string $value): ?self {
		$kind = self::tryFrom($value);
		return in_array($kind, self::NATIVE, true) ? $kind : null;
	}
}
