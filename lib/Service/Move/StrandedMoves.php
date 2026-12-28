<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

use OCA\Honeycomb\Service\Files\FolderSearch;
use OCA\Honeycomb\Service\Files\SearchComparison;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\AuditAction;
use OCA\Honeycomb\Service\Safety\FileAudit;
use OCP\Files\AlreadyExistsException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeDetector;
use OCP\Files\Node;
use OCP\IUser;

/** Files a replacing move left under its temporary name when its process ended between the steps, found and renamed back in their folder; never deleted (MOVE-002.19, .20, ADR 0081). */
final class StrandedMoves {
	/** The older form's name, before the file id. */
	private const string RECOVERED = 'recovered-';
	/** The MIME type of a file Nextcloud does not know. */
	private const string UNKNOWN_MIME = 'application/octet-stream';

	public function __construct(
		private UserFolderResolver $folders,
		private IMimeTypeDetector $mimeTypes,
		private FileAudit $audit,
		private NameLock $names,
	) {
	}

	/**
	 * The user's files under a temporary name of either form, through the file cache's name search.
	 * @return list<File>
	 */
	public function find(IUser $user): array {
		$search = new FolderSearch($user, SearchComparison::nameLike(TemporaryName::PREFIX . '%'));
		$found = [];
		foreach ($this->folders->userFolder($user)->search($search) as $node) {
			if ($node instanceof File && TemporaryName::matches($node->getName())) {
				$found[$node->getId()] = $node;
			}
		}
		return array_values($found);
	}

	/**
	 * Renames the file in its folder to the name it had, or to its recovered name when that is taken, holding the name meanwhile.
	 * @return string the name it got
	 * @throws AlreadyExistsException when both names are taken; the file keeps its name
	 * @throws \OCP\Files\NotPermittedException|\OCP\Lock\LockedException|\OCP\Files\InvalidPathException|\OCP\Files\NotFoundException from the move; the file keeps its name
	 */
	public function restore(File $file): string {
		$folder = $file->getParent();
		$fileId = $file->getId();
		$owner = $file->getOwner()?->getUID() ?? '';
		try {
			$name = $this->renameToFreeName($folder, $file);
		} catch (AlreadyExistsException $e) {
			throw $e;
		} catch (\Throwable $e) {
			$this->audit->record(AuditAction::Move, $owner, $fileId, MoveResult::of($e)->value);
			throw $e;
		}
		$this->audit->record(AuditAction::Move, $owner, $fileId, MoveResult::Moved->value, [FileAudit::TARGET_FOLDER_ID => $folder->getId()]);
		return $name;
	}

	/** Renames to the first free one of the name it had and its recovered name. */
	private function renameToFreeName(Folder $folder, File $file): string {
		$name = TemporaryName::original($file->getName()) ?? self::RECOVERED . $file->getId() . $this->extensionOf($file->getMimetype());
		try {
			return $this->placeAs($folder, $file, $name);
		} catch (AlreadyExistsException) {
			$extension = TemporaryName::extension($name);
			return $this->placeAs($folder, $file, substr($name, 0, strlen($name) - strlen($extension)) . ' (recovered ' . $file->getId() . ')' . $extension);
		}
	}

	/** @throws AlreadyExistsException when the name is taken; nothing is renamed */
	private function placeAs(Folder $folder, File $file, string $name): string {
		$this->names->place($folder, $name, static fn (): Node => $file->move($folder->getPath() . '/' . $name));
		return $name;
	}

	/** The first extension Nextcloud maps to the MIME type, with its dot, or `''`. */
	private function extensionOf(string $mime): string {
		if ($mime === self::UNKNOWN_MIME) {
			return '';
		}
		foreach ($this->mimeTypes->getAllMappings() as $extension => $mimes) {
			if (($mimes[0] ?? null) === $mime) {
				return '.' . $extension;
			}
		}
		return '';
	}
}
