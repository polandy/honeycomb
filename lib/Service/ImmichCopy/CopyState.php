<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** What a picture's names find in its target folder (IMMICH-008.10). */
enum CopyState: string {
	/** None of its files is there. */
	case New = 'new';
	/** Every member is there with the original's size and SHA-1. */
	case Identical = 'identical';
	/** Something else holds one of its names. */
	case Conflict = 'conflict';
}
