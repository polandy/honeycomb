<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Constants;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IUser;

/** The one check whether a file id is a photo, sidecar or listed file in the user's files, at a given version. */
final class UserPhotos {
	/** The one photo type that embeds XMP the client reads (ADR 0023). */
	private const string JPEG_MIME = 'image/jpeg';
	private const array SIDECAR_ENDINGS = ['.xmp', '.XMP'];
	/** A folder whose files may be flagged: XMP is written there, as a new sidecar or into the file (ADR 0039). */
	private const int RATEABLE = Constants::PERMISSION_UPDATE | Constants::PERMISSION_CREATE;

	public function __construct(
		private UserFolderResolver $userFolders,
	) {
	}

	/**
	 * The file ids in `$etags` whose file the user reaches as a photo still at that etag, in the given order.
	 * @param array<int, string> $etags the etag per file id
	 * @return list<int>
	 */
	public function current(IUser $user, array $etags): array {
		if ($etags === []) {
			return [];
		}
		$photos = $this->filesOf($user, array_keys($etags), PhotoFiles::isMedia(...));
		return array_values(array_filter(array_keys($etags), static fn (int $fileId): bool => ($photos[$fileId] ?? null)?->getEtag() === $etags[$fileId]));
	}

	/**
	 * The file ids the user reaches as a photo, at any version, in the given order.
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function photos(IUser $user, array $fileIds): array {
		return $this->reached($user, $fileIds, PhotoFiles::isMedia(...));
	}

	/**
	 * Whether the user may set the flag of each photo they reach, by file id: a right on its folder, read once per folder, and on the file itself, which may be shared alone.
	 * @param list<int> $fileIds
	 * @return array<int, bool>
	 */
	public function rateable(IUser $user, array $fileIds): array {
		return $this->reach($user, $fileIds)->rateable;
	}

	/**
	 * What the user reaches of `$fileIds` in one search: the photos with their rights and the files that are no photo.
	 * @param list<int> $fileIds
	 */
	public function reach(IUser $user, array $fileIds): Reach {
		$folderRateable = [];
		$rateable = [];
		$nonPhotos = [];
		foreach ($this->filesOf($user, $fileIds, static fn (): bool => true) as $fileId => $file) {
			if (!PhotoFiles::isMedia($file)) {
				$nonPhotos[$fileId] = true;
				continue;
			}
			$folder = dirname($file->getPath());
			$folderRateable[$folder] ??= ($file->getParent()->getPermissions() & self::RATEABLE) === self::RATEABLE;
			$rateable[$fileId] = $folderRateable[$folder] && ($file->getPermissions() & Constants::PERMISSION_UPDATE) !== 0;
		}
		return new Reach($rateable, array_values(array_filter($fileIds, static fn (int $fileId): bool => isset($nonPhotos[$fileId]))));
	}

	/** Whether the user may mark the folder done: the flag's rule, update and create (FOLDERS-006). */
	public function folderRateable(Folder $folder): bool {
		return ($folder->getPermissions() & self::RATEABLE) === self::RATEABLE;
	}

	/**
	 * The file ids the user reaches as an XMP sidecar, in the given order.
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function sidecars(IUser $user, array $fileIds): array {
		return $this->reached($user, $fileIds, PhotoFiles::isSidecar(...));
	}

	/**
	 * The file ids the user reaches as a JPEG, in the given order.
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function jpegs(IUser $user, array $fileIds): array {
		return $this->reached($user, $fileIds, self::isJpeg(...));
	}

	/**
	 * The photos among `$fileIds` the user reaches, by file id, searched 1,000 ids at a time.
	 * @param list<int> $fileIds
	 * @return array<int, File>
	 */
	public function photoFiles(IUser $user, array $fileIds): array {
		return $this->filesOf($user, $fileIds, PhotoFiles::isMedia(...));
	}

	/**
	 * The photos and sidecars among `$fileIds` the user reaches, by file id, searched 1,000 ids at a time.
	 * @param list<int> $fileIds
	 * @return array<int, File>
	 */
	public function listedFiles(IUser $user, array $fileIds): array {
		return $this->filesOf($user, $fileIds, PhotoFiles::isListedType(...));
	}

	/** The user's folder, to look up many file ids in one request. */
	public function userFolder(IUser $user): Folder {
		return $this->userFolders->userFolder($user);
	}

	/** The photo with `$fileId` in `$userFolder`, or null for a missing, foreign, folder or other id. */
	public function photo(Folder $userFolder, int $fileId): ?File {
		return self::fileOf($userFolder, $fileId, PhotoFiles::isMedia(...));
	}

	/** The JPEG with `$fileId` in `$userFolder`, or null for a missing, foreign, folder or other id. */
	public function jpeg(Folder $userFolder, int $fileId): ?File {
		return self::fileOf($userFolder, $fileId, self::isJpeg(...));
	}

	/** The XMP sidecar with `$fileId` in `$userFolder`, or null for a missing, foreign, folder or other id. */
	public function sidecar(Folder $userFolder, int $fileId): ?File {
		return self::fileOf($userFolder, $fileId, PhotoFiles::isSidecar(...));
	}

	/** The photo or sidecar with `$fileId` in `$userFolder`, or null for a missing, foreign, folder or other id. */
	public function listed(Folder $userFolder, int $fileId): ?File {
		return self::fileOf($userFolder, $fileId, PhotoFiles::isListedType(...));
	}

	/**
	 * The sidecars of a photo in its folder: `IMG.jpg.xmp` and `IMG.xmp`, the ending in small letters or capitals.
	 * @return list<File>
	 * @throws \OCP\Files\NotFoundException
	 */
	public function sidecarsBeside(File $photo): array {
		$folder = $photo->getParent();
		$sidecars = [];
		foreach ([$photo->getName(), pathinfo($photo->getName(), PATHINFO_FILENAME)] as $name) {
			foreach (self::SIDECAR_ENDINGS as $ending) {
				$sidecar = $folder->nodeExists($name . $ending) ? $folder->get($name . $ending) : null;
				if ($sidecar instanceof File) {
					$sidecars[] = $sidecar;
				}
			}
		}
		return $sidecars;
	}

	/**
	 * @param list<int> $fileIds
	 * @param \Closure(File): bool $isType
	 * @return list<int>
	 */
	private function reached(IUser $user, array $fileIds, \Closure $isType): array {
		$files = $this->filesOf($user, $fileIds, $isType);
		return array_values(array_filter($fileIds, static fn (int $fileId): bool => isset($files[$fileId])));
	}

	/**
	 * The files of `$isType` among `$fileIds` the user reaches, by file id, searched 1,000 ids at a time (ADR 0038).
	 * @param list<int> $fileIds
	 * @param \Closure(File): bool $isType
	 * @return array<int, File>
	 */
	private function filesOf(IUser $user, array $fileIds, \Closure $isType): array {
		if ($fileIds === []) {
			return [];
		}
		$userFolder = $this->userFolder($user);
		$files = [];
		foreach (array_chunk($fileIds, IQueryBuilder::MAX_IN_PARAMETERS) as $chunk) {
			foreach ($userFolder->search(new FolderSearch($user, SearchComparison::fileIdIn($chunk))) as $node) {
				if ($node instanceof File && !isset($files[$node->getId()]) && $isType($node)) {
					$files[$node->getId()] = $node;
				}
			}
		}
		return $files;
	}

	private static function isJpeg(File $file): bool {
		return PhotoFiles::isPhoto($file) && $file->getMimetype() === self::JPEG_MIME;
	}

	/** @param \Closure(File): bool $isType */
	private static function fileOf(Folder $userFolder, int $fileId, \Closure $isType): ?File {
		$node = $userFolder->getFirstNodeById($fileId);
		return $node instanceof File && $isType($node) ? $node : null;
	}
}
