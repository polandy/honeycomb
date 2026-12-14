<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Files\File;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Reads the user's files through `OCP\Files` as they are now; a file it cannot read answers null or no tag, so its copy stays (SELFOLDERS-005). */
final readonly class NodeOriginalReader implements OriginalReader {
	private const string HASH = 'sha256';
	/** The largest photo loaded for its pixels, as the scan (ADR 0106). */
	private const int MAX_DECODE_BYTES = 268_435_456;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private SettingsService $settings,
		private LoggerInterface $logger,
		private PixelHash $pixels = new PixelHash(),
	) {
	}

	#[\Override]
	public function current(IUser $user, int $fileId): ?FileNow {
		$home = $this->photos->userFolder($user);
		$file = $this->photos->listed($home, $fileId);
		return $file === null ? null : new FileNow($file->getEtag(), (string)$home->getRelativePath($file->getPath()));
	}

	#[\Override]
	public function contentHash(IUser $user, int $fileId): ?string {
		return $this->reading($fileId, function (File $file): ?string {
			$stream = $file->fopen('rb');
			if ($stream === false) {
				return null;
			}
			$context = hash_init(self::HASH);
			hash_update_stream($context, $stream);
			fclose($stream);
			return hash_final($context);
		}, $user);
	}

	#[\Override]
	public function pixelHash(IUser $user, int $fileId): ?string {
		return $this->reading($fileId, fn (File $file): ?string => $file->getSize() > self::MAX_DECODE_BYTES ? null : $this->pixels->of($file->getContent()), $user);
	}

	#[\Override]
	public function tags(IUser $user, int $fileId): array {
		return $this->reading($fileId, function (File $photo) use ($user): array {
			$files = [];
			foreach ($photo->getParent()->getDirectoryListing() as $node) {
				if ($node instanceof File && PhotoFiles::isListedType($node)) {
					$files[$node->getId()] = $node;
				}
			}
			$paths = array_map(static fn (File $file): string => '/' . $file->getName(), $files);
			$tags = [];
			foreach (PictureGroups::of($paths, $this->settings->pairing($user->getUID()), null) as $picture) {
				if (in_array($photo->getId(), $picture['members'], true)) {
					foreach ($picture['sidecars'] as $sidecar) {
						$tags = [...$tags, ...SidecarTags::fromPacket($files[$sidecar]->getContent())];
					}
				}
			}
			return array_values(array_unique($tags));
		}, $user) ?? [];
	}

	/**
	 * The answer of `$read` for the user's photo; null when it is gone or cannot be read.
	 * @template T
	 * @param \Closure(File): T $read
	 * @return T|null
	 */
	private function reading(int $fileId, \Closure $read, IUser $user): mixed {
		try {
			$file = $this->photos->photo($this->photos->userFolder($user), $fileId);
			return $file === null ? null : $read($file);
		} catch (\Throwable $failure) {
			$this->logger->warning('A file of the selection-folders trash step could not be read; its copy stays.', ['fileId' => $fileId, 'exception' => $failure]);
			return null;
		}
	}
}
