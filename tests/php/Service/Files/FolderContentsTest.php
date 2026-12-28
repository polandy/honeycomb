<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Files;

use OCA\Honeycomb\Service\Files\FolderContents;
use OCA\Honeycomb\Tests\Service\FakeExistingFiles;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotPermittedException;
use OCP\Files\Storage\IStorage;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** A folder is empty only when the user's listing, the file cache and the storage all hold nothing in it. */
final class FolderContentsTest extends TestCase {
	private const int FOLDER = 100;

	private FakeExistingFiles $cache;
	/** @var list<array{string, mixed}> the path and depth of each scan */
	private array $scans = [];
	/** @var list<File> what the user's listing shows */
	private array $listed = [];
	private ?\Exception $listingFailure = null;
	/** What the scan does before it ends, as finding a file the cache did not know. */
	private ?\Closure $onScan = null;
	/** @var list<array{int, \Throwable}> the folder id and cause of each warning */
	private array $warnings = [];

	#[\Override]
	protected function setUp(): void {
		$this->cache = new FakeExistingFiles();
	}

	private function answer(): ?bool {
		$scanner = $this->createStub(IScanner::class);
		$scanner->method('scan')->willReturnCallback(function (string $path, mixed $recursive): ?array {
			$this->scans[] = [$path, $recursive];
			($this->onScan ?? static function (): void {
			})();
			return null;
		});
		$storage = $this->createStub(IStorage::class);
		$storage->method('getScanner')->willReturn($scanner);
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER);
		$folder->method('getInternalPath')->willReturn('files/Camera');
		$folder->method('getStorage')->willReturn($storage);
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => $this->listingFailure === null ? $this->listed : throw $this->listingFailure);
		$logger = $this->createStub(LoggerInterface::class);
		$logger->method('warning')->willReturnCallback(function (string $message, array $context): void {
			$this->assertIsInt($context['folderId']);
			$this->assertInstanceOf(\Throwable::class, $context['exception']);
			$this->warnings[] = [$context['folderId'], $context['exception']];
		});
		return (new FolderContents($this->cache, $logger))->isEmpty($folder);
	}

	public function testAFolderNothingHoldsAnythingInIsEmptyAfterAScanOfThatFolderOnly(): void {
		$this->assertTrue($this->answer());
		$this->assertSame([['files/Camera', IScanner::SCAN_SHALLOW]], $this->scans);
		$this->assertSame([], $this->warnings);
	}

	public function testAFolderTheListingShowsAFileInIsNotEmpty(): void {
		$this->listed = [$this->createStub(File::class)];

		$this->assertFalse($this->answer());
	}

	public function testAChildTheListingLeavesOutKeepsTheFolderAndItsCacheRowsUnscanned(): void {
		$this->cache->holding = [self::FOLDER];

		$this->assertFalse($this->answer());
		$this->assertSame([], $this->scans);
	}

	public function testAFileOnlyTheStorageKnowsIsFoundByTheScan(): void {
		$this->onScan = function (): void {
			$this->cache->holding = [self::FOLDER];
		};

		$this->assertFalse($this->answer());
	}

	public function testAListingACacheOrAScanThatFailsNeverSaysEmptyAndIsLogged(): void {
		$this->listingFailure = new NotPermittedException();
		$this->assertNull($this->answer());

		$this->listingFailure = null;
		$this->cache->fails = true;
		$this->assertNull($this->answer());

		$this->cache->fails = false;
		$locked = new LockedException('files/Camera');
		$this->onScan = static fn (): never => throw $locked;
		$this->assertNull($this->answer());

		$this->assertSame([self::FOLDER, self::FOLDER, self::FOLDER], array_column($this->warnings, 0));
		$this->assertSame($locked, $this->warnings[2][1]);
	}
}
