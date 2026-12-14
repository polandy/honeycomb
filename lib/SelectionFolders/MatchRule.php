<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The rules that find a copy's original, in their order (ADR 0105). */
enum MatchRule: string {
	case DocumentId = 'document-id';
	case ContentHash = 'content-hash';
	case Exif = 'exif';
}
