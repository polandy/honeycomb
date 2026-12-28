<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\PairingExtensions;

/** Folds the decision rows of the files into the picked, rejected and done-but-unflagged pictures per folder (FOLDERS-005.9). */
final class FolderDecisions {
	/**
	 * The latest flag of a picture's members wins, the first member on a tie; it is in a done series when any member is.
	 * @param list<array{parent: int, name: string, flag: ?string, updatedAt: ?int, doneSeries: bool}> $rows
	 * @return array<int, array{picked: int, rejected: int, doneUnflagged: int}>
	 */
	public static function of(array $rows): array {
		$pictures = [];
		$extensions = PairingExtensions::defaults();
		foreach ($rows as $row) {
			$base = $extensions->pairingBase($row['name']);
			$picture = $pictures[$row['parent']][$base] ?? ['flag' => null, 'updatedAt' => null, 'doneSeries' => false];
			if ($row['flag'] !== null && ($picture['updatedAt'] === null || $row['updatedAt'] > $picture['updatedAt'])) {
				$picture['flag'] = $row['flag'];
				$picture['updatedAt'] = $row['updatedAt'];
			}
			$picture['doneSeries'] = $picture['doneSeries'] || $row['doneSeries'];
			$pictures[$row['parent']][$base] = $picture;
		}
		$counts = [];
		foreach ($pictures as $parent => $byBase) {
			$count = ['picked' => 0, 'rejected' => 0, 'doneUnflagged' => 0];
			foreach ($byBase as $picture) {
				$flag = Flag::tryFrom($picture['flag'] ?? '');
				match (true) {
					$flag === Flag::Picked => $count['picked']++,
					$flag === Flag::Rejected => $count['rejected']++,
					$picture['doneSeries'] => $count['doneUnflagged']++,
					default => null,
				};
			}
			$counts[$parent] = $count;
		}
		return $counts;
	}
}
