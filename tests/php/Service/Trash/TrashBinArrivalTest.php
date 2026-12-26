<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Trash\TrashBinArrival;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IFileAccess;
use PHPUnit\Framework\TestCase;

final class TrashBinArrivalTest extends TestCase {
	// spec: DELETE-001.26
	public function testAFileArrivedWhileTheFileCacheStillKnowsItsId(): void {
		$files = $this->createStub(IFileAccess::class);
		$files->method('getByFileId')->willReturnMap([[7, $this->createStub(ICacheEntry::class)], [8, null]]);
		$arrival = new TrashBinArrival($files);

		$this->assertTrue($arrival->kept(7));
		$this->assertFalse($arrival->kept(8));
	}
}
