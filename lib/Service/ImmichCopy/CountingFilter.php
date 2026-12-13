<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** A read filter that counts the bytes and the SHA-1 of a stream as they pass, so the copy needs no second read (IMMICH-008.12). */
final class CountingFilter extends \php_user_filter {
	public const NAME = 'honeycomb.immich-copy-count';

	/**
	 * Counts what is read from the stream into the count from now on.
	 * @param resource $stream
	 */
	public static function attach($stream, StreamCount $count): void {
		if (!in_array(self::NAME, stream_get_filters(), true)) {
			stream_filter_register(self::NAME, self::class);
		}
		stream_filter_append($stream, self::NAME, STREAM_FILTER_READ, $count);
	}

	/**
	 * @param resource $in
	 * @param resource $out
	 * @param int $consumed
	 */
	#[\Override]
	public function filter($in, $out, &$consumed, bool $closing): int {
		$count = $this->params instanceof StreamCount ? $this->params : null;
		while (($bucket = stream_bucket_make_writeable($in)) !== null) {
			$data = (string)$bucket->data;
			$count?->add($data);
			$consumed = (int)$consumed + strlen($data);
			stream_bucket_append($out, $bucket);
		}
		return PSFS_PASS_ON;
	}
}
