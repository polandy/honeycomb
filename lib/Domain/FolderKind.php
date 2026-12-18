<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** What a folder is for, as *Duplicates* sees it; the values are the wire form (DUPLICATES-008, ADR 0119). */
enum FolderKind: string {
	case Trip = 'trip';
	case Other = 'other';
	case Import = 'import';
	case Export = 'export';
	case Backup = 'backup';
	case Selection = 'selection';
	case Slideshow = 'slideshow';

	/** The keeper rank, lower is kept first; null for the kinds whose copies are never removed here. */
	public function rank(): ?int {
		return match ($this) {
			self::Trip => 1,
			self::Other => 2,
			self::Import => 3,
			self::Export => 4,
			self::Backup => 5,
			self::Selection, self::Slideshow => null,
		};
	}
}
