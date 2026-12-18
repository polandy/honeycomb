<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\SelectionFolderWords;

/** Whether a folder name makes a selection-folder candidate, and of which kind (SELFOLDERS-001.2). */
final class CandidateName {
	public const string SELECTION = 'selection';
	public const string SLIDESHOW = 'slideshow';
	public const string DOUBTFUL = 'doubtful';
	/** The kinds a scanned folder can be switched to (SELFOLDERS-003.13). */
	public const array FOLDER_KINDS = [self::SELECTION, self::SLIDESHOW];

	/** `slideshow`, `selection`, `doubtful` for a best-of name only, or null for no candidate. */
	public static function kind(string $name): ?string {
		if (SelectionFolderWords::isSlideshow($name)) {
			return self::SLIDESHOW;
		}
		if (SelectionFolderWords::isSelection($name)) {
			return self::SELECTION;
		}
		return SelectionFolderWords::isBestOf($name) ? self::DOUBTFUL : null;
	}

	/** The kind a scanned folder takes from its name: `slideshow`, otherwise `selection` (SELFOLDERS-003.13). */
	public static function folderKind(string $name): string {
		return self::kind($name) === self::SLIDESHOW ? self::SLIDESHOW : self::SELECTION;
	}
}
