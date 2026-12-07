<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

/** A stream of "x" bytes that counts what was read: endless, of a given size, or failing on the first read. */
final class CountingStream {
	private const string PROTOCOL = 'immich-counting';

	public static int $bytesRead = 0;
	/** @var ?int the size of the body, null for an endless one */
	public static ?int $size = null;
	public static bool $fails = false;

	/** @var resource|null */
	public $context;
	private int $position = 0;

	/** Registers the protocol and returns a fresh stream of the size, endless for null. */
	public static function open(?int $size, bool $fails = false): mixed {
		if (!in_array(self::PROTOCOL, stream_get_wrappers(), true)) {
			stream_wrapper_register(self::PROTOCOL, self::class);
		}
		self::$bytesRead = 0;
		self::$size = $size;
		self::$fails = $fails;
		return fopen(self::PROTOCOL . '://body', 'r');
	}

	public function stream_open(string $path, string $mode): bool {
		$this->position = 0;
		return true;
	}

	public function stream_read(int $count): string {
		if (self::$fails) {
			throw new \RuntimeException('cURL error 18: transfer closed with outstanding read data remaining');
		}
		$length = self::$size === null ? $count : min($count, self::$size - $this->position);
		$this->position += $length;
		self::$bytesRead += $length;
		return str_repeat('x', $length);
	}

	public function stream_eof(): bool {
		return self::$size !== null && $this->position >= self::$size;
	}

	/** @return array<never, never> */
	public function stream_stat(): array {
		return [];
	}
}
