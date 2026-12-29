<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

/** The counts after *Write to Immich* trashed or archived assets, against a library that keeps the state. */
final class ImmichCountsWrittenBackTest extends TestCase {
	use ClassifiesKinds;
	use WritesToImmich;

	private const int UPLOADS = 100;
	private const int REJECTS = 30;
	private const int PICKS = 10;

	private FakeImmichLibrary $library;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->decisions = new FakeImmichDecisionStore();
		for ($n = 1; $n <= self::UPLOADS; $n++) {
			$this->library->add(self::id($n), 1_795_000_000 - $n);
			$flag = $n <= self::REJECTS ? Flag::Rejected : ($n <= self::REJECTS + self::PICKS ? Flag::Picked : null);
			if ($flag !== null) {
				$this->decide(self::id($n), $flag, 0);
			}
		}
		$this->immichRoute('POST /search/statistics', fn (array $options): array => $this->library->statistics($options));
		$this->immichRoute('DELETE /assets', fn (array $options): array => $this->library->trash($options));
		$this->immichAnswers('GET /search/suggestions', 200, []);
	}

	// spec: IMMICH-002.13
	public function testWrittenBackRejectsLeaveTheTotalAndTheFlagGroupsTogether(): void {
		$this->writeRejects(self::REJECTS);

		$counts = $this->counts();

		$this->assertSame(
			['total' => 70, 'undecided' => 60, 'decided' => 10, 'flags' => ['picked' => 10, 'rejected' => 0, 'unflagged' => 60]],
			['total' => $counts['total'], 'undecided' => $counts['undecided'], 'decided' => $counts['decided'], 'flags' => $counts['flags']],
		);
	}

	// spec: IMMICH-002.13
	public function testRejectsStillInTheTimelineCountAsRejected(): void {
		$counts = $this->counts();

		$this->assertSame([100, 60, 30], [$counts['total'], $counts['flags']['unflagged'], $counts['flags']['rejected']]);
	}

	// spec: IMMICH-002.13
	public function testAnArchivedAssetCountsInNoGroupAndAnUnflaggingRestoreBringsItBack(): void {
		$this->immichAnswers('PUT /assets/' . self::id(1), 200, ['id' => self::id(1)]);
		$this->immichAnswers('POST /trash/restore/assets', 200, ['count' => 1]);
		$this->write()->write($this->connection(), [['assetId' => self::id(1), 'archived' => true, 'immichRating' => null]]);

		$this->assertSame(29, $this->counts()['flags']['rejected']);

		$this->write()->write($this->connection(), [['assetId' => self::id(1), 'restore' => true, 'unflag' => true, 'archived' => false, 'immichRating' => null]]);

		$counts = $this->counts();

		$this->assertSame([29, 61], [$counts['flags']['rejected'], $counts['flags']['unflagged']]);
	}

	// spec: IMMICH-002.13
	public function testASaveKeepsTheMarkOfAHiddenRow(): void {
		$this->writeRejects(self::REJECTS);

		$this->decisions->save('alice', 'alice-phone', [new AssetDecision(self::id(1), 3, null, Flag::Rejected, false, 1_795_000_000, null, AssetKind::Photo, 'x')], 0);

		$this->assertSame(0, $this->counts()['flags']['rejected']);
	}

	// spec: IMMICH-002.13
	public function testNoNumberGoesBelowZeroWhenImmichCountsFewerThanTheRows(): void {
		$this->immichRoute('POST /search/statistics', static fn (): array => [200, '{"total":5}', 'application/json']);

		for ($n = self::REJECTS + 1; $n <= self::REJECTS + self::PICKS; $n++) {
			$this->decide(self::id($n), Flag::Picked, 3);
		}

		$counts = $this->counts();

		$this->assertSame([5, 0, 5, 0], [$counts['total'], $counts['undecided'], $counts['decided'], $counts['ratings'][0]]);
	}

	private function writeRejects(int $count): void {
		$ids = array_map(self::id(...), range(1, $count));
		for ($start = 0; $start < $count; $start += 100) {
			$this->write()->write($this->connection(), array_map(static fn (string $id): array => ['assetId' => $id, 'trash' => true, 'immichRating' => null], array_slice($ids, $start, 100)));
		}
	}

	/** @return array{total: int, undecided: int, decided: int, flags: array<string, int>, ratings: array<int, int>, ...<string, mixed>} */
	private function counts(): array {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$counts = (new ImmichCounts(new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock()), new ImmichSearchFilter(), $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()))->of($this->connection(), [], []);
		/** @var array{total: int, undecided: int, decided: int, flags: array<string, int>, ratings: array<int, int>, ...<string, mixed>} */
		return json_decode(json_encode($counts, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
	}

	private static function id(int $n): string {
		return sprintf('00000000-0000-4000-8000-%012d', $n);
	}
}
