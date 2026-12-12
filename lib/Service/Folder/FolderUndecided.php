<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\FolderDone;

/** A folder's undecided photos: its unflagged ones outside a done series, for a done folder at most its *n new* (FOLDERS-006.19). */
final class FolderUndecided {
	/**
	 * The photos less the picked, the rejected and the unflagged in a done series, at least 0: those undecided while the folder is not done.
	 * @param ?array{picked: int, rejected: int, doneUnflagged: int} $decisions
	 */
	public static function unflagged(int $photos, ?array $decisions): int {
		$decisions ??= ['picked' => 0, 'rejected' => 0, 'doneUnflagged' => 0];
		return max(0, $photos - $decisions['picked'] - $decisions['rejected'] - $decisions['doneUnflagged']);
	}

	/**
	 * The undecided photos of a folder of `$photos` with `$done` as its status.
	 * @param ?array{picked: int, rejected: int, doneUnflagged: int} $decisions
	 */
	public static function of(int $photos, ?array $decisions, ?FolderDone $done): int {
		$unflagged = self::unflagged($photos, $decisions);
		return $done === null ? $unflagged : min($unflagged, max(0, $photos - $done->photos));
	}
}
