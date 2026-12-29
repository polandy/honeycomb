<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Xmp;

use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\Store\VersionHistories;
use OCP\Files\File;
use OCP\Files\GenericFileException;
use OCP\ICache;
use OCP\ICacheFactory;
use Psr\Log\LoggerInterface;

/** Finds `digiKam:ImageHistory`, which digiKam writes into a saved version of another photo and into nothing else (DUPLICATES-002.21, ADR 0136). */
final class DigikamHistory implements VersionHistories {
	private const string PROPERTY = 'ImageHistory';
	/** The property in UTF-16, of either byte order. */
	private const string PROPERTY_UTF_16 = "I\x00m\x00a\x00g\x00e\x00H\x00i\x00s\x00t\x00o\x00r\x00y";
	private const array JPEG = ['jpg', 'jpeg', 'jpe', 'jfif'];
	/** The other formats digiKam saves, and its sidecar; it writes no camera RAW. */
	private const array SCANNED = ['xmp', 'heic', 'heif', 'hif', 'avif', 'png', 'tif', 'tiff', 'jp2', 'j2k', 'jpx', 'jxl', 'webp', 'pgf'];
	/** XMP the scan cannot see into: packed in a PNG, a JPEG XL or a HEIF item that names an encoding. */
	private const string PACKED_XMP = '/zTXtXML:com\.adobe\.xmp|XML:com\.adobe\.xmp\x00\x01|Raw profile type xmp|brobxml |application\/rdf\+xml\x00[a-z]/i';
	private const string HEIF_XMP_ITEM = 'application/rdf+xml';
	private const int BOX_HEADER_BYTES = 8;
	private const int CHUNK_BYTES = 1_048_576;
	/** Longer than anything searched for, so a match over two chunks is found. */
	private const int OVERLAP_BYTES = 64;
	private const string CACHE_PREFIX = 'honeycomb/digikam-history/';
	private const int CACHE_SECONDS = 2_592_000;
	private const string NO_VERSION = 'none';

	private ICache $cache;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(
		private JpegXmp $jpegXmp,
		ICacheFactory $caches,
		private LoggerInterface $logger,
	) {
		$this->cache = $caches->createDistributed(self::CACHE_PREFIX);
	}

	#[\Override]
	public function listed(File $file): ?KeptReason {
		$key = $file->getId() . ':' . $file->getEtag();
		/** @var mixed $known */
		$known = $this->cache->get($key);
		if (is_string($known)) {
			return KeptReason::tryFrom($known);
		}
		$reason = $this->fresh($file);
		if ($reason !== KeptReason::Unreadable) {
			$this->cache->set($key, $reason === null ? self::NO_VERSION : $reason->value, self::CACHE_SECONDS);
		}
		return $reason;
	}

	#[\Override]
	public function fresh(File $file): ?KeptReason {
		$extension = strtolower(pathinfo($file->getName(), PATHINFO_EXTENSION));
		$isJpeg = in_array($extension, self::JPEG, true);
		if (!$isJpeg && !in_array($extension, self::SCANNED, true)) {
			return null;
		}
		try {
			$found = $this->holdsHistory($file, $isJpeg);
		} catch (\Throwable $e) {
			// Not known to be no version, so the copy stays.
			$this->logger->warning('Could not read whether a photo is a digiKam version', ['fileId' => $file->getId(), 'exception' => $e]);
			return KeptReason::Unreadable;
		}
		return match ($found) {
			true => KeptReason::Version,
			false => null,
			null => KeptReason::Unreadable,
		};
	}

	/**
	 * Whether the file holds the property; null when that cannot be told.
	 * @throws \Exception when the file cannot be opened
	 */
	private function holdsHistory(File $file, bool $isJpeg): ?bool {
		$stream = $file->fopen('r');
		if ($stream === false) {
			throw new GenericFileException('The file could not be opened');
		}
		try {
			if (!$isJpeg) {
				return $this->scan($stream, (int)$file->getSize());
			}
			$text = $this->jpegXmp->allText($stream);
			return $text === null ? null : self::names($text);
		} finally {
			fclose($stream);
		}
	}

	/**
	 * Searches the whole file, whatever its format; null when the XMP is packed or the file ends before `$size`.
	 * @param resource $stream
	 */
	private function scan($stream, int $size): ?bool {
		$read = 0;
		$window = '';
		while (($chunk = stream_get_contents($stream, self::CHUNK_BYTES)) !== false && $chunk !== '') {
			if ($read === 0 && self::isHeifWithoutXmp($chunk)) {
				return false;
			}
			$read += strlen($chunk);
			$window = substr($window, -self::OVERLAP_BYTES) . $chunk;
			if (self::names($window)) {
				return true;
			}
			if (preg_match(self::PACKED_XMP, $window) !== 0) {
				return null;
			}
		}
		return $read === $size ? false : null;
	}

	private static function names(string $bytes): bool {
		return str_contains($bytes, self::PROPERTY) || str_contains($bytes, self::PROPERTY_UTF_16);
	}

	/** Whether `$start` holds the whole item list of a HEIF file and no item is XMP, so the picture data need not be read. */
	private static function isHeifWithoutXmp(string $start): bool {
		$ftyp = self::box($start, 0);
		if ($ftyp === null || $ftyp['type'] !== 'ftyp') {
			return false;
		}
		$meta = self::box($start, $ftyp['size']);
		return $meta !== null && $meta['type'] === 'meta' && $meta['size'] >= self::BOX_HEADER_BYTES && strlen($start) >= $ftyp['size'] + $meta['size']
			&& !str_contains(substr($start, $ftyp['size'], $meta['size']), self::HEIF_XMP_ITEM);
	}

	/** @return array{size: int, type: string}|null the size and type of the box at `$offset` */
	private static function box(string $bytes, int $offset): ?array {
		$header = substr($bytes, $offset, self::BOX_HEADER_BYTES);
		/** @var array{size: int, type: string}|null */
		return strlen($header) === self::BOX_HEADER_BYTES ? unpack('Nsize/a4type', $header) : null;
	}
}
