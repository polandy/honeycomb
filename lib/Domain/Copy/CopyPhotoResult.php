<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** Where one photo of a copy job stands; `copying` marks a photo whose copies are saved file by file (ADR 0112). */
enum CopyPhotoResult: string {
	case Pending = 'pending';
	case Copying = 'copying';
	case Copied = 'copied';
	case Skipped = 'skipped';
	case Failed = 'failed';
	case Undone = 'undone';
}
