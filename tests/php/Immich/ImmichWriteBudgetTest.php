<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\WrittenState;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichWriteBudgetTest extends TestCase {
	use SeedsWriteAssets;
	use WritesToImmich;

	#[\Override]
	protected function setUp(): void {
		$this->seedAssets();
	}

	// spec: IMMICH-004.38
	public function testEachSuccessIsStoredBeforeTheNextCallIsSent(): void {
		$stored = null;
		$this->immichRoute('PUT /assets/' . self::PICK, function () use (&$stored): array {
			$stored = $this->written(self::RATED);
			return [500, '', 'application/json'];
		});

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertEquals(new WrittenState(Flag::Rejected, 4, 4), $stored);
		$this->assertEquals(new WrittenState(Flag::Rejected, 4, 4), $this->written(self::RATED));
		$this->assertNull($this->written(self::PICK));
		$this->assertSame('failed', $answer['results'][1]['state']);
	}

	// spec: IMMICH-004.38
	public function testAnExhaustedTimeBudgetFailsTheRestAsBusyWithoutAnotherCall(): void {
		$this->immichRoute('PUT /assets/' . self::RATED, function (): array {
			$this->now += 60;
			return [200, '{}', 'application/json'];
		});

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::RATED, 'state' => 'written'],
			['assetId' => self::PICK, 'state' => 'failed', 'error' => 'busy'],
		]], $answer);
		$this->assertNull($this->lastImmichBody('PUT /assets/' . self::PICK));
		$this->assertNull($this->written(self::PICK));
	}

	// spec: IMMICH-004.38
	public function testOnceImmichIsBusyTheAssetsLeftFailAsBusyWithoutAnotherCall(): void {
		$this->immichAnswers('PUT /assets/' . self::RATED, 429, ['message' => 'Too Many Requests']);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['busy', 'busy'], array_column($answer['results'], 'error'));
		$this->assertNull($this->lastImmichBody('PUT /assets/' . self::PICK));
	}

	/** @return array<string, array{array<string, mixed>}> */
	public static function contradictions(): array {
		return [
			'a favourite off for a pick' => [['assetId' => self::PICK, 'favorite' => false, 'immichRating' => 5]],
			'a favourite on for a reject' => [['assetId' => self::RATED, 'favorite' => true, 'immichRating' => 4]],
			'an archive for an unflagged asset' => [['assetId' => self::RESTORED, 'archived' => true, 'immichRating' => 2]],
			'no archive for a reject' => [['assetId' => self::RATED, 'archived' => false, 'immichRating' => 4]],
			'a rating unlike the decisions' => [['assetId' => self::RATED, 'rating' => 3, 'immichRating' => 3]],
			'no rating for a rated pick' => [['assetId' => self::PICK, 'rating' => null, 'immichRating' => null]],
			'the rejected rating for a pick' => [['assetId' => self::PICK, 'rating' => -1, 'immichRating' => -1]],
			'a restore of a reject without the unflag' => [['assetId' => self::RATED, 'restore' => true, 'immichRating' => 4]],
		];
	}

	// spec: IMMICH-004.39
	/** @param array<string, mixed> $change */
	#[DataProvider('contradictions')]
	public function testAFieldThatContradictsTheSavedDecisionFailsAsARequestAndSendsNothing(array $change): void {
		$answer = $this->write()->write($this->connection(), [$change]);

		$this->assertSame(['results' => [['assetId' => (string)$change['assetId'], 'state' => 'failed', 'error' => 'request']]], $answer);
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-004.39
	public function testTheRejectedRatingOfARejectAndNoRatingOfAnUnratedAssetAreAccepted(): void {
		$this->decide(self::UNDECIDED, Flag::Unflagged, 0);
		$this->immichAnswers('PUT /assets/' . self::UNDECIDED, 200, []);
		$this->immichAnswers('PUT /assets/' . self::REJECT, 200, []);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'rating' => -1, 'immichRating' => -1],
			['assetId' => self::UNDECIDED, 'rating' => null, 'immichRating' => null],
		]);

		$this->assertSame(['written', 'written'], array_column($answer['results'], 'state'));
	}

	// spec: IMMICH-004.10
	public function testARefusedBulkTrashIsRepeatedPerAssetSoOnlyTheRefusedOneFails(): void {
		$this->decide(self::RESTORED, Flag::Rejected, 0);
		$this->immichRoute('DELETE /assets', static fn (array $options): array => in_array(self::RESTORED, self::idsOf((string)$options['body']), true)
			? [400, '{"message":"Not found or no asset.delete access"}', 'application/json'] : [204, '', 'application/json']);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
			['assetId' => self::RESTORED, 'trash' => true, 'immichRating' => 2],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::REJECT, 'state' => 'written'],
			['assetId' => self::RESTORED, 'state' => 'failed', 'error' => 'unknown-asset'],
		]], $answer);
		$this->assertSame([[self::REJECT, self::RESTORED], [self::REJECT], [self::RESTORED]], $this->trashedIds());
	}

	// spec: IMMICH-004.12
	public function testATrashWithoutAssetDeleteFailsWithTheScopeAndTheUpdatesGoOn(): void {
		$this->immichAnswers('DELETE /assets', 403, ['message' => 'Missing required permission: asset.delete']);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::REJECT, 'state' => 'failed', 'error' => 'scope'],
			['assetId' => self::PICK, 'state' => 'written'],
		]], $answer);
	}

	public function testAFailedRestoreSendsNoUpdateForItsAsset(): void {
		$this->immichAnswers('POST /trash/restore/assets', 403, ['message' => 'Missing required permission: asset.delete']);

		$answer = $this->write()->write($this->connection(), [['assetId' => self::RESTORED, 'restore' => true, 'archived' => false, 'immichRating' => 2]]);

		$this->assertSame(['results' => [['assetId' => self::RESTORED, 'state' => 'failed', 'error' => 'scope']]], $answer);
		$this->assertNull($this->lastImmichBody('PUT /assets/' . self::RESTORED));
	}

	public function testOnceImmichDoesNotAnswerEveryAssetNotYetWrittenFailsWithoutAnotherCall(): void {
		$this->immichDown('PUT /assets/' . self::RATED);

		$answer = $this->write()->write($this->connection(), [
			['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
			['assetId' => self::RATED, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'immichRating' => 5],
		]);

		$this->assertSame(['results' => [
			['assetId' => self::REJECT, 'state' => 'written'],
			['assetId' => self::RATED, 'state' => 'failed', 'error' => 'unreachable'],
			['assetId' => self::PICK, 'state' => 'failed', 'error' => 'unreachable'],
		]], $answer);
		$this->assertNull($this->lastImmichBody('PUT /assets/' . self::PICK));
		$this->assertEquals(new WrittenState(Flag::Rejected, 0, null), $this->written(self::REJECT));
	}

	/** @return list<list<string>> */
	private function trashedIds(): array {
		$bodies = array_filter($this->immichRequests, static fn (array $request): bool => $request['method'] === 'DELETE');
		return array_values(array_map(static fn (array $request): array => self::idsOf((string)$request['options']['body']), $bodies));
	}

	/** @return list<string> the `ids` of a bulk call's body */
	private static function idsOf(string $body): array {
		/** @var array{ids: list<string>} $decoded */
		$decoded = json_decode($body, true, 512, JSON_THROW_ON_ERROR);
		return $decoded['ids'];
	}
}
