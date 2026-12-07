<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Proxies Immich's rendered images of an asset (IMMICH-002.16). */
final class ImmichImages {
	private const array SIZES = ['thumbnail', 'preview'];
	/** The `Cache-Control` of an image asked with a version: the version changes when the asset does. */
	public const string IMMUTABLE = 'private, max-age=31536000, immutable';
	/** The `Cache-Control` of an image asked without a version. */
	public const string SHORT = 'private, max-age=300';
	private const string VERSION = '/^[A-Za-z0-9_-]{1,128}$/D';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through DI. */
	public function __construct(
		private ImmichClient $client,
	) {
	}

	/** The `Cache-Control` for the version the browser asked with; one with other characters or over 128 is a bad request. */
	public static function cacheControl(?string $version): string {
		return match (true) {
			$version === null || $version === '' => self::SHORT,
			preg_match(self::VERSION, $version) === 1 => self::IMMUTABLE,
			default => throw new ImmichException(ImmichError::Request),
		};
	}

	/**
	 * The asset's image in the size; another size or an id that is no asset id is a bad request.
	 * @return array{body: string, type: string}
	 */
	public function image(Connection $connection, string $assetId, string $size): array {
		if (!in_array($size, self::SIZES, true) || preg_match(AssetDecision::ASSET_ID, $assetId) !== 1) {
			throw new ImmichException(ImmichError::Request);
		}
		return $this->client->thumbnail($connection, $assetId, $size);
	}
}
