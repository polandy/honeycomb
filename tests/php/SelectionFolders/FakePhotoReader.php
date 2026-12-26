<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\DocumentIds;
use OCA\Honeycomb\SelectionFolders\FileRow;
use OCA\Honeycomb\SelectionFolders\PhotoReader;
use OCP\IUser;

/** Reads the facts `FakeScanListing` holds and records every read. */
final class FakePhotoReader implements PhotoReader {
	/** @var list<int> */
	public array $reads = [];
	/** @var list<int> */
	public array $pixelReads = [];
	/** @var list<int> */
	public array $unreadable = [];
	/** Called at the start of each read, as another process acting while the chunk runs. */
	public ?\Closure $onRead = null;

	#[\Override]
	public function read(IUser $user, FileRow $row, bool $hash): FileRow {
		$this->reads[] = $row->fileId;
		if ($this->onRead !== null) {
			($this->onRead)();
		}
		if (in_array($row->fileId, $this->unreadable, true)) {
			return $row->withRead(new DocumentIds(), null, null, true);
		}
		$facts = FakeScanListing::$facts[$row->fileId];
		return $row->withRead($facts['ids'], $facts['exif'], $hash ? $facts['hash'] : null);
	}

	#[\Override]
	public function withPixelHash(IUser $user, FileRow $row): FileRow {
		$this->pixelReads[] = $row->fileId;
		return $row->withPixelHash(FakeScanListing::$facts[$row->fileId]['pixel']);
	}
}
