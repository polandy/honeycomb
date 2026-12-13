<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The keeper rules in their order; the first that leaves one copy names the keeper (DUPLICATES-002). */
enum KeeperRule: string {
	case Folder = 'folder';
	case Pair = 'pair';
	case Original = 'original';
	case Pixels = 'pixels';
	case Metadata = 'metadata';
	case Oldest = 'oldest';
}
