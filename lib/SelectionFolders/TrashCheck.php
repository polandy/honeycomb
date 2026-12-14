<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Why the re-check keeps a copy, per file of it; the values are the wire form (SELFOLDERS-005). */
enum TrashCheck: string {
	case NotInScan = 'notInScan';
	case CopyChanged = 'copyChanged';
	case OriginalMissing = 'originalMissing';
	case NotTagged = 'notTagged';
	case OriginalChanged = 'originalChanged';
}
