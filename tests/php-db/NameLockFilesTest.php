<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Service\Move\NameLock;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;

/** What core does to a taken name, and that the lock on names keeps the file there, in a real Nextcloud (ADR 0018). */
final class NameLockFilesTest extends DbTestCase {
	private const string USER = 'honeycomb-names';
	private const string PASSWORD = 'honeycomb-names-Passw0rd-long!';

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

	/** The reason for the lock, which `FakeTree` copies: core replaces the file and keeps it nowhere. */
	public function testCoresMoveOverwritesATakenName(): void {
		$photos = $this->photos();
		$lost = $photos->newFile('x.jpg', 'first')->getId();
		$photos->newFile('y.jpg', 'second')->move($photos->getPath() . '/x.jpg');

		$file = $photos->get('x.jpg');
		$this->assertInstanceOf(File::class, $file);
		$this->assertSame('second', $file->getContent());
		$this->assertNotSame($lost, $file->getId());
		$this->assertNull(Server::get(IRootFolder::class)->getUserFolder($this->user->getUID())->getFirstNodeById($lost));
	}

	// spec: MOVE-002.22, MOVE-006.37
	public function testATakenNameKeepsItsFileAndAFreeOneIsHeldWhileItIsTaken(): void {
		$photos = $this->photos();
		$names = Server::get(NameLock::class);
		$first = $photos->newFile('a.jpg', 'first');
		$second = $photos->newFile('b.jpg', 'second');
		$held = null;

		$names->place($photos, 'x.jpg', function () use ($names, $photos, $first, &$held): Node {
			$held = $names->isHeld($photos, 'X.JPG');
			return $first->move($photos->getPath() . '/x.jpg');
		});
		foreach (['move', 'copy'] as $way) {
			try {
				$names->place($photos, 'x.jpg', static fn (): Node => $way === 'move' ? $second->move($photos->getPath() . '/x.jpg') : $second->copy($photos->getPath() . '/x.jpg'));
				$this->fail("The $way took a taken name");
			} catch (AlreadyExistsException $e) {
				$this->assertSame('x.jpg', $e->getMessage());
			}
		}

		$this->assertTrue($held);
		$this->assertFalse($names->isHeld($photos, 'x.jpg'));
		$kept = $photos->get('x.jpg');
		$this->assertInstanceOf(File::class, $kept);
		$this->assertSame(['first', 'second'], [$kept->getContent(), $second->getContent()]);
	}
}
