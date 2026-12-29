<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\ImmichAdopt;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Immich\ImmichPosition;
use OCA\Honeycomb\Tests\Immich\FakeImmichConnectionRows;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichPositionStore;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Service\AppConfigStub;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class ImmichAdoptTest extends TestCase {
	use AppConfigStub;

	private const string PATH = '/run/secrets/honeycomb/connections.json';
	private const string ASSET = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	private const string OTHER = '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

	private FakeLocalFiles $files;
	private FakeImmichDecisionStore $store;
	private FakeImmichPositionStore $positions;
	private string $configured = self::PATH;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLocalFiles();
		$this->files->files[self::PATH] = json_encode(['version' => 1, 'connections' => [
			$this->entry('alice-new', 'alice'),
			$this->entry('alice-camera', 'alice'),
			$this->entry('bob-phone', 'bob'),
		]], JSON_THROW_ON_ERROR);
		$this->store = new FakeImmichDecisionStore();
		$this->decide('alice-old', self::ASSET, 1);
		$this->decide('alice-old', self::OTHER, 1);
		$this->decide('alice-new', self::OTHER, 5);
		$this->positions = new FakeImmichPositionStore();
		$this->positions->save('alice', new ImmichPosition('alice-old', self::ASSET, 1_795_000_000, 1, 2, 1_795_000_000));
	}

	// spec: IMMICH-003.33
	public function testIsNamedForOcc(): void {
		$this->assertSame('honeycomb:immich:adopt', $this->command()->getName());
	}

	// spec: IMMICH-003.33
	public function testMovesTheRowsAndThePositionExceptAssetsTheNewConnectionHasAndPrintsTheCounts(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']));

		$this->assertStringContainsString('Moved 1 decision row and 1 position from alice-old to alice-new; skipped 1 decision row whose asset alice-new already has.', $tester->getDisplay());
		$this->assertEqualsCanonicalizing(['alice-new/' . self::ASSET, 'alice-new/' . self::OTHER, 'alice-old/' . self::OTHER], array_keys($this->store->rows));
		$this->assertSame(5, $this->store->rows['alice-new/' . self::OTHER]['decision']->rating);
		$this->assertSame('alice', $this->store->rows['alice-new/' . self::ASSET]['user']);
		$this->assertSame(['alice-new'], array_keys($this->positions->rows['alice']));
	}

	// spec: IMMICH-003.33
	public function testADryRunPrintsTheCountsAndMovesNothingWhileTheSameRunWithoutItMoves(): void {
		$rows = $this->store->rows;
		$positions = $this->positions->rows;
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new', '--dry-run' => true]));

		$this->assertStringContainsString('Dry run: would move 1 decision row and 1 position from alice-old to alice-new; would skip 1 decision row whose asset alice-new already has. Nothing was moved.', $tester->getDisplay());
		$this->assertSame($rows, $this->store->rows);
		$this->assertSame($positions, $this->positions->rows);

		$tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']);
		$this->assertNotSame($rows, $this->store->rows);
	}

	// spec: IMMICH-003.33
	public function testASecondRunMovesNothing(): void {
		$tester = new CommandTester($this->command());
		$tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']);
		$rows = $this->store->rows;

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']));

		$this->assertStringContainsString('Moved 0 decision rows and 0 positions from alice-old to alice-new; skipped 1 decision row whose asset alice-new already has.', $tester->getDisplay());
		$this->assertSame($rows, $this->store->rows);
	}

	/** @return array<string, array{array<string, string>, string}> */
	public static function refused(): array {
		return [
			'a connection of another user' => [['user' => 'alice', 'old' => 'alice-old', 'new' => 'bob-phone'], 'bob-phone is not a connection of alice in the connections file; nothing was moved.'],
			'an unknown connection' => [['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-tablet'], 'alice-tablet is not a connection of alice in the connections file; nothing was moved.'],
			'an old connection still in the file' => [['user' => 'alice', 'old' => 'alice-camera', 'new' => 'alice-new'], 'alice-camera is still a connection of alice in the connections file; nothing was moved.'],
			'the same connection' => [['user' => 'alice', 'old' => 'alice-new', 'new' => 'alice-new'], 'alice-new is still a connection of alice in the connections file; nothing was moved.'],
		];
	}

	// spec: IMMICH-003.33
	/** @param array<string, string> $arguments */
	#[DataProvider('refused')]
	public function testRefusesAndMovesNothing(array $arguments, string $message): void {
		$rows = $this->store->rows;
		$positions = $this->positions->rows;
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::FAILURE, $tester->execute($arguments));

		$this->assertStringContainsString($message, $tester->getDisplay());
		$this->assertSame($rows, $this->store->rows);
		$this->assertSame($positions, $this->positions->rows);
	}

	// spec: IMMICH-003.33
	public function testABrokenConnectionsFileMovesNothing(): void {
		$this->configured = '';
		$rows = $this->store->rows;
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::FAILURE, $tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']));

		$this->assertStringContainsString('The Immich connections file is not configured, missing or invalid; nothing was moved.', $tester->getDisplay());
		$this->assertSame($rows, $this->store->rows);
	}

	// spec: IMMICH-003.33
	public function testAMoveThatMeetsTheClassificationJobIsTriedAgain(): void {
		$tester = new CommandTester($this->command(conflicts: 1));

		$this->assertSame(Command::SUCCESS, $tester->execute(['user' => 'alice', 'old' => 'alice-old', 'new' => 'alice-new']));

		$this->assertArrayHasKey('alice-new/' . self::ASSET, $this->store->rows);
	}

	private function command(int $conflicts = 0): ImmichAdopt {
		$rows = new FakeImmichConnectionRows($this->store, $this->positions);
		$rows->conflicts = $conflicts;
		$config = $this->appConfigStub();
		$config->setValueString('honeycomb', 'connections_file', $this->configured);
		return new ImmichAdopt(
			new Connections($config, $this->files, new ConnectionsFileShape(), new FakeLogger()),
			$rows,
		);
	}

	private function decide(string $connectionId, string $assetId, int $rating): void {
		$this->store->decide('alice', $connectionId, new AssetDecision($assetId, $rating, null, Flag::Picked, false, 1_795_000_000, null, AssetKind::Photo, 'x'));
	}

	/** @return array<string, string> */
	private function entry(string $id, string $user): array {
		return ['id' => $id, 'user' => $user, 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => "/run/secrets/honeycomb/$id.key"];
	}
}
