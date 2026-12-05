<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Move\StrandedMoves;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;

/** Finding and restoring a stranded move against the file cache and search of a real Nextcloud. */
final class StrandedMovesFilesTest extends DbTestCase {
	private const string USER = 'honeycomb-stranded';
	private const string PASSWORD = 'honeycomb-stranded-Passw0rd-long!';

	private static int $tests = 0;

	private IUserManager $users;
	private IUser $user;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$uid = self::USER . '-' . ++self::$tests;
		$this->users->get($uid)?->delete();
		$user = $this->users->createUser($uid, self::PASSWORD);
		$this->assertInstanceOf(IUser::class, $user);
		$this->user = $user;
	}

	#[\Override]
	protected function tearDown(): void {
		$this->user->delete();
		parent::tearDown();
	}

	private function photos(): Folder {
		return Server::get(IRootFolder::class)->getUserFolder($this->user->getUID())->newFolder('Photos/2026');
	}

	/** @return array<int, string> file id → name */
	private static function names(Folder $folder): array {
		$names = [];
		foreach ($folder->getDirectoryListing() as $node) {
			$names[$node->getId()] = $node->getName();
		}
		ksort($names);
		return $names;
	}

	// spec: MOVE-002.19
	public function testFindsAndRestoresBothFormsUnderTheirFileIds(): void {
		$photos = $this->photos();
		$new = $photos->newFile('.honeycomb-41-IMG_0001.JPG', 'jpeg');
		$old = $photos->newFile('.honeycomb-42', 'raw');
		$photos->newFile('.honeycomb-notes', 'mine');
		$stranded = Server::get(StrandedMoves::class);

		$found = $stranded->find($this->user);
		$this->assertEqualsCanonicalizing([$new->getId(), $old->getId()], array_map(static fn (File $file): int => $file->getId(), $found));
		foreach ($found as $file) {
			$stranded->restore($file);
		}

		$this->assertSame([$new->getId() => 'IMG_0001.JPG', $old->getId() => 'recovered-' . $old->getId(), $photos->get('.honeycomb-notes')->getId() => '.honeycomb-notes'], self::names($photos));
		$this->assertSame([], $stranded->find($this->user));
	}

	// spec: MOVE-002.20
	public function testATakenNameIsNotOverwritten(): void {
		$photos = $this->photos();
		$taken = $photos->newFile('IMG_0001.JPG', 'taken');
		$new = $photos->newFile('.honeycomb-41-IMG_0001.JPG', 'stranded');

		$this->assertSame('IMG_0001 (recovered ' . $new->getId() . ').JPG', Server::get(StrandedMoves::class)->restore($new));

		$this->assertSame([$taken->getId() => 'IMG_0001.JPG', $new->getId() => 'IMG_0001 (recovered ' . $new->getId() . ').JPG'], self::names($photos));
		$this->assertSame('taken', $taken->getContent());
	}
}
