<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** What a copy does with a name the target already holds (MOVE-006). */
enum CopyConflict: string {
	case Suffix = 'suffix';
	case Skip = 'skip';
	case Replace = 'replace';
}
