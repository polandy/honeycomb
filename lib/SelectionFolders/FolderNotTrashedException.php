<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Service\Trash\TrashResult;

/** The trash bin did not take the folder; it stays where it was (SELFOLDERS-006.8). */
final class FolderNotTrashedException extends \RuntimeException {
	public function __construct(
		public readonly TrashResult $result,
	) {
		parent::__construct('The folder was not moved to the trash bin: ' . $result->value);
	}
}
