<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCP\AppFramework\Http;

/** What *Delete folder…* did; the values are the wire form (DELETE-007, ADR 0118). */
enum FolderTrashOutcome: string {
	case Trashed = 'trashed';
	case Partial = 'partial';
	case NotFound = 'notFound';
	case NotPermitted = 'notPermitted';
	case LibraryRoot = 'libraryRoot';
	case SharedWithYou = 'sharedWithYou';
	case NoTrashBin = 'noTrashBin';
	case Locked = 'locked';

	/** The HTTP status the route answers with. */
	/** @return 200|207|403|404|409 */
	public function status(): int {
		return match ($this) {
			self::Trashed => Http::STATUS_OK,
			self::Partial => Http::STATUS_MULTI_STATUS,
			self::NotFound => Http::STATUS_NOT_FOUND,
			self::NotPermitted => Http::STATUS_FORBIDDEN,
			self::LibraryRoot, self::SharedWithYou, self::NoTrashBin, self::Locked => Http::STATUS_CONFLICT,
		};
	}
}
