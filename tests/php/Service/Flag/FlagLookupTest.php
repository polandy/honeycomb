<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Flag;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Service\Flag\FlagLookup;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeUserPhotos;
use OCP\Constants;
use OCP\IUser;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class FlagLookupTest extends TestCase {
	use FakeUserPhotos;

	private FakeFlagStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFlagStore();
	}

	private function lookup(): FlagLookup {
		return new FlagLookup($this->store, $this->userPhotosWith([7 => Constants::PERMISSION_ALL, 8 => Constants::PERMISSION_ALL, 9 => Constants::PERMISSION_READ]));
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	// spec: DECISIONS-001.45
	public function testALookupAnswersTheRowsOfThePhotosTheUserReaches(): void {
		$this->store->rows[7] = new FileFlag(7, Flag::Picked, false, 100);
		$this->store->rows[9] = new FileFlag(9, Flag::Rejected, true, 200);
		$this->store->rows[11] = new FileFlag(11, Flag::Picked, false, 300);
		$this->store->rows[self::TEXT_FILE] = new FileFlag(self::TEXT_FILE, Flag::Picked, false, 400);

		$flags = $this->lookup()->lookup($this->user(), [9, 8, 11, self::TEXT_FILE, 7]);

		$this->assertSame([
			['fileId' => 9, 'flag' => 'rejected', 'keepRaw' => true, 'updatedAt' => 200],
			['fileId' => 7, 'flag' => 'picked', 'keepRaw' => false, 'updatedAt' => 100],
		], $flags);
		$this->assertSame([], $this->lookup()->lookup($this->user(), []));
	}

	/** @return array<string, array{array<array-key, mixed>}> */
	public static function malformedLookups(): array {
		return [
			'a string id' => [['7']],
			'id 0' => [[0]],
			'a file id twice' => [[7, 7]],
			'not a list' => [['a' => 7]],
			'too many' => [range(1, Limits::ENTRIES + 1)],
		];
	}

	// spec: DECISIONS-001.45
	#[DataProvider('malformedLookups')]
	public function testAMalformedLookupIsRefused(array $fileIds): void {
		$this->expectException(InvalidRequestException::class);
		$this->lookup()->lookup($this->user(), $fileIds);
	}
}
