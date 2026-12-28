<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\SelectionFolders\Xmp\PictureFiles;
use OCA\Honeycomb\SelectionFolders\Xmp\SidecarSource;
use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCA\Honeycomb\SelectionFolders\Xmp\TagPlan;
use OCA\Honeycomb\SelectionFolders\Xmp\XmpRefusedException;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Sidecar\SidecarReader;
use OCA\Honeycomb\Service\Sidecar\SidecarResult;
use OCA\Honeycomb\Service\Sidecar\SidecarWriter;
use OCA\Honeycomb\Service\Xmp\EmbeddedXmpReader;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\IUser;

/** The sidecars through `OCP\Files` and the checked save every sidecar write takes (ADR 0017, ADR 0134). */
final readonly class NodePhotoSidecars implements PhotoSidecars {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private LibraryRootsGuard $roots,
		private SettingsService $settings,
		private SidecarReader $reader,
		private EmbeddedXmpReader $embedded,
		private SidecarWriter $writer,
		private ITimeFactory $time,
	) {
	}

	#[\Override]
	public function open(IUser $user, int $fileId, FolderFiles $files): OpenPhoto {
		$home = $this->photos->userFolder($user);
		$photo = $this->photos->photo($home, $fileId) ?? throw new PhotoNotTaggedException(TagFailure::Missing, null);
		$path = (string)$home->getRelativePath($photo->getPath());
		[$folderId, $paths] = $this->folder($user, $home, $photo, $path, $files);
		$picture = PictureFiles::of($paths + [$fileId => $path], $fileId, $this->settings->pairing($user->getUID()));
		$rateable = $this->photos->rateable($user, $picture->members);
		if (array_filter($picture->members, static fn (int $member): bool => ($rateable[$member] ?? false) === false) !== []) {
			throw new PhotoNotTaggedException(TagFailure::ReadOnly, $path);
		}
		$sources = $this->sources($user, $picture, $path);
		[$packet, $mtime] = $this->embeddedXmp($user, $home, $picture, $path);
		try {
			return new OpenPhoto($fileId, $path, $folderId, $picture->members, TagPlan::of($picture, $sources, $packet, $mtime));
		} catch (XmpRefusedException $refused) {
			throw new PhotoNotTaggedException(TagFailure::Unsafe, $path, $refused);
		}
	}

	#[\Override]
	public function save(IUser $user, OpenPhoto $photo, TagChange $change, FolderFiles $files): void {
		$failure = $this->saved($user, $photo, $change, $files);
		if ($failure === TagFailure::Changed) {
			$files->forget($photo->folderId);
			$photo = $this->open($user, $photo->fileId, $files);
			$failure = $this->saved($user, $photo, $change, $files);
		}
		if ($failure !== null) {
			throw new PhotoNotTaggedException($failure, $photo->path);
		}
	}

	/** Saves what the change makes of the sidecars once; answers why one of them was not saved. */
	private function saved(IUser $user, OpenPhoto $photo, TagChange $change, FolderFiles $files): ?TagFailure {
		try {
			$saves = $photo->plan->saves($change, new \DateTimeImmutable('@' . $this->time->getTime()));
			$results = $saves === [] ? [] : $this->writer->save($user, array_map(static fn (array $save): array => [
				...($save['source'] === null ? ['path' => $save['path']] : ['fileId' => $save['source']->fileId, 'etag' => $save['source']->etag, 'size' => $save['source']->size, 'foreign' => $save['foreign']]),
				'content' => base64_encode($save['bytes']),
				'members' => $photo->members,
			], $saves));
		} catch (XmpRefusedException|InvalidRequestException $refused) {
			throw new PhotoNotTaggedException(TagFailure::Unsafe, $photo->path, $refused);
		}
		$failure = null;
		foreach ($results as $index => $result) {
			if ($result['result'] !== SidecarResult::Saved) {
				$failure ??= TagFailure::ofSave($result['result']);
			} elseif (isset($result['fileId'])) {
				$files->add($photo->folderId, $result['fileId'], $saves[$index]['path']);
			}
		}
		return $failure;
	}

	/** @return array{int, array<int, string>} the id of the photo's folder and the paths of its files by file id */
	private function folder(IUser $user, Folder $home, File $photo, string $path, FolderFiles $files): array {
		try {
			$this->roots->ensureInside($user, dirname($path));
			$folder = $photo->getParent();
			if ($folder->isReadable()) {
				return [$folder->getId(), $files->of($home, $folder)];
			}
		} catch (InvalidRequestException|NotFoundException|NotPermittedException|StorageNotAvailableException $e) {
			throw new PhotoNotTaggedException(TagFailure::Unlisted, $path, $e);
		}
		throw new PhotoNotTaggedException(TagFailure::Unlisted, $path);
	}

	/** @return list<SidecarSource> */
	private function sources(IUser $user, PictureFiles $picture, string $path): array {
		if ($picture->sidecars === []) {
			return [];
		}
		return array_map(static function (array $read) use ($picture, $path): SidecarSource {
			if ($read['result'] !== SidecarResult::Read) {
				throw new PhotoNotTaggedException(TagFailure::ofRead($read['result']), $path);
			}
			$fileId = $read['fileId'];
			return new SidecarSource($picture->sidecars[$fileId], $fileId, $read['etag'] ?? '', (int)($read['size'] ?? 0), $read['mtime'] ?? 0, (string)base64_decode($read['content'] ?? '', true));
		}, $this->reader->lookup($user, array_keys($picture->sidecars)));
	}

	/** @return array{?string, int} the JPEG's embedded XMP while it counts, and the JPEG's modification time */
	private function embeddedXmp(IUser $user, Folder $home, PictureFiles $picture, string $path): array {
		$fileId = $picture->embeddedSource();
		$jpeg = $fileId === null ? null : $this->photos->jpeg($home, $fileId);
		if ($fileId === null || $jpeg === null) {
			return [null, 0];
		}
		$read = $this->embedded->lookup($user, [$fileId])[0];
		return match ($read['result']) {
			SidecarResult::Read => [(string)base64_decode($read['content'] ?? '', true), $jpeg->getMTime()],
			SidecarResult::NoPacket => [null, 0],
			default => throw new PhotoNotTaggedException(TagFailure::ofRead($read['result']), $path),
		};
	}
}
