<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\Flag;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The delete run's photos chosen in the grid, whatever their flag (ADR 0138). */
final class ChosenPhotosRunTest extends TestCase {
	use RejectsRunFixture;

	#[\Override]
	protected function setUp(): void {
		$this->setUpRun();
	}

	/**
	 * Starts, steps once and answers the results of each file per picture.
	 * @return array<int, list<string>>
	 */
	private function stepped(): array {
		$run = $this->job()->step($this->user(), 10)['run'];
		$this->assertNotNull($run);
		return array_map(static fn (array $files): array => array_column($files, 'result'), array_column($run['answers'], 'files', 'id'));
	}

	/** @return array{id: int, folder: string, files: list<array{fileId: int, etag: string}>, bytes: int, flag: string} */
	private static function pair(int $first, int $second, string $flag): array {
		return array_replace(self::chosen($first, $flag), ['files' => [...self::pictures($first)[0]['files'], ...self::pictures($second)[0]['files']]]);
	}

	/** @return iterable<string, array{array{?Flag, ?Flag}, array{?Flag, ?Flag}, string, bool}> the pair's rows at the start and at the move, the flag shown and whether the pair goes */
	public static function pairs(): iterable {
		yield 'only the second file picked' => [[Flag::Unflagged, Flag::Unflagged], [Flag::Unflagged, Flag::Picked], 'unflagged', false];
		yield 'only the second file rescued' => [[Flag::Rejected, Flag::Rejected], [Flag::Rejected, Flag::Unflagged], 'rejected', false];
		yield 'files that disagreed from the start' => [[Flag::Picked, Flag::Unflagged], [Flag::Picked, Flag::Unflagged], 'picked', true];
		yield 'neither file with the flag shown' => [[Flag::Picked, Flag::Unflagged], [Flag::Picked, Flag::Unflagged], 'rejected', false];
	}

	/**
	 * @param array{?Flag, ?Flag} $atStart
	 * @param array{?Flag, ?Flag} $atMove
	 */
	// spec: DELETE-002.49, DELETE-005.28
	#[DataProvider('pairs')]
	public function testEveryFileOfAPairHoldsIt(array $atStart, array $atMove, string $shown, bool $goes): void {
		$this->rejectedFiles(1, 2);
		$this->setRow(1, $atStart[0]);
		$this->setRow(2, $atStart[1]);
		$this->job()->start($this->user(), [self::pair(1, 2, $shown)]);
		$this->setRow(1, $atMove[0]);
		$this->setRow(2, $atMove[1]);

		$result = $goes ? 'trashed' : 'decisionChanged';
		$this->assertSame([1 => [$result, $result]], $this->stepped());
		$this->assertSame($goes ? [1, 2] : [], $this->trashed);
	}

	// spec: DELETE-002.49, DELETE-005.53
	public function testAnUnchangedPickOfALaterPartGoes(): void {
		$this->rejectedFiles(1, 2);
		$this->setRow(2, Flag::Picked);
		$run = $this->job()->start($this->user(), [self::chosen(1, 'rejected')])['run'];
		$this->job()->add($this->user(), $run['id'], [self::chosen(2, 'picked')]);

		$this->assertSame([1 => ['trashed'], 2 => ['trashed']], $this->stepped());
	}

	// spec: DELETE-002.49, DELETE-005.28, DELETE-005.53
	public function testARejectOfALaterPartRescuedWithItsRowCleanedUpStays(): void {
		$this->rejectedFiles(1, 2);
		$run = $this->job()->start($this->user(), [self::chosen(1, 'rejected')])['run'];
		$this->job()->add($this->user(), $run['id'], [self::chosen(2, 'rejected')]);
		$this->setRow(2, null);

		$this->assertSame([1 => ['trashed'], 2 => ['decisionChanged']], $this->stepped());
		$this->assertSame([1], $this->trashed);
	}

	// spec: DELETE-002.49
	public function testAFlagShownFromASidecarThatGetsItsRowMeanwhileIsNoNewDecision(): void {
		$this->rejectedFiles(1, 2);
		$this->setRow(1, null);
		$this->setRow(2, null);
		$this->job()->start($this->user(), [self::chosen(1, 'picked'), self::chosen(2, 'unflagged')]);
		$this->setRow(1, Flag::Picked);
		$this->setRow(2, Flag::Picked);

		$this->assertSame([1 => ['trashed'], 2 => ['decisionChanged']], $this->stepped());
	}

	// spec: DELETE-002.49, DELETE-005.27
	public function testAQueuedPhotoDecidedAnewAndConfirmedAgainGoes(): void {
		$this->rejectedFiles(1, 2);
		$this->setRow(1, Flag::Unflagged);
		$this->job()->start($this->user(), [self::chosen(1, 'unflagged'), ...self::pictures(2)]);
		$this->setRow(1, Flag::Picked);
		$run = $this->job()->start($this->user(), [['id' => 7] + self::chosen(1, 'picked')])['run'];

		$this->assertSame(2, $run['total']);
		$this->assertSame(['trashed'], $this->stepped()[1]);
	}

	// spec: DELETE-002.49, DELETE-005.27
	public function testARepeatedStartDoesNotLiftTheHoldOfAPhotoDecidedAnew(): void {
		$this->rejectedFiles(1);
		$this->job()->start($this->user(), [self::chosen(1, 'rejected')]);
		$this->setRow(1, null);
		$this->job()->start($this->user(), [self::chosen(1, 'rejected')]);

		$this->assertSame([1 => ['decisionChanged']], $this->stepped());
		$this->assertSame([], $this->trashed);
	}

	// spec: DELETE-002.49
	public function testNoAnswerSaysTheRowsOfTheFilesSent(): void {
		$this->rejectedFiles(1, 99);
		$pair = self::pair(1, 99, 'rejected');

		$start = $this->job()->start($this->user(), [$pair])['run'];
		$status = $this->job()->status($this->user(), 0, true)['run'];

		$this->assertSame([[$pair], [$pair]], [$start['pictures'] ?? null, $status['pictures'] ?? null]);
	}
}
