<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Copy;

/** Which files of a photo a copy takes (MOVE-006). */
enum CopyMode: string {
	case Whole = 'whole';
	case Jpeg = 'jpeg';
	case Raw = 'raw';

	/** Whether the mode copies a file of this kind: every file, the rendered ones, or the RAWs and sidecars. */
	public function takes(CopyFileKind $kind): bool {
		return match ($this) {
			self::Whole => true,
			self::Jpeg => $kind === CopyFileKind::Rendered,
			self::Raw => $kind !== CopyFileKind::Rendered,
		};
	}
}
