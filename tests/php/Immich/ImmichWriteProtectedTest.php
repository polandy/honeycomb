<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use PHPUnit\Framework\TestCase;

final class ImmichWriteProtectedTest extends TestCase {
	use SeedsWriteAssets;
	use WritesToImmich;

	#[\Override]
	protected function setUp(): void {
		$this->seedAssets();
		$this->protectOriginals = 'yes';
	}

	// spec: IMMICH-004.42
	public function testABlockWithATrashIsRefusedWholeWithoutACall(): void {
		try {
			$this->write()->write($this->connection(), [
				['assetId' => self::RATED, 'archived' => true, 'rating' => 4, 'immichRating' => 4],
				['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
				['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
			]);
			$this->fail('The block went to Immich');
		} catch (OriginalsProtectedException) {
			$this->assertSame([], $this->immichRequests);
			$this->assertNull($this->written(self::RATED));
			$this->assertNull($this->written(self::PICK));
		}
	}

	// spec: IMMICH-004.42
	public function testABlockWithoutATrashStillRuns(): void {
		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::RESTORED, 'restore' => true, 'archived' => false, 'immichRating' => 2],
			['assetId' => self::RATED, 'archived' => true, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::RESTORED, 'state' => 'written'],
			['assetId' => self::RATED, 'state' => 'written'],
			['assetId' => self::PICK, 'state' => 'written'],
		]], $answer);
		$this->assertSame(['POST', 'PUT', 'PUT', 'PUT'], array_column($this->immichRequests, 'method'));
	}
}
