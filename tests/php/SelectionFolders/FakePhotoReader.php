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
	/** @var list<int> the files that open, but whose content hash fails */
	public array $unhashable = [];
	/** @var list<int> the files whose decoding ends the process */
	public array $killing = [];
	/** @var list<int> the files the memory left has no room for */
	public array $tooLarge = [];
	/** @var list<int> the files whose open try was closed, which is logged */
	public array $closed = [];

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
		$failed = $hash && in_array($row->fileId, $this->unhashable, true);
		return $row->withRead($facts['ids'], $facts['exif'], $hash && !$failed ? $facts['hash'] : null, $failed);
	}

	#[\Override]
	public function withPixelHash(IUser $user, FileRow $row): FileRow {
		if ($row->isPixelTryOpen()) {
			$this->closed[] = $row->fileId;
			return $row->withPixelHash(null);
		}
		$this->pixelReads[] = $row->fileId;
		if (in_array($row->fileId, $this->killing, true)) {
			throw new KilledProcess();
		}
		return $row->withPixelHash(in_array($row->fileId, $this->tooLarge, true) ? null : FakeScanListing::$facts[$row->fileId]['pixel']);
	}

	/**
	 * Read through a method, so psalm does not keep what a test last assigned.
	 *
	 * @return list<int>
	 */
	public function reads(): array {
		return $this->reads;
	}

	/** @return list<int> read through a method for the same reason */
	public function closed(): array {
		return $this->closed;
	}

	/** @return list<int> read through a method for the same reason */
	public function pixelReads(): array {
		return $this->pixelReads;
	}
}
