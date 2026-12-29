<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\WrittenState;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichWriteTest extends TestCase {
	use AssertsImmichFailure;
	use SeedsWriteAssets;
	use WritesToImmich;

	#[\Override]
	protected function setUp(): void {
		$this->seedAssets();
	}

	// spec: IMMICH-004.19
	public function testItTrashesRestoresAndSetsTheFieldsOfTheBlock(): void {
		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
			['assetId' => self::RESTORED, 'restore' => true, 'archived' => false, 'immichRating' => 2],
			['assetId' => self::RATED, 'archived' => true, 'rating' => 4, 'immichRating' => 4],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::REJECT, 'state' => 'written'],
			['assetId' => self::RESTORED, 'state' => 'written'],
			['assetId' => self::RATED, 'state' => 'written'],
		]], $answer);
		$this->assertSame(['ids' => [self::REJECT], 'force' => false], $this->lastImmichBody('DELETE /assets'));
		$this->assertSame(['ids' => [self::RESTORED]], $this->lastImmichBody('POST /trash/restore/assets'));
		$this->assertSame(['visibility' => 'timeline'], $this->lastImmichBody('PUT /assets/' . self::RESTORED));
		$this->assertSame(['visibility' => 'archive', 'rating' => 4], $this->lastImmichBody('PUT /assets/' . self::RATED));
		$this->assertSame(['DELETE', 'POST', 'PUT', 'PUT'], array_column($this->immichRequests, 'method'));
	}

	// spec: IMMICH-004.4
	public function testAFavouriteAndARatingClearedGoInOneUpdate(): void {
		$this->decide(self::PICK, Flag::Picked, 0);
		$this->write()->write($this->connection(), [['assetId' => self::PICK, 'favorite' => true, 'rating' => null, 'immichRating' => null]]);

		$this->assertSame(['isFavorite' => true, 'rating' => null], $this->lastImmichBody('PUT /assets/' . self::PICK));
	}

	// spec: IMMICH-004.9
	public function testAnAssetWithNothingToSendIsWrittenWithoutACall(): void {
		$answer = $this->write()->write($this->connection(), [['assetId' => self::PICK, 'immichRating' => 5]]);

		$this->assertSame(['results' => [['assetId' => self::PICK, 'state' => 'written']]], $answer);
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.21
	public function testItStoresTheSavedDecisionAndImmichsRatingOfEachWrittenAsset(): void {
		$this->immichAnswers('PUT /assets/' . self::PICK, 400, ['message' => 'Not found or no asset.update access']);

		$this->write()->write($this->connection(), [
			['assetId' => self::RATED, 'rating' => -1, 'immichRating' => -1],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertEquals(new WrittenState(Flag::Rejected, 4, -1), $this->written(self::RATED));
		$this->assertNull($this->written(self::PICK));
	}

	// spec: IMMICH-004.29
	public function testARatingKeptFromImmichIsSavedAsTheDecisionsWithImmichsUpdatedAt(): void {
		$this->immichAnswers('PUT /assets/' . self::RESTORED, 400, ['message' => 'Not found or no asset.update access']);

		$this->write()->write($this->connection(), [
			['assetId' => self::PICK, 'immichRating' => 2, 'keptUpdatedAt' => self::KEPT_AT],
			['assetId' => self::RATED, 'archived' => true, 'immichRating' => -1, 'keptUpdatedAt' => self::KEPT_AT],
			['assetId' => self::RESTORED, 'archived' => false, 'immichRating' => 3, 'keptUpdatedAt' => self::KEPT_AT],
		]);

		$pick = $this->decisions->find('alice', 'alice-phone', [self::PICK])[self::PICK];
		$this->assertSame([2, Flag::Picked, self::KEPT_AT], [$pick->rating, $pick->flag, $pick->assetUpdatedAt]);
		$this->assertEquals(new WrittenState(Flag::Picked, 2, 2), $pick->written);
		$this->assertSame(self::NOW, $this->decisions->rows['alice-phone/' . self::PICK]['updatedAt']);
		$this->assertEquals(new WrittenState(Flag::Rejected, 0, -1), $this->written(self::RATED));
		$restored = $this->decisions->find('alice', 'alice-phone', [self::RESTORED])[self::RESTORED];
		$this->assertSame([2, '2026-11-21T20:33:35.789Z', null], [$restored->rating, $restored->assetUpdatedAt, $restored->written]);
	}

	// spec: IMMICH-004.29
	public function testARatingKeptFromImmichAsNoneIsSavedAsNoStars(): void {
		$this->write()->write($this->connection(), [['assetId' => self::RATED, 'immichRating' => null, 'keptUpdatedAt' => self::KEPT_AT]]);

		$rated = $this->decisions->find('alice', 'alice-phone', [self::RATED])[self::RATED];
		$this->assertSame([0, self::KEPT_AT], [$rated->rating, $rated->assetUpdatedAt]);
		$this->assertEquals(new WrittenState(Flag::Rejected, 0, null), $rated->written);
	}

	// spec: IMMICH-004.10
	public function testARefusedUpdateFailsAloneAndTheOthersAreWritten(): void {
		$this->immichAnswers('PUT /assets/' . self::RATED, 400, ['message' => 'Not found or no asset.update access']);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::RATED, 'state' => 'failed', 'error' => 'rejected'],
			['assetId' => self::PICK, 'state' => 'written'],
		]], $answer);
	}

	// spec: IMMICH-004.20
	public function testOnlyAnAssetSavedAsARejectIsTrashed(): void {
		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::PICK, 'trash' => true, 'immichRating' => 5],
			['assetId' => self::UNDECIDED, 'trash' => true, 'immichRating' => null],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::PICK, 'state' => 'failed', 'error' => 'request'],
			['assetId' => self::UNDECIDED, 'state' => 'failed', 'error' => 'unknown-asset'],
		]], $answer);
		$this->assertSame([], $this->immichRequests);
	}

	/** @return array<string, array{mixed}> */
	public static function malformed(): array {
		$trash = ['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null];
		return [
			'no body' => [null],
			'no asset' => [[]],
			'not a list' => [['a' => $trash]],
			'an asset twice' => [[$trash, $trash]],
			'more than 100' => [array_map(static fn (int $n): array => ['assetId' => sprintf('00000000-0000-4000-8000-%012d', $n), 'immichRating' => null], range(1, 101))],
			'a malformed id' => [[['assetId' => 'IMG_0001', 'immichRating' => null]]],
			'force' => [[[...$trash, 'force' => true]]],
			'an unknown field' => [[['assetId' => self::PICK, 'isFavorite' => true, 'immichRating' => 5]]],
			'a kind' => [[['assetId' => self::PICK, 'favorite' => true, 'kind' => 'screenshot', 'immichRating' => 5]]],
			'no Immich rating' => [[['assetId' => self::PICK, 'favorite' => true]]],
			'a trash beside an update' => [[[...$trash, 'archived' => true]]],
			'a trash that is false' => [[['assetId' => self::REJECT, 'trash' => false, 'immichRating' => null]]],
			'a restore that is false' => [[['assetId' => self::RESTORED, 'restore' => false, 'immichRating' => 2]]],
			'an unflag without a restore' => [[['assetId' => self::REJECT, 'unflag' => true, 'immichRating' => null]]],
			'an unflag beside a trash' => [[[...$trash, 'unflag' => true]]],
			'an unflag that is false' => [[['assetId' => self::REJECT, 'restore' => true, 'unflag' => false, 'immichRating' => null]]],
			'a rating of 0' => [[['assetId' => self::RATED, 'rating' => 0, 'immichRating' => 0]]],
			'a rating above 5' => [[['assetId' => self::RATED, 'rating' => 6, 'immichRating' => 6]]],
			'a rating unlike Immichs' => [[['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 3]]],
			'a favourite that is no boolean' => [[['assetId' => self::PICK, 'favorite' => 1, 'immichRating' => 5]]],
			'a kept rating beside a rating' => [[['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4, 'keptUpdatedAt' => self::KEPT_AT]]],
			'a kept updatedAt that is empty' => [[['assetId' => self::PICK, 'immichRating' => 2, 'keptUpdatedAt' => '']]],
			'a kept updatedAt too long' => [[['assetId' => self::PICK, 'immichRating' => 2, 'keptUpdatedAt' => str_repeat('1', 33)]]],
			'a kept updatedAt that is no string' => [[['assetId' => self::PICK, 'immichRating' => 2, 'keptUpdatedAt' => 1]]],
		];
	}

	// spec: IMMICH-004.2, IMMICH-004.5, IMMICH-004.19, IMMICH-004.34, IMMICH-006.11
	#[DataProvider('malformed')]
	public function testAMalformedBodyIsABadRequestAndSendsNothing(mixed $body): void {
		$this->assertFailsWith(ImmichError::Request, fn (): array => $this->write()->write($this->connection(), $body));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.5
	public function testOneHundredAssetsAreOneRequest(): void {
		$assets = array_map(static fn (int $n): array => ['assetId' => sprintf('00000000-0000-4000-8000-%012d', $n), 'immichRating' => null], range(1, 100));

		$this->assertCount(100, $this->write()->write($this->connection(), $assets)['results']);
	}
}
