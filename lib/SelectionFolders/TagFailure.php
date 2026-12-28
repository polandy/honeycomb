<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Sidecar\SidecarResult;

/** Why a photo of a tag run kept its sidecars as they were (SELFOLDERS-004 *Ends*). */
enum TagFailure: string {
	case Changed = 'changed';
	case ReadOnly = 'read-only';
	case Unsaved = 'unsaved';
	case Unsafe = 'unsafe';
	case Unlisted = 'unlisted';
	case Missing = 'missing';

	/** The reason of a sidecar that could not be read. */
	public static function ofRead(SidecarResult $result): self {
		return match ($result) {
			// It was listed a moment ago, so somebody took it away.
			SidecarResult::NotFound => self::Changed,
			SidecarResult::NotPermitted, SidecarResult::Locked => self::ReadOnly,
			SidecarResult::TooLarge => self::Unsafe,
			default => self::Unsaved,
		};
	}

	/** The reason of a sidecar that could not be saved. */
	public static function ofSave(SidecarResult $result): self {
		return match ($result) {
			SidecarResult::Changed, SidecarResult::NotFound => self::Changed,
			SidecarResult::NotPermitted, SidecarResult::Locked => self::ReadOnly,
			default => self::Unsaved,
		};
	}
}
