<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Files\FolderContents;
use Psr\Log\NullLogger;

/** The check for an empty folder over one file cache in memory, which a test tells what the user's listing leaves out. */
trait ReadsFolderContents {
	private ?FakeExistingFiles $folderCache = null;

	private function folderCache(): FakeExistingFiles {
		return $this->folderCache ??= new FakeExistingFiles();
	}

	private function folderContents(): FolderContents {
		return new FolderContents($this->folderCache(), new NullLogger());
	}
}
