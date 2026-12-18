<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Whether a folder name makes a selection-folder candidate, and of which kind (SELFOLDERS-001.2). */
final class CandidateName {
	public const string SELECTION = 'selection';
	public const string SLIDESHOW = 'slideshow';
	public const string DOUBTFUL = 'doubtful';
	/** The kinds a scanned folder can be switched to (SELFOLDERS-003.13). */
	public const array FOLDER_KINDS = [self::SELECTION, self::SLIDESHOW];
	private const string SLIDESHOW_WORD = '/(?:dia|slide)[-_ ]?show/i';
	private const string SELECTION_WORD = '/selekt|auswahl|selection/i';
	private const string BEST_OF = '/best[ _-]of/i';

	/** `slideshow`, `selection`, `doubtful` for a best-of name only, or null for no candidate. */
	public static function kind(string $name): ?string {
		if (preg_match(self::SLIDESHOW_WORD, $name) === 1) {
			return self::SLIDESHOW;
		}
		if (preg_match(self::SELECTION_WORD, $name) === 1) {
			return self::SELECTION;
		}
		return preg_match(self::BEST_OF, $name) === 1 ? self::DOUBTFUL : null;
	}

	/** The kind a scanned folder takes from its name: `slideshow`, otherwise `selection` (SELFOLDERS-003.13). */
	public static function folderKind(string $name): string {
		return self::kind($name) === self::SLIDESHOW ? self::SLIDESHOW : self::SELECTION;
	}
}
