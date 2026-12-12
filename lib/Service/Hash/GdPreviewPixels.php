<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Preview\JpegDecoder;
use OCA\Honeycomb\Service\Image\ImageService;
use OCP\IUser;

/** The grid of a photo's small tier, as Nextcloud renders it for the grid, decoded with GD (ADR 0098). */
final class GdPreviewPixels implements PreviewPixels {
	/** The tier the grid shows and the browser hashes (IMAGES-001). */
	private const int TIER = ImageService::TIERS[0];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through its alias. */
	public function __construct(
		private ImageService $images,
		private JpegDecoder $decoder,
	) {
	}

	#[\Override]
	public function of(IUser $user, int $fileId): array {
		$preview = $this->images->preview($this->images->find($user, $fileId), self::TIER);
		$image = $this->decoder->decode($preview->getContent());
		if ($image === null) {
			throw new PreviewNotDecodableException("The preview of file $fileId does not decode");
		}
		return GridPixels::of($image);
	}
}
