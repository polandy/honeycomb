<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The tier of a duplicate group: the same bytes, or the same picture in another file (DUPLICATES-002). */
enum DuplicateTier: string {
	case Exact = 'exact';
	case Same = 'same';
}
