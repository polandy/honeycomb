<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\Files\File;
use PHPUnit\Framework\TestCase;

final class TrashServicePermanentOffTest extends TestCase {
	use TrashServiceFixtures;

	/** @return array<int, File> */
	private function nodes(): array {
		return [
			1 => $this->file(1, 'IMG_0001.CR3', 'image/x-canon-cr3', size: 1000),
			2 => $this->file(2, 'IMG_0002.JPG', trashBin: false),
			3 => $this->file(3, 'IMG_0003.JPG'),
		];
	}

	/** @return list<list<array{fileId: int, etag: string, permanent: bool}>> */
	private static function permanentRequest(): array {
		return [
			[['fileId' => 1, 'etag' => 'etag-1', 'permanent' => true]],
			[['fileId' => 2, 'etag' => 'etag-2', 'permanent' => true]],
			[['fileId' => 3, 'etag' => 'etag-3', 'permanent' => true]],
		];
	}

	// spec: DELETE-001.24
	public function testWhilePermanentDeleteIsOffAFileMarkedPermanentIsRefusedLikeOneWithoutTheFlagAndNothingIsDeleted(): void {
		$this->allowPermanentDelete = 'no';

		$results = $this->service($this->nodes())->trash($this->user(), self::permanentRequest());

		$this->assertSame([
			[['fileId' => 1, 'result' => 'tooLarge']],
			[['fileId' => 2, 'result' => 'noTrashBin']],
			[['fileId' => 3, 'result' => 'trashed']],
		], self::results($results));
		$this->assertSame([3], $this->trashed);
	}

	// spec: DELETE-001.24
	public function testWhilePermanentDeleteIsOnTheSameRequestDeletesForGood(): void {
		$this->allowPermanentDelete = 'yes';

		$results = $this->service($this->nodes())->trash($this->user(), self::permanentRequest());

		$this->assertSame([
			[['fileId' => 1, 'result' => 'deleted']],
			[['fileId' => 2, 'result' => 'deleted']],
			[['fileId' => 3, 'result' => 'trashed']],
		], self::results($results));
		$this->assertSame([1, 2, 3], $this->trashed);
	}

	// spec: DELETE-001.24
	public function testBothSwitchesSetProtectedOriginalsWinBeforeAnything(): void {
		$this->protectOriginals = 'yes';
		$this->allowPermanentDelete = 'no';

		$this->expectException(OriginalsProtectedException::class);
		try {
			$this->service($this->nodes())->trash($this->user(), self::permanentRequest());
		} finally {
			$this->assertSame([], $this->trashed);
		}
	}

	/**
	 * @param list<list<mixed>> $pictures
	 * @return list<list<array{fileId: int, result: string}>>
	 */
	private static function results(array $pictures): array {
		/** @var list<list<array{fileId: int, result: string}>> */
		return json_decode(json_encode($pictures, JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);
	}
}
