<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** What honeycomb passes on of Immich's previews: a small raster image, never SVG or HTML that would run in the app's origin (IMMICH-002.41). */
final class PreviewImage {
	private const array TYPES = ['image/jpeg', 'image/webp', 'image/png', 'image/avif', 'image/gif'];
	/** The most bytes of a preview passed on. */
	public const int LIMIT = 10 * 1024 * 1024;

	/** The bare content type of an allowed image, null for any other type or a body over the limit. */
	public static function typeOf(string $contentType, string $body): ?string {
		$type = strtolower(trim(explode(';', $contentType)[0]));
		return in_array($type, self::TYPES, true) && strlen($body) <= self::LIMIT ? $type : null;
	}
}
