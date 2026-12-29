<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Server;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

/** Files of the test's user `$uid` and of `$otherUid`, who shares with them, created through the node API. */
trait UserFiles {
	private function home(string $uid): Folder {
		return Server::get(IRootFolder::class)->getUserFolder($uid);
	}

	/**
	 * Creates the files at `$paths` in the user's files, with their folders; `$content` is no JPEG unless given.
	 * @param list<string> $paths
	 */
	private function files(string $uid, array $paths, string $content = 'x'): Folder {
		$home = $this->home($uid);
		foreach ($paths as $path) {
			$this->folderAt($home, dirname($path))->newFile(basename($path), $content);
		}
		return $home;
	}

	private function folderAt(Folder $home, string $path): Folder {
		$folder = $home;
		foreach (array_filter(explode('/', $path), static fn (string $name): bool => $name !== '' && $name !== '.') as $name) {
			$next = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFolder($name);
			assert($next instanceof Folder);
			$folder = $next;
		}
		return $folder;
	}

	/**
	 * Creates `$count` empty JPEGs in each of `$folders` below `$parent` straight on disk and scans them in, faster than one node each.
	 * @param list<string> $folders
	 */
	private function bulk(Folder $parent, array $folders, int $count): void {
		foreach ($folders as $name) {
			$folder = $this->folderAt($parent, $name);
			$local = (string)$folder->getStorage()->getLocalFile($folder->getInternalPath());
			for ($n = 0; $n < $count; $n++) {
				touch(sprintf('%s/IMG_%04d.jpg', $local, $n));
			}
		}
		$parent->getStorage()->getScanner()->scan($parent->getInternalPath());
	}

	/**
	 * Shares the other user's `$node` with the user at `$permissions` and moves its mount to `$target` in the user's files.
	 * @param int<0, 31> $permissions
	 */
	private function share(Node $node, int $permissions, string $target): void {
		$shares = Server::get(IShareManager::class);
		$share = $shares->newShare();
		$share->setNode($node)->setShareType(IShare::TYPE_USER)->setSharedWith($this->uid)
			->setSharedBy($this->otherUid)->setShareOwner($this->otherUid)->setPermissions($permissions);
		$shares->createShare($share);
		$this->nextRequest();
		$home = $this->home($this->uid);
		$home->get($node->getName())->move($home->getPath() . $target);
		$this->nextRequest();
	}

	/**
	 * Sets the user's mounts up anew: from 3 s after a process's first share event on, Nextcloud leaves a changed share to the user's next setup.
	 * @psalm-suppress UndefinedClass the server's own class, which the OCP stubs leave out
	 */
	private function nextRequest(): void {
		\OC_Util::tearDownFS();
		\OC_Util::setupFS($this->uid);
	}
}
