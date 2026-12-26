<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\ContentHashMapper;
use OCA\Honeycomb\Db\FileCacheHashes;
use OCA\Honeycomb\Db\VisualHashMapper;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** The joins of the stored hashes with Nextcloud's file cache, on every Nextcloud image CI covers (ADR 0049). */
#[Group('canary')]
final class FileCacheHashesTest extends DbTestCase {
	private const string USER = 'honeycomb-hashes';
	private const string PASSWORD = 'honeycomb-hashes-Passw0rd-long!';
	private const string HASH = '0123456789abcdef';

	private IUserManager $users;
	private Folder $trip;
	private Folder $other;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$this->users->get(self::USER)?->delete();
		$this->users->createUser(self::USER, self::PASSWORD);
		$home = Server::get(IRootFolder::class)->getUserFolder(self::USER);
		$this->trip = $home->newFolder('Trip');
		$this->other = $home->newFolder('Other');
	}

	#[\Override]
	protected function tearDown(): void {
		$this->users->get(self::USER)?->delete();
		parent::tearDown();
	}

	private function hashes(): FileCacheHashes {
		return new FileCacheHashes($this->db);
	}

	private function visual(File $file, int $method = 1, ?string $etag = null): VisualHash {
		return new VisualHash($file->getId(), $etag ?? $file->getEtag(), $method, self::HASH);
	}

	// spec: DUPLICATES-009.12
	public function testAnswersTheCurrentVisualHashesOfTheFoldersAndTheMethodAskedFor(): void {
		$current = $this->trip->newFile('a.jpg', 'a');
		$old = $this->trip->newFile('b.jpg', 'b');
		$otherMethod = $this->trip->newFile('c.jpg', 'c');
		$elsewhere = $this->other->newFile('d.jpg', 'd');
		(new VisualHashMapper($this->db))->replace([$this->visual($current), $this->visual($old, etag: 'old'), $this->visual($otherMethod, 2), $this->visual($elsewhere)]);

		$found = iterator_to_array($this->hashes()->visual([$this->trip->getId()], 1), false);

		$this->assertSame([['fileId' => $current->getId(), 'parent' => $this->trip->getId(), 'hash' => self::HASH]], $found);
		$this->assertSame([], iterator_to_array($this->hashes()->visual([], 1), false));
	}

	// spec: DUPLICATES-009.12
	public function testAnswersTheEntriesOfASizeWithTheirFolders(): void {
		$size = 7_654;
		$this->trip->newFile('small.jpg', 'so the folder has another size');
		$first = $this->trip->newFile('a.jpg', str_repeat('a', $size));
		$second = $this->other->newFile('b.jpg', str_repeat('b', $size));
		$this->other->newFile('c.jpg', str_repeat('c', $size + 1));

		$this->assertEquals([$first->getId() => $this->trip->getId(), $second->getId() => $this->other->getId()], $this->hashes()->ofSize($size));
	}

	// spec: DUPLICATES-009.12
	public function testAnswersTheFilesWhoseCurrentContentHashIsAskedFor(): void {
		$current = $this->trip->newFile('a.jpg', 'a');
		$second = $this->other->newFile('b.jpg', 'b');
		$old = $this->other->newFile('c.jpg', 'c');
		$unasked = $this->other->newFile('d.jpg', 'd');
		[$one, $two, $three] = [hash('sha256', self::USER . 1), hash('sha256', self::USER . 2), hash('sha256', self::USER . 3)];
		(new ContentHashMapper($this->db))->replace([
			new ContentHash($current->getId(), $current->getEtag(), 1, $one),
			new ContentHash($second->getId(), $second->getEtag(), 1, $two),
			new ContentHash($old->getId(), 'old', 1, $one),
			new ContentHash($unasked->getId(), $unasked->getEtag(), 1, $three),
		]);

		$this->assertEquals([$current->getId() => $this->trip->getId(), $second->getId() => $this->other->getId()], $this->hashes()->ofContent([$one, $two]));
		$this->assertSame([], $this->hashes()->ofContent([]));
	}
}
