<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\ClassificationMapper;
use OCA\Honeycomb\Db\ImmichConnectionRowsMapper;
use OCA\Honeycomb\Db\ImmichDecisionMapper;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\Adoption;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\ListingFilters;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** The classified kinds beside the decided assets' facets, against a real database (IMMICH-006). */
final class ClassificationMapperTest extends DbTestCase {
	/** More rows than one `IN` list takes. */
	private const int BEYOND_CHUNK = 2_500;
	private const string TABLE = 'honeycomb_immich_assets';

	private ClassificationMapper $kinds;
	private ImmichDecisionMapper $decisions;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->kinds = new ClassificationMapper($this->db);
		$this->decisions = new ImmichDecisionMapper($this->db);
	}

	public function testRecordsNewAssetsAndReplacesTheKindOfKnownOnes(): void {
		$this->kinds->record('alice', 'alice-phone', [self::asset(1), self::asset(2, AssetKind::Screenshot, 'screenshot-name')], 100);
		$this->kinds->record('alice', 'alice-phone', [self::asset(1, AssetKind::Messenger, 'signal-name', 'Pixel 7'), self::asset(2)], 200);

		$this->assertSame([
			[self::id(1), 'messenger', 'signal-name', 'Pixel 7', 200],
			[self::id(2), 'photo', null, null, 200],
		], $this->rows('alice-phone'));
	}

	public function testAHiddenAssetSeenAgainWithTheSameFacetsCountsAgain(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1)], 100);
		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 100);
		$this->decisions->markHidden('alice', 'alice-phone', [self::id(1) => true]);
		$this->assertSame(0, $this->kinds->count('alice', 'alice-phone'));

		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 200);

		$this->assertSame([[self::id(1), 'photo', null, null, 200]], $this->rows('alice-phone'));
		$this->assertSame(1, $this->kinds->count('alice', 'alice-phone'));
	}

	public function testADecisionSavedWhileThePageIsStoredLeavesNoAssetUnseen(): void {
		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 100);

		$this->mapperMeetingASave()->record('alice', 'alice-phone', [self::asset(1)], 200);

		$this->assertSame([[self::id(1), 'photo', null, null, 200]], $this->rows('alice-phone'));
	}

	public function testRecordsAndForgetsMoreAssetsThanOneInListTakes(): void {
		$this->kinds->record('alice', 'alice-phone', array_map(self::asset(...), range(1, self::BEYOND_CHUNK)), 100);
		$this->assertSame(self::BEYOND_CHUNK, $this->kinds->count('alice', 'alice-phone'));

		$this->kinds->record('alice', 'alice-phone', [self::asset(7)], 200);
		$this->kinds->forgetUnseen('alice', 'alice-phone', 200);

		$this->assertSame([self::id(7)], array_column($this->rows('alice-phone'), 0));
	}

	// spec: IMMICH-006.17
	public function testADecidedAssetGoneFromImmichKeepsItsDecisionAndCountsNoMore(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1), self::decision(3)], 100);
		$this->kinds->record('alice', 'alice-phone', [self::asset(1), self::asset(2)], 100);
		$this->kinds->forgetUnseen('alice', 'alice-phone', 200);

		$this->assertEqualsCanonicalizing([self::id(1), self::id(3)], array_keys($this->decisions->find('alice', 'alice-phone', [self::id(1), self::id(2), self::id(3)])));
		$this->assertSame([self::id(1), self::id(3)], array_column($this->rows('alice-phone'), 0));
		$this->assertSame(0, $this->kinds->count('alice', 'alice-phone'));
		$this->assertSame([1], array_column($this->decisions->groups('alice', 'alice-phone', new ListingFilters([])), 'count'), 'Only the asset no pass has seen still counts.');

		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 300);

		$this->assertSame(1, $this->kinds->count('alice', 'alice-phone'));
	}

	public function testClassifyingADecidedAssetKeepsTheDecisionAndWhatItWasMadeOn(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1)], 100);

		$this->kinds->record('alice', 'alice-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name')], 200);

		$found = $this->decisions->find('alice', 'alice-phone', [self::id(1)])[self::id(1)];
		$this->assertSame([Flag::Picked, 4, AssetKind::Screenshot, 'decided-on'], [$found->flag, $found->rating, $found->kind, $found->assetUpdatedAt]);
	}

	public function testADecisionFromAnOlderListingKeepsTheClassifiedKind(): void {
		$this->kinds->record('alice', 'alice-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name')], 200);

		$this->decisions->save('alice', 'alice-phone', [self::decision(1), self::decision(2)], 300);

		$this->assertSame([
			[self::id(1), 'screenshot', 'screenshot-name', null, 200],
			[self::id(2), 'photo', null, null, null],
		], $this->rows('alice-phone'));
		$this->assertSame(1, $this->kinds->count('alice', 'alice-phone'));
	}

	// spec: IMMICH-006.8
	public function testUntilTheFirstPassHasFinishedClassifiedAssetsCountAsPhotos(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1), self::decision(2)], 100);
		$this->kinds->record('alice', 'alice-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name'), self::asset(2, AssetKind::Video)], 200);

		$this->assertSame([1], array_column($this->decisions->groups('alice', 'alice-phone', (new ListingFilters(['kinds' => ['photo']]))->unclassified()), 'count'));
		$this->assertSame([], $this->decisions->groups('alice', 'alice-phone', new ListingFilters(['kinds' => ['photo']])));
		$this->assertSame([1], array_column($this->decisions->groups('alice', 'alice-phone', new ListingFilters(['kinds' => ['video']])), 'count'));
	}

	// spec: IMMICH-006.7
	public function testAPageHoldsTheChosenKindsUndecidedOnesTooNewestFirst(): void {
		$this->kinds->record('alice', 'alice-phone', [
			self::asset(1, AssetKind::Screenshot, 'screenshot-name', null, 1_000),
			self::asset(2, AssetKind::Messenger, 'signal-name', null, 3_000),
			self::asset(3, AssetKind::Screenshot, 'screenshot-name', 'Pixel 7', 2_000),
			self::asset(4, AssetKind::Screenshot, 'screenshot-name', null, 2_000),
			self::asset(5, AssetKind::Photo, null, null, 4_000),
		], 100);
		$this->kinds->record('bob', 'bob-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name')], 100);
		$this->decisions->save('alice', 'alice-phone', [self::decision(4, 2_000)], 200);
		/** @param ?array{takenAt: int, assetId: string} $after */
		$page = fn (array $raw, ?array $after = null, int $limit = 9): array => $this->kinds->page('alice', 'alice-phone', new ListingFilters($raw), $after, $limit);
		$screenshots = ['kinds' => ['screenshot']];

		$this->assertSame([self::id(4) => 2_000, self::id(3) => 2_000, self::id(1) => 1_000], $page($screenshots));
		$this->assertSame([self::id(4)], array_keys($page($screenshots, null, 1)));
		$this->assertSame([self::id(3), self::id(1)], array_keys($page($screenshots, ['takenAt' => 2_000, 'assetId' => self::id(4)])));
		$this->assertSame([self::id(2), self::id(4), self::id(3), self::id(1)], array_keys($page(['kinds' => ['screenshot', 'messenger']])));
		$this->assertSame([self::id(3), self::id(1)], array_keys($page([...$screenshots, 'flags' => ['unflagged']])), 'The picked one is refused, the undecided ones pass.');
		$this->assertSame([self::id(4), self::id(3), self::id(1)], array_keys($page([...$screenshots, 'flags' => ['picked', 'unflagged'], 'rating' => ['op' => 'atLeast', 'value' => 0]])));
		$this->assertSame([self::id(3)], array_keys($page([...$screenshots, 'devices' => ['Pixel 7'], 'takenAfter' => 1_500])));
	}

	// spec: IMMICH-006.6, IMMICH-006.13
	public function testTheCountsAreTheConnectionsVisibleAssetsOfTheChosenKindsUnderTheTimeAndDeviceFilters(): void {
		$assets = [self::asset(1, AssetKind::Screenshot, 'screenshot-name', 'Pixel 7'), self::asset(2, AssetKind::Screenshot, 'screenshot-name', null, 2_000), self::asset(3, AssetKind::Messenger, 'signal-name'), self::asset(4)];
		$this->kinds->record('alice', 'alice-phone', $assets, 100);
		$this->kinds->record('bob', 'bob-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name')], 100);
		$counts = fn (array $raw): array => $this->kinds->counts('alice', 'alice-phone', new ListingFilters($raw + ['kinds' => ['screenshot', 'messenger']]));

		$this->assertEquals(['screenshot' => 2, 'messenger' => 1], $counts([]));
		$this->assertSame(['photo' => 1], $counts(['kinds' => ['photo', 'video']]));
		$this->assertSame(['screenshot' => 1], $counts(['takenAfter' => 1_500]));
		$this->assertSame(['screenshot' => 1], $counts(['devices' => ['Pixel 7']]));

		$this->decisions->markHidden('alice', 'alice-phone', [self::id(2) => true]);

		$this->assertEquals(['screenshot' => 1, 'messenger' => 1], $counts([]));
		$this->assertSame([self::id(1)], array_keys($this->kinds->page('alice', 'alice-phone', new ListingFilters(['kinds' => ['screenshot']]), null, 9)));
		$this->assertEqualsCanonicalizing([self::id(1), self::id(3)], array_keys($this->kinds->find('alice', 'alice-phone', array_map(self::id(...), [1, 2, 3, 9]))));
		$this->assertSame([], $this->kinds->find('alice', 'bob-phone', [self::id(1)]));
	}

	// spec: IMMICH-006.10
	public function testADecidedScreenshotNoPassHasSeenStaysAPhotoUntilOneHas(): void {
		$everyKind = new ListingFilters(['kinds' => ['photo', 'screenshot', 'messenger']]);
		$screenshots = new ListingFilters(['kinds' => ['screenshot']]);
		$request = ['assetId' => self::id(1), 'rating' => 4, 'colourLabel' => null, 'flag' => 'picked', 'keepRaw' => false, 'takenAt' => 1_000, 'cameraModel' => null, 'kind' => 'screenshot', 'assetUpdatedAt' => 'decided-on'];

		$this->decisions->save('alice', 'alice-phone', [AssetDecision::fromRequest($request)], 100);

		$this->assertSame(['photo' => 1], $this->kinds->counts('alice', 'alice-phone', $everyKind));
		$this->assertSame([], $this->kinds->page('alice', 'alice-phone', $screenshots, null, 9));
		$this->assertSame([], $this->decisions->groups('alice', 'alice-phone', $screenshots));
		$this->assertSame([], $this->kinds->find('alice', 'alice-phone', [self::id(1)]), 'Nothing classified it, so its entry is classified on its page.');

		$this->kinds->record('alice', 'alice-phone', [self::asset(1, AssetKind::Screenshot, 'screenshot-name')], 200);
		$this->decisions->save('alice', 'alice-phone', [AssetDecision::fromRequest(['rating' => 5] + $request)], 300);

		$this->assertSame(['screenshot' => 1], $this->kinds->counts('alice', 'alice-phone', $everyKind));
		$this->assertSame(AssetKind::Screenshot, $this->kinds->find('alice', 'alice-phone', [self::id(1)])[self::id(1)]->kind);
		$this->assertSame(5, $this->decisions->find('alice', 'alice-phone', [self::id(1)])[self::id(1)]->rating);
	}

	public function testAFoundAssetNamesTheVersionItsDecisionWasMadeOn(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1)], 100);
		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 200);

		$this->assertEquals([self::id(1) => new ClassifiedAsset(self::id(1), 1_000, null, AssetKind::Photo, null, 'decided-on')], $this->kinds->find('alice', 'alice-phone', [self::id(1)]));
	}

	public function testConnectionsAndUsersAreApart(): void {
		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 100);
		$this->kinds->record('bob', 'bob-phone', [self::asset(1), self::asset(2)], 100);

		$this->kinds->forgetUnseen('alice', 'alice-phone', 200);

		$this->assertSame(0, $this->kinds->count('alice', 'alice-phone'));
		$this->assertSame(0, $this->kinds->count('alice', 'bob-phone'));
		$this->assertSame(2, $this->kinds->count('bob', 'bob-phone'));
	}

	// spec: IMMICH-006.13
	public function testAConnectionHandedToAnotherUserGivesThemTheUndecidedAssetsOnly(): void {
		$this->kinds->record('alice', 'phone', [self::asset(1), self::asset(2), self::asset(3)], 100);
		$this->decisions->save('alice', 'phone', [self::decision(2)], 100);

		$this->kinds->record('bob', 'phone', [self::asset(1), self::asset(2)], 200);

		$this->assertSame([1, 2], [$this->kinds->count('bob', 'phone'), $this->kinds->count('alice', 'phone')]);
		$this->assertSame([], $this->decisions->find('bob', 'phone', [self::id(1), self::id(2)]));
		$this->assertArrayHasKey(self::id(2), $this->decisions->find('alice', 'phone', [self::id(2)]));
	}

	public function testHoldsTheAssetsAPassHasSeenWhoeverTheirUserIs(): void {
		$this->decisions->save('alice', 'phone', [self::decision(1)], 100);
		$this->assertFalse($this->kinds->holds('phone'));

		$this->kinds->record('alice', 'phone', [self::asset(1)], 100);

		$this->assertSame([true, false], [$this->kinds->holds('phone'), $this->kinds->holds('camera')]);
	}

	// spec: IMMICH-006.20
	public function testAdoptingMovesADecisionOverAnAssetTheNewConnectionOnlyClassified(): void {
		$this->decisions->save('alice', 'alice-old', [self::decision(1), self::decision(2), self::decision(4)], 100);
		$this->kinds->record('alice', 'alice-old', [self::asset(3)], 100);
		$this->kinds->record('alice', 'alice-new', [self::asset(1, AssetKind::Screenshot, 'screenshot-name'), self::asset(2), self::asset(3)], 200);
		$connections = new ImmichConnectionRowsMapper($this->db);

		$this->assertEquals(new Adoption(3, 0, 0), $connections->adopt('alice', 'alice-old', 'alice-new'));

		$this->assertEqualsCanonicalizing([self::id(1), self::id(2), self::id(4)], array_keys($this->decisions->find('alice', 'alice-new', array_map(self::id(...), [1, 2, 3, 4]))));
		$this->assertSame([
			[self::id(1), 'screenshot', 'screenshot-name', null, 200],
			[self::id(2), 'photo', null, null, 200],
			[self::id(3), 'photo', null, null, 200],
			[self::id(4), 'photo', null, null, null],
		], $this->rows('alice-new'));
	}

	public function testAConnectionWithOnlyClassifiedAssetsWaitsForNoAdoptionAndIsSwept(): void {
		$this->kinds->record('alice', 'alice-old', [self::asset(1)], 100);

		$this->assertSame([], (new ImmichConnectionRowsMapper($this->db))->connections());
		$this->assertSame(0, $this->decisions->keepOnly([]));

		$this->assertSame([], $this->rows('alice-old'));
	}

	public function testDeletingTheUserRemovesTheirAssetsOnly(): void {
		$this->kinds->record('alice', 'alice-phone', [self::asset(1)], 100);
		$this->kinds->record('bob', 'bob-phone', [self::asset(1)], 100);

		$this->kinds->forgetUser('alice');

		$this->assertSame([], $this->rows('alice-phone'));
		$this->assertCount(1, $this->rows('bob-phone'));
	}

	/** A mapper that finds every row put anew and unseen after its first statement, as a decision saved meanwhile leaves it. */
	private function mapperMeetingASave(): ClassificationMapper {
		$statements = 0;
		$db = $this->createStub(IDBConnection::class);
		$db->method('beginTransaction')->willReturnCallback(fn () => $this->db->beginTransaction());
		$db->method('commit')->willReturnCallback(fn () => $this->db->commit());
		$db->method('rollBack')->willReturnCallback(fn () => $this->db->rollBack());
		$db->method('getQueryBuilder')->willReturnCallback(function () use (&$statements): IQueryBuilder {
			if (++$statements === 2) {
				$save = $this->db->getQueryBuilder();
				$save->update(self::TABLE)->set('seen_at', $save->createNamedParameter(null, IQueryBuilder::PARAM_NULL))->executeStatement();
			}
			return $this->db->getQueryBuilder();
		});
		return new ClassificationMapper($db);
	}

	private static function id(int $n): string {
		return sprintf('00000000-0000-4000-8000-%012d', $n);
	}

	private static function asset(int $n, AssetKind $kind = AssetKind::Photo, ?string $rule = null, ?string $model = null, int $takenAt = 1_000): ClassifiedAsset {
		return new ClassifiedAsset(self::id($n), $takenAt, $model, $kind, $rule, 'in-immich');
	}

	private static function decision(int $n, int $takenAt = 1_000): AssetDecision {
		return new AssetDecision(self::id($n), 4, null, Flag::Picked, false, $takenAt, null, AssetKind::Photo, 'decided-on');
	}

	/** @return list<array{string, string, ?string, ?string, ?int}> the id, kind, rule, camera model and last pass of each asset of the connection */
	private function rows(string $connectionId): array {
		$query = $this->db->getQueryBuilder();
		$result = $query->select('asset_id', 'kind', 'kind_rule', 'camera_model', 'seen_at')->from(self::TABLE)
			->where($query->expr()->eq('connection_id', $query->createNamedParameter($connectionId)))
			->orderBy('asset_id')->executeQuery();
		$text = static fn (mixed $value): ?string => $value === null ? null : (string)$value;
		$rows = array_map(static fn (array $row): array => [(string)$row['asset_id'], (string)$row['kind'], $text($row['kind_rule']), $text($row['camera_model']), $row['seen_at'] === null ? null : (int)$row['seen_at']], $result->fetchAll());
		$result->closeCursor();
		return $rows;
	}
}
