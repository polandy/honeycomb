<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/** What happened to one file of a restore request; the values are the wire form (ADR 0091). */
enum RestoreResult: string {
	case Restored = 'restored';
	case NotInTrash = 'notInTrash';
	case Conflict = 'conflict';
	case FolderGone = 'folderGone';
	case NotPermitted = 'notPermitted';
	case Failed = 'failed';
	case Skipped = 'skipped';
}
