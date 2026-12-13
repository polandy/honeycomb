<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich\Copy;

/** A write-only stream whose bytes go to a sink by path, so a fake file sees what a copy writes into it. */
final class CaptureStream {
	private const string SCHEME = 'copytree';

	/** @var array<string, \Closure(string): int> path → takes a chunk and answers how many bytes it kept */
	public static array $sinks = [];
	/** @var resource|null set by PHP */
	public $context;
	private string $path = '';

	/** The URL that opens a stream into the path's sink. */
	public static function open(string $path): string {
		if (!in_array(self::SCHEME, stream_get_wrappers(), true)) {
			stream_wrapper_register(self::SCHEME, self::class);
		}
		return self::SCHEME . '://' . $path;
	}

	public function stream_open(string $path, string $mode, int $options, ?string &$openedPath): bool {
		$this->path = substr($path, strlen(self::SCHEME . '://'));
		return isset(self::$sinks[$this->path]);
	}

	public function stream_write(string $data): int {
		return (self::$sinks[$this->path])($data);
	}

	public function stream_eof(): bool {
		return true;
	}

	public function stream_close(): void {
	}
}
