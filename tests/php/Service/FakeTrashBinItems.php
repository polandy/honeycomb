<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Store\TrashBinItems;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCP\IUser;

/** A trash bin in memory: the items of each user, which restores fail, and what came back. */
final class FakeTrashBinItems implements TrashBinItems {
	/** @var array<string, list<TrashedFile>> the trashed files by user id */
	public array $items = [];
	/** @var array<int, \Exception> the failure of restoring a file id */
	public array $failures = [];
	/** @var list<TrashedFile> what was restored, in order */
	public array $restored = [];
	public bool $disabled = false;

	#[\Override]
	public function find(IUser $user, array $fileIds): array {
		if ($this->disabled) {
			throw new TrashBinDisabledException('The trash bin is off');
		}
		return array_values(array_filter($this->items[$user->getUID()] ?? [], static fn (TrashedFile $item): bool => in_array($item->fileId, $fileIds, true)));
	}

	#[\Override]
	public function restore(IUser $user, TrashedFile $file): void {
		if (isset($this->failures[$file->fileId])) {
			throw $this->failures[$file->fileId];
		}
		$this->restored[] = $file;
	}
}
