<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeShares;
use OCP\Files\Folder;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;

/** `UserShares` and the `FolderShares` it answers. */
final class UserSharesTest extends TestCase {
	use FakeFiles;
	use FakeShares;

	private const int TRIP = 20;
	private const int DAY = 21;
	private const int PLAIN = 22;

	/** @var array<string, Folder> by path below the user's files */
	private array $folders = [];

	#[\Override]
	protected function setUp(): void {
		$this->folders['/'] = $this->folder('', fileId: 1);
		foreach (['/Photos' => 10, '/Photos/Trip' => self::TRIP, '/Photos/Trip/Day' => self::DAY, '/Photos/Plain' => self::PLAIN] as $path => $fileId) {
			$this->folders[$path] = $this->folder($path, fileId: $fileId, parent: fn (): Folder => $this->folders[dirname($path)]);
		}
	}

	// spec: DELETE-005.5
	public function testASharedFileMarksItsFolderAndASharedFolderEveryFolderBelow(): void {
		$this->shares = [self::DAY => [300]];
		$this->assertSame(['/Photos/Trip/Day'], $this->shared());

		$this->shares = [10 => [self::TRIP]];
		$this->assertSame(['/Photos', '/Photos/Trip', '/Photos/Trip/Day'], $this->shared());
	}

	// spec: DELETE-005.5
	public function testWithoutASharePlacesAreNotSharedAndNoFileIsLookedUp(): void {
		$this->assertSame([], $this->shared());
		$this->assertSame([], $this->parentLookups);
	}

	// spec: DELETE-005.5
	public function testAsksOncePerShareTypeForAllSharesAlsoExpiredOnesHoweverManyFolders(): void {
		$this->shares = [10 => [self::TRIP]];

		$this->shared();

		$types = [IShare::TYPE_USER, IShare::TYPE_GROUP, IShare::TYPE_LINK, IShare::TYPE_EMAIL, IShare::TYPE_REMOTE, IShare::TYPE_REMOTE_GROUP, IShare::TYPE_CIRCLE, IShare::TYPE_ROOM, IShare::TYPE_DECK];
		$this->assertSame(array_map(static fn (int $type): array => ['alice', $type, null, false, -1, 0, false], $types), $this->shareCalls);
	}

	// spec: DELETE-005.5
	public function testAMountTheUserSharesOnMarksTheFolderItLiesIn(): void {
		$this->shares = [900 => [901]];
		$this->shareMounts = [self::USER_ROOT . '/Photos/Plain/From Bob/' => 901, self::USER_ROOT . '/Photos/Trip/Other/' => 902];

		$this->assertSame(['/Photos/Plain'], $this->shared());
	}

	// spec: DELETE-005.5
	public function testAProviderOfNoKnownTypeIsAskedPerFolder(): void {
		$this->foreignShares = ['sciencemesh' => [10 => [self::TRIP], self::PLAIN => [400]]];

		$this->assertSame(['/Photos', '/Photos/Trip', '/Photos/Trip/Day', '/Photos/Plain'], $this->shared());
	}

	// spec: DELETE-005.5
	public function testLooksTheParentsOfManySharesUpInParts(): void {
		$this->shares = [self::PLAIN => range(1_000, 2_999), self::DAY => [3_000]];

		$this->assertSame(['/Photos/Trip/Day', '/Photos/Plain'], $this->shared());
		$this->assertSame([1_000, 1_000, 1], $this->parentLookups);
	}

	// spec: DELETE-005.58
	public function testAProviderThatHidesItsFailureStillFails(): void {
		$this->teamFailure = new \RuntimeException('teams are down');

		$this->expectExceptionObject($this->teamFailure);
		$this->shared();
	}

	/** @return list<string> the paths of the folders that count as shared */
	private function shared(): array {
		$shares = $this->userShares()->of('alice', $this->folders['/']);
		return array_keys(array_filter($this->folders, $shares->isShared(...)));
	}
}
