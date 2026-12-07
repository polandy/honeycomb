<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

/** What a user reaches of some file ids: whether each photo may be flagged, and the files that are no photo. */
final class Reach {
	/**
	 * @param array<int, bool> $rateable whether the user may flag each photo, by file id
	 * @param list<int> $nonPhotos the reached files that are no photo, in the order asked
	 */
	public function __construct(
		public readonly array $rateable,
		public readonly array $nonPhotos,
	) {
	}
}
