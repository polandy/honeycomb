<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Image;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Files\ShareRights;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\File;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\IPreview;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Finds a user's image files by id and renders and warms their preview tiers (ADR 0010). */
final class ImageService {
	/** Long edge in pixels: grid tiles, large grid tiles, loupe (`docs/dev/plan.md` Image delivery). */
	public const array TIERS = [256, 1024, 4096];
	/** The tier of the full image, for the loupe's 100 % zoom; no long-edge limit. */
	public const int FULL = 0;
	/** Types every browser shows, served as the file itself at full size. */
	private const array BROWSER_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
	/** The most files one warm-up request renders, so it ends within the PHP time limit. */
	public const int WARM_LIMIT = 16;
	/** Seconds after which a warm-up request starts no further file, so one request cannot hold a worker for 16 lock waits. */
	public const int WARM_BUDGET_SECONDS = 20;

	public function __construct(
		private UserPhotos $photos,
		private IPreview $preview,
		private LoggerInterface $logger,
		private PreviewLock $lock,
		private ITimeFactory $time,
	) {
	}

	/**
	 * The image file with `$fileId` in the user's files.
	 * @throws ImageNotFoundException for a missing, foreign or non-image id
	 * @throws ImageNotReadableException when the user may not read it, or its share allows neither download nor viewing
	 */
	public function find(IUser $user, int $fileId): File {
		$node = $this->photos->photo($this->photos->userFolder($user), $fileId);
		if ($node === null) {
			throw new ImageNotFoundException("No image file $fileId in the user's files");
		}
		if (!$node->isReadable()) {
			throw new ImageNotReadableException("Image file $fileId is not readable");
		}
		if (!ShareRights::canSeeContent($node)) {
			throw new ImageNotReadableException("The share of image file $fileId allows neither download nor viewing");
		}
		return $node;
	}

	/**
	 * The preview of `$file` with at least `$tier` pixels on the long edge where the image has them; the next larger tier where this one cannot be rendered.
	 * @param bool $orFile whether a browser image no tier can render is answered as itself
	 * @throws ImageNotFoundException when no preview can be rendered and none is answered as itself
	 */
	public function preview(File $file, int $tier, bool $orFile = true): File|ISimpleFile {
		$failure = null;
		foreach (array_filter(self::TIERS, static fn (int $candidate): bool => $candidate >= $tier) as $size) {
			try {
				return $this->lock->whileRendering($file->getId(), fn (): ISimpleFile => $this->preview->getPreview($file, $size, $size, false, IPreview::MODE_FILL));
			} catch (NotFoundException|\InvalidArgumentException $e) {
				$failure ??= $e;
			}
		}
		if ($orFile && self::isServedAsItself($file)) {
			return $file;
		}
		throw new ImageNotFoundException("No preview of file {$file->getId()}", 0, $failure);
	}

	/**
	 * The full image of `$file`: the file itself where browsers show it and its share allows the download, else its largest preview.
	 * @throws ImageNotFoundException when no preview can be rendered
	 */
	public function full(File $file): File|ISimpleFile {
		if (self::isServedAsItself($file)) {
			return $file;
		}
		try {
			return $this->lock->whileRendering($file->getId(), fn (): ISimpleFile => $this->preview->getPreview($file, -1, -1, false));
		} catch (NotFoundException|\InvalidArgumentException $e) {
			throw new ImageNotFoundException("No full preview of file {$file->getId()}", 0, $e);
		}
	}

	private static function isServedAsItself(File $file): bool {
		return in_array($file->getMimetype(), self::BROWSER_TYPES, true) && ShareRights::canDownload($file);
	}

	/**
	 * Renders every tier of the user's files into the preview cache, skipping what it cannot render and starting no file once the time budget is spent (IMAGES-001.21).
	 * @param array<array-key, mixed> $fileIds
	 * @throws InvalidRequestException for a malformed request; nothing is rendered
	 */
	public function warm(IUser $user, array $fileIds): void {
		$fileIds = FileIds::parse($fileIds, self::WARM_LIMIT);
		$specifications = array_map(
			static fn (int $tier): array => ['width' => $tier, 'height' => $tier, 'crop' => false, 'mode' => IPreview::MODE_FILL],
			self::TIERS,
		);
		$started = $this->time->getTime();
		foreach ($fileIds as $fileId) {
			if ($this->time->getTime() - $started >= self::WARM_BUDGET_SECONDS) {
				$this->logger->warning('The warm-up stopped at its time budget', ['fileId' => $fileId, 'seconds' => self::WARM_BUDGET_SECONDS]);
				break;
			}
			try {
				$this->lock->whileRendering($fileId, fn (): ISimpleFile => $this->preview->generatePreviews($this->find($user, $fileId), $specifications));
			} catch (ImageNotFoundException|ImageNotReadableException|NotFoundException|\InvalidArgumentException $e) {
				$this->logger->debug('No previews warmed for file', ['fileId' => $fileId, 'exception' => $e]);
			}
		}
	}
}
