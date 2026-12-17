<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Preview\PreviewPixels;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Image\ImageService;
use OCP\Files\File;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use OCP\Lock\LockedException;

/** Hashes a photo through `OCP\Files`: its bytes streamed, its visual hash from the preview tier the browser hashes (ADR 0097). */
final class PreviewHashSource implements HashSource {
	/** The preview tier the grid, and so the browser's hash, uses. */
	private const int TIER = 256;
	private const string ALGORITHM = 'sha256';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private ImageService $images,
		private PreviewPixels $pixels,
	) {
	}

	#[\Override]
	public function content(IUser $user, int $fileId): ContentHash {
		$file = $this->photo($user, $fileId);
		try {
			$stream = $file->fopen('rb');
		} catch (NotPermittedException|LockedException|NotFoundException $e) {
			throw new HashFailedException("Could not read file $fileId", 0, $e);
		}
		if (!is_resource($stream)) {
			throw new HashFailedException("Could not read file $fileId");
		}
		try {
			$context = hash_init(self::ALGORITHM);
			hash_update_stream($context, $stream);
			return new ContentHash($fileId, $file->getEtag(), (int)$file->getSize(), hash_final($context));
		} finally {
			fclose($stream);
		}
	}

	#[\Override]
	public function visual(IUser $user, int $fileId): VisualHash {
		$file = $this->photo($user, $fileId);
		try {
			$bytes = $this->images->preview($file, self::TIER, orFile: false)->getContent();
		} catch (ImageNotFoundException|NotFoundException|NotPermittedException $e) {
			throw new HashFailedException("No preview of file $fileId", 0, $e);
		}
		$grid = $this->pixels->read($bytes);
		if ($grid === null) {
			throw new HashFailedException("The preview of file $fileId does not decode");
		}
		return new VisualHash($fileId, $file->getEtag(), DifferenceHash::METHOD, DifferenceHash::of($grid->width, $grid->height, $grid->rgb));
	}

	/** @throws HashFailedException */
	private function photo(IUser $user, int $fileId): File {
		try {
			return $this->images->find($user, $fileId);
		} catch (ImageNotFoundException|ImageNotReadableException $e) {
			throw new HashFailedException("No photo file $fileId of the user", 0, $e);
		}
	}
}
