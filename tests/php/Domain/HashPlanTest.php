<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\HashPhase;
use OCA\Honeycomb\Domain\HashPlan;
use OCA\Honeycomb\Domain\PairingExtensions;
use PHPUnit\Framework\TestCase;

final class HashPlanTest extends TestCase {
	/** @return array{fileId: int, parent: int, name: string, size: int, etag: string} */
	private static function file(int $fileId, string $name, int $size = 100, int $parent = 1): array {
		return ['fileId' => $fileId, 'parent' => $parent, 'name' => $name, 'size' => $size, 'etag' => "e$fileId"];
	}

	/**
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @return list<int>
	 */
	private static function plan(HashPhase $phase, array $files): array {
		return HashPlan::of($phase, $files, PairingExtensions::defaults());
	}

	// spec: DUPLICATES-001.2
	public function testOnlyFilesThatShareTheirSizeAreContentHashedInFileIdOrder(): void {
		$files = [self::file(9, 'a.jpg', 500), self::file(3, 'b.jpg', 200), self::file(5, 'c.nef', 500, parent: 2), self::file(7, 'd.jpg', 300)];

		$this->assertSame([5, 9], self::plan(HashPhase::Content, $files));
	}

	// spec: DUPLICATES-001.2
	public function testNoSizeSharedMeansNothingToContentHash(): void {
		$this->assertSame([], self::plan(HashPhase::Content, [self::file(1, 'a.jpg', 1), self::file(2, 'b.jpg', 2)]));
		$this->assertSame([], self::plan(HashPhase::Content, []));
	}

	// spec: DUPLICATES-001.5
	public function testRenderedPhotosComeFirstAndARawBesideItsRenderedFileIsNotHashed(): void {
		$files = [self::file(4, 'A.NEF'), self::file(2, 'A.jpg'), self::file(6, 'B.nef'), self::file(8, 'C.png'), self::file(9, 'A.nef', parent: 2)];

		$this->assertSame([2, 8], self::plan(HashPhase::Rendered, $files));
		$this->assertSame([6, 9], self::plan(HashPhase::Raw, $files));
	}

	// spec: DUPLICATES-001.5
	public function testAStemComparesWithoutCaseAndOnlyItsLastExtension(): void {
		$files = [self::file(1, 'img.2041.JPG'), self::file(2, 'IMG.2041.cr3'), self::file(3, 'img.cr3')];

		$this->assertSame([1], self::plan(HashPhase::Rendered, $files));
		$this->assertSame([3], self::plan(HashPhase::Raw, $files));
	}

	public function testThePhasesRunContentRenderedRawAndThenEnd(): void {
		$this->assertSame(HashPhase::Rendered, HashPhase::Content->next());
		$this->assertSame(HashPhase::Raw, HashPhase::Rendered->next());
		$this->assertNull(HashPhase::Raw->next());
	}
}
