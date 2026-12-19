<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Where a file of a duplicates cleanup is: still in the trash bin, brought back, or no longer in the trash bin (ADR 0122). */
enum CleanupState: int {
	case Trashed = 0;
	case Restored = 1;
	case Gone = 2;
}
