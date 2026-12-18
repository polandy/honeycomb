<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The words that make a folder a selection or slideshow folder, shared by *Selection folders* and the folder kinds (SELFOLDERS-001.2, DUPLICATES-008.4). */
final class SelectionFolderWords {
	private const string SLIDESHOW_WORD = '/(?:dia|slide)[-_ ]?show/i';
	private const string SELECTION_WORD = '/selekt|auswahl|selection/i';
	private const string BEST_OF = '/best[ _-]of/i';

	/** Whether the name holds `diashow` or `slideshow`, with or without one separator. */
	public static function isSlideshow(string $name): bool {
		return preg_match(self::SLIDESHOW_WORD, $name) === 1;
	}

	/** Whether the name holds `selekt`, `auswahl` or `selection`. */
	public static function isSelection(string $name): bool {
		return preg_match(self::SELECTION_WORD, $name) === 1;
	}

	/** Whether the name holds `best of`, `best-of` or `best_of`. */
	public static function isBestOf(string $name): bool {
		return preg_match(self::BEST_OF, $name) === 1;
	}
}
