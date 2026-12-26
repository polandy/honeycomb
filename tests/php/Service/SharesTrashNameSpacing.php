<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Node;
use OCP\Files\Storage\IStorage;
use Psr\Log\NullLogger;

/** The trash-name spacing of the requests of one test, which share its clock, locks and cache as processes do. */
trait SharesTrashNameSpacing {
	private ?FakeClock $spacingClock = null;
	private ?FakeLocks $spacingLocks = null;
	private ?FakeCacheFactory $spacingCaches = null;

	/** The clock the spacing reads and pauses on. */
	private function spacingClock(): FakeClock {
		return $this->spacingClock ??= new FakeClock();
	}

	/** The spacing as one more request gets it. */
	private function trashSpacing(): TrashNameSpacing {
		$clock = $this->spacingClock();
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(static fn (): int => $clock->now);
		return new TrashNameSpacing($time, $clock, $this->spacingLocks ??= new FakeLocks(), $this->spacingCaches ??= new FakeCacheFactory(), new LockWait($clock), new NullLogger());
	}

	/** Another request of alice's ends a delete of a file or folder of this name in the current second. */
	private function trashedElsewhere(string $name): void {
		$this->trashSpacing()->trash('alice', $this->nodeNamed($name), static fn (): bool => true);
	}

	private function nodeNamed(string $name): Node {
		$node = $this->createStub(File::class);
		$node->method('getName')->willReturn($name);
		$node->method('getStorage')->willReturn($this->createStub(IStorage::class));
		return $node;
	}
}
