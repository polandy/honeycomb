<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\Cleanup;
use OCA\Honeycomb\Command\DeletionConfirm;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\Store\AppData;
use OCA\Honeycomb\Domain\Store\AppRemoval;
use OCA\Honeycomb\Service\Lifecycle\NonPhotoFlags;
use OCA\Honeycomb\Service\Lifecycle\OrphanedFlags;
use OCA\Honeycomb\Tests\Service\FakeExistingFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class CleanupTest extends TestCase {
	private FakeFlagStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeFlagStore();
	}

	private function command(?AppData $data = null, ?AppRemoval $removal = null): Cleanup {
		$store = $this->store;
		$store->rows = [7 => new FileFlag(7, Flag::Picked, false, 100), 8 => new FileFlag(8, Flag::Rejected, true, 100), 9 => new FileFlag(9, Flag::Unflagged, false, 100)];
		$files = new FakeExistingFiles();
		$files->vanished = [7];
		$files->trashed = [8];
		$files->nonPhotos = [9];
		return new Cleanup(new OrphanedFlags($store, $files), new NonPhotoFlags($store, $files), $store, $data ?? new FakeAppData([]), $removal ?? new FakeAppRemoval([]), new DeletionConfirm());
	}

	// spec: DECISIONS-001.32
	public function testIsNamedForOcc(): void {
		$this->assertSame('honeycomb:cleanup', $this->command()->getName());
	}

	// spec: DECISIONS-001.32
	public function testPrintsHowManyRowsItRemovedAndNoneTheSecondTime(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute([]));
		$this->assertStringContainsString('Removed 2 orphaned flag rows.', $tester->getDisplay());
		$this->assertSame(Command::SUCCESS, $tester->execute([]));
		$this->assertStringContainsString('Removed 0 orphaned flag rows.', $tester->getDisplay());
	}

	// spec: DECISIONS-001.50
	public function testNonPhotosDryRunCountsTheRowsAndRemovesNone(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['--non-photos' => true, '--dry-run' => true]));
		$this->assertStringContainsString('Dry run: 1 flag row of a file that is no photo would be removed, nothing was deleted.', $tester->getDisplay());
		$this->assertSame([7, 8, 9], array_keys($this->store->rows));
	}

	// spec: DECISIONS-001.50
	public function testNonPhotosRemovesTheRowsOfFilesThatAreNoPhotoAndNoneTheSecondTime(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['--non-photos' => true]));
		$this->assertStringContainsString('Removed 1 flag row of a file that is no photo.', $tester->getDisplay());
		$this->assertSame([7, 8], array_keys($this->store->rows));
		$this->assertSame(Command::SUCCESS, $tester->execute(['--non-photos' => true]));
		$this->assertStringContainsString('Removed 0 flag rows of a file that is no photo.', $tester->getDisplay());
	}

	// spec: DECISIONS-001.48
	public function testUnflaggedDryRunCountsTheRowsAndWritesNothing(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['--unflagged' => true, '--dry-run' => true]));
		$this->assertStringContainsString('Dry run: 1 unflagged row would be removed, nothing was removed.', $tester->getDisplay());
		$this->assertSame([7, 8, 9], array_keys($this->store->rows));
		$this->assertSame(0, $this->store->writeCalls);
	}

	// spec: DECISIONS-001.48
	public function testUnflaggedRemovesOnlyTheUnflaggedRowsWithoutKeepRaw(): void {
		$tester = new CommandTester($this->command());
		$this->store->rows[10] = new FileFlag(10, Flag::Unflagged, true, 100);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--unflagged' => true]));
		$this->assertStringContainsString('Removed 1 unflagged row.', $tester->getDisplay());
		$this->assertSame([7, 8, 10], array_keys($this->store->rows));
		$this->assertSame(Flag::Picked, $this->store->rows[7]->flag);
	}

	// spec: DECISIONS-001.48
	public function testUnflaggedLeavesTheOrphansAlone(): void {
		$tester = new CommandTester($this->command());

		$tester->execute(['--unflagged' => true]);

		$this->assertStringNotContainsString('orphaned', $tester->getDisplay());
	}

	// spec: DECISIONS-001.48
	public function testUnflaggedNamesAFailureAndFails(): void {
		$tester = new CommandTester($this->command());
		$this->store->readFails = true;

		$this->assertSame(Command::FAILURE, $tester->execute(['--unflagged' => true]));
		$this->assertStringContainsString('Could not remove the unflagged rows', $tester->getDisplay());
	}

	private function data(): FakeAppData {
		return new FakeAppData(['honeycomb_decisions' => 5, 'honeycomb_hashes' => 2, 'preferences' => 0]);
	}

	// spec: DECISIONS-001.35
	public function testDryRunCountsEveryTableAndDeletesNothing(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--dry-run' => true]));
		$this->assertStringContainsString('honeycomb_decisions: 5', $tester->getDisplay());
		$this->assertStringContainsString('honeycomb_hashes: 2', $tester->getDisplay());
		$this->assertStringContainsString('Dry run', $tester->getDisplay());
		$this->assertSame(5, $data->rows['honeycomb_decisions']);
	}

	// spec: DECISIONS-001.35
	public function testAllEmptiesEveryTableAndPrintsWhatWent(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--force' => true]));
		$this->assertStringContainsString('honeycomb_decisions: 5', $tester->getDisplay());
		$this->assertStringContainsString('Removed 7 rows.', $tester->getDisplay());
		$this->assertSame(['honeycomb_decisions' => 0, 'honeycomb_hashes' => 0, 'preferences' => 0], $data->rows);
	}

	// spec: DECISIONS-001.35
	public function testAllNamesADatabaseFailureAndFails(): void {
		$data = $this->data();
		$data->failure = new \RuntimeException('connection lost');
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::FAILURE, $tester->execute(['--all' => true, '--force' => true]));
		$this->assertStringContainsString('connection lost', $tester->getDisplay());
		$this->assertStringNotContainsString('Removed', $tester->getDisplay());
	}

	// spec: DECISIONS-001.35
	public function testDryRunWithoutAllRefusesAndRemovesNothing(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::FAILURE, $tester->execute(['--dry-run' => true]));
		$this->assertStringContainsString('--all', $tester->getDisplay());
		$this->assertSame(5, $data->rows['honeycomb_decisions']);
		$this->assertStringNotContainsString('Removed', $tester->getDisplay());
	}

	// spec: DECISIONS-001.35
	public function testDryRunNamesACountFailureAndFails(): void {
		$data = $this->data();
		$data->failure = new \RuntimeException('connection lost');
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::FAILURE, $tester->execute(['--all' => true, '--dry-run' => true]));
		$this->assertStringContainsString('Could not count the honeycomb tables: connection lost', $tester->getDisplay());
		$this->assertStringNotContainsString('Dry run', $tester->getDisplay());
	}

	private function removal(): FakeAppRemoval {
		return new FakeAppRemoval(['honeycomb_decisions', 'honeycomb_flags']);
	}

	// spec: DECISIONS-001.38
	public function testDropNamesEachDroppedTableAndTheNextStep(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--force' => true]));
		$this->assertStringContainsString('Dropped honeycomb_decisions', $tester->getDisplay());
		$this->assertStringContainsString('Dropped honeycomb_flags', $tester->getDisplay());
		$this->assertStringContainsString('Dropped 2 tables', $tester->getDisplay());
		$this->assertStringContainsString('occ app:enable honeycomb', $tester->getDisplay());
		$this->assertStringContainsString('occ app:remove honeycomb', $tester->getDisplay());
		$this->assertSame([], $removal->tables);
	}

	// spec: DECISIONS-001.38
	public function testDropAgainDropsNothingAndSucceeds(): void {
		$tester = new CommandTester($this->command(null, new FakeAppRemoval([])));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--force' => true]));
		$this->assertStringContainsString('Dropped 0 tables', $tester->getDisplay());
	}

	// spec: DECISIONS-001.38
	public function testDropDoesNotEmptyTheRowsFirst(): void {
		$data = $this->data();
		$data->failure = new \RuntimeException('no such table: oc_honeycomb_folder_done');
		$tester = new CommandTester($this->command($data, $this->removal()));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--force' => true]));
	}

	// spec: DECISIONS-001.38
	public function testDropDryRunNamesTheTablesAndRemovesNothing(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--dry-run' => true]));
		$this->assertStringContainsString('Would drop honeycomb_decisions', $tester->getDisplay());
		$this->assertStringContainsString('Dry run: 2 tables would be dropped, nothing was removed.', $tester->getDisplay());
		$this->assertSame(['honeycomb_decisions', 'honeycomb_flags'], $removal->tables);
	}

	// spec: DECISIONS-001.38
	public function testDropNamesADatabaseFailureAndFails(): void {
		$removal = $this->removal();
		$removal->failure = new \RuntimeException('connection lost');
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::FAILURE, $tester->execute(['--all' => true, '--drop' => true, '--force' => true]));
		$this->assertStringContainsString('Could not drop the honeycomb tables: connection lost', $tester->getDisplay());
		$this->assertStringNotContainsString('Dropped', $tester->getDisplay());
	}

	// spec: DECISIONS-001.38
	public function testDropWithoutAllRefusesAndRemovesNothing(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::FAILURE, $tester->execute(['--drop' => true]));
		$this->assertStringContainsString('--drop needs --all', $tester->getDisplay());
		$this->assertSame(['honeycomb_decisions', 'honeycomb_flags'], $removal->tables);
	}

	/** @return array<string, array{array<string, bool>, string}> */
	public static function refusedUnflaggedOptions(): array {
		return [
			'with --all' => [['--unflagged' => true, '--all' => true], '--unflagged cannot go with --all, --drop or --non-photos.'],
			'with --drop' => [['--unflagged' => true, '--drop' => true], '--unflagged cannot go with --all, --drop or --non-photos.'],
			'dry run alone' => [['--dry-run' => true], '--dry-run needs --all, --unflagged or --non-photos.'],
		];
	}

	/** @param array<string, bool> $options */
	#[DataProvider('refusedUnflaggedOptions')]
	// spec: DECISIONS-001.48
	public function testRefusesAnOptionMixThatMakesNoSenseAndRemovesNothing(array $options, string $message): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));
		$rows = $this->store->rows;

		$this->assertSame(Command::FAILURE, $tester->execute($options + ['--force' => true]));
		$this->assertStringContainsString($message, $tester->getDisplay());
		$this->assertSame($rows, $this->store->rows);
		$this->assertSame(5, $data->rows['honeycomb_decisions']);
	}

	// spec: DECISIONS-001.46
	public function testAllAsksAfterTheCountsAndEmptiesOnYes(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));
		$tester->setInputs(['yes']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true], ['interactive' => true]));
		$this->assertStringContainsString('honeycomb_decisions: 5', $tester->getDisplay());
		$this->assertStringContainsString('Delete these rows? This cannot be undone.', $tester->getDisplay());
		$this->assertStringContainsString('Removed 7 rows.', $tester->getDisplay());
		$this->assertSame(['honeycomb_decisions' => 0, 'honeycomb_hashes' => 0, 'preferences' => 0], $data->rows);
	}

	// spec: DECISIONS-001.46
	public function testAllRemovesNothingOnNoAndSucceeds(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));
		$tester->setInputs(['no']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true], ['interactive' => true]));
		$this->assertStringContainsString('honeycomb_decisions: 5', $tester->getDisplay());
		$this->assertStringContainsString('Nothing was removed.', $tester->getDisplay());
		$this->assertStringNotContainsString('Removed 7', $tester->getDisplay());
		$this->assertSame(['honeycomb_decisions' => 5, 'honeycomb_hashes' => 2, 'preferences' => 0], $data->rows);
	}

	// spec: DECISIONS-001.46
	public function testAllDefaultsToNoOnAnEmptyAnswer(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));
		$tester->setInputs(['']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true], ['interactive' => true]));
		$this->assertSame(5, $data->rows['honeycomb_decisions']);
	}

	// spec: DECISIONS-001.46
	public function testAllWithoutATerminalNeedsForceAndRemovesNothing(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::FAILURE, $tester->execute(['--all' => true], ['interactive' => false]));
		$this->assertStringContainsString('--force', $tester->getDisplay());
		$this->assertSame(5, $data->rows['honeycomb_decisions']);
	}

	// spec: DECISIONS-001.46
	public function testAllWithForceNeverAsks(): void {
		$data = $this->data();
		$tester = new CommandTester($this->command($data));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--force' => true], ['interactive' => false]));
		$this->assertStringNotContainsString('This cannot be undone', $tester->getDisplay());
		$this->assertSame(0, $data->rows['honeycomb_decisions']);
	}

	// spec: DECISIONS-001.46
	public function testDryRunNeverAsks(): void {
		$tester = new CommandTester($this->command($this->data(), $this->removal()));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--dry-run' => true], ['interactive' => true]));
		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--dry-run' => true], ['interactive' => true]));
		$this->assertStringNotContainsString('This cannot be undone', $tester->getDisplay());
	}

	// spec: DECISIONS-001.46
	public function testDropAsksAfterTheTablesAndDropsOnYes(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));
		$tester->setInputs(['yes']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true], ['interactive' => true]));
		$this->assertStringContainsString('Would drop honeycomb_decisions', $tester->getDisplay());
		$this->assertStringContainsString('Delete these rows? This cannot be undone.', $tester->getDisplay());
		$this->assertStringContainsString('Dropped 2 tables', $tester->getDisplay());
		$this->assertSame([], $removal->tables);
	}

	// spec: DECISIONS-001.46
	public function testDropRemovesNothingOnNo(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));
		$tester->setInputs(['no']);

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true], ['interactive' => true]));
		$this->assertStringContainsString('Nothing was removed.', $tester->getDisplay());
		$this->assertSame(0, $removal->removals);
		$this->assertSame(['honeycomb_decisions', 'honeycomb_flags'], $removal->tables);
	}

	// spec: DECISIONS-001.46
	public function testDropWithoutATerminalNeedsForceAndRemovesNothing(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::FAILURE, $tester->execute(['--all' => true, '--drop' => true], ['interactive' => false]));
		$this->assertStringContainsString('--force', $tester->getDisplay());
		$this->assertSame(0, $removal->removals);
		$this->assertSame(['honeycomb_decisions', 'honeycomb_flags'], $removal->tables);
	}

	// spec: DECISIONS-001.46
	public function testDropWithForceNeverAsks(): void {
		$removal = $this->removal();
		$tester = new CommandTester($this->command(null, $removal));

		$this->assertSame(Command::SUCCESS, $tester->execute(['--all' => true, '--drop' => true, '--force' => true], ['interactive' => false]));
		$this->assertStringNotContainsString('This cannot be undone', $tester->getDisplay());
		$this->assertSame(1, $removal->removals);
	}

	// spec: DECISIONS-001.46
	public function testOrphanCleanupAcceptsForceAndNeverAsks(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['--force' => true], ['interactive' => false]));
		$this->assertStringContainsString('Removed 2 orphaned flag rows.', $tester->getDisplay());
	}
}
