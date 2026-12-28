<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\SelectionFolders\FolderFiles;
use OCA\Honeycomb\SelectionFolders\OpenPhoto;
use OCA\Honeycomb\SelectionFolders\PhotoNotTaggedException;
use OCA\Honeycomb\SelectionFolders\PhotoSidecars;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\Xmp\PictureFiles;
use OCA\Honeycomb\SelectionFolders\Xmp\SidecarSource;
use OCA\Honeycomb\SelectionFolders\Xmp\TagChange;
use OCA\Honeycomb\SelectionFolders\Xmp\TagPlan;
use OCP\IUser;

/** The tags of photos in memory, written through the real plan. */
final class FakePhotoSidecars implements PhotoSidecars {
	/** @var array<int, ?string> the sidecar's bytes by file id, null without one */
	public array $photos = [];
	/** @var array<int, TagFailure> what opening a photo fails with */
	public array $unopened = [];
	/** @var array<int, TagFailure|\Throwable> what saving a photo fails with */
	public array $unsaved = [];
	/** @var list<int> the photos written, in order */
	public array $writes = [];
	/** @var ?\Closure(int): void what happens right before a photo is written */
	public ?\Closure $beforeSave = null;

	#[\Override]
	public function open(IUser $user, int $fileId, FolderFiles $files): OpenPhoto {
		if (!array_key_exists($fileId, $this->photos)) {
			throw new PhotoNotTaggedException(TagFailure::Missing, null);
		}
		if (isset($this->unopened[$fileId])) {
			throw new PhotoNotTaggedException($this->unopened[$fileId], self::path($fileId));
		}
		return new OpenPhoto($fileId, self::path($fileId), 100, [$fileId], $this->plan($fileId));
	}

	#[\Override]
	public function save(IUser $user, OpenPhoto $photo, TagChange $change, FolderFiles $files): void {
		$this->beforeSave?->__invoke($photo->fileId);
		$failure = $this->unsaved[$photo->fileId] ?? null;
		if ($failure instanceof \Throwable) {
			throw $failure;
		}
		if ($failure !== null) {
			throw new PhotoNotTaggedException($failure, $photo->path);
		}
		foreach ($photo->plan->saves($change, new \DateTimeImmutable('@1000')) as $save) {
			$this->photos[$photo->fileId] = $save['bytes'];
			$this->writes[] = $photo->fileId;
		}
	}

	/** @return list<string> the tags the photo's sidecar holds */
	public function tags(int $fileId): array {
		return $this->plan($fileId)->tags();
	}

	/** Puts the tags on the photo as another program would. */
	public function put(int $fileId, string ...$tags): void {
		$this->photos[$fileId] = null;
		foreach ($this->plan($fileId)->saves(new TagChange(array_values($tags), []), new \DateTimeImmutable('@1000')) as $save) {
			$this->photos[$fileId] = $save['bytes'];
		}
	}

	private static function path(int $fileId): string {
		return "/now/$fileId.jpg";
	}

	private function plan(int $fileId): TagPlan {
		$path = self::path($fileId);
		$bytes = $this->photos[$fileId];
		$sidecar = $fileId + 1_000;
		$files = PictureFiles::of([$fileId => $path] + ($bytes === null ? [] : [$sidecar => "$path.xmp"]), $fileId, PairingExtensions::defaults());
		return TagPlan::of($files, $bytes === null ? [] : [new SidecarSource("$path.xmp", $sidecar, 'etag', strlen($bytes), 1, $bytes)], null, 0);
	}
}
