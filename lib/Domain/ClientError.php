<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** One unexpected browser error as the client reports it, checked against the field limits (APP-004.13, APP-004.16). */
final readonly class ClientError {
	public const int MAX_NAME = 100;
	public const int MAX_MESSAGE = 500;
	public const int MAX_STACK = 4_000;
	public const int MAX_VERSION = 20;

	private function __construct(
		public string $name,
		public string $message,
		public string $stack,
		public string $version,
		public int $count,
	) {
	}

	/**
	 * The report from the request body.
	 * @throws InvalidRequestException with `bad-value` or `too-large`
	 */
	public static function fromRequest(mixed $name, mixed $message, mixed $stack, mixed $version, mixed $count): self {
		if (!is_int($count) || $count < 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'count must be a whole number of at least 1');
		}
		return new self(
			self::text('name', $name, self::MAX_NAME),
			self::text('message', $message, self::MAX_MESSAGE),
			self::text('stack', $stack, self::MAX_STACK),
			self::text('version', $version, self::MAX_VERSION),
			$count,
		);
	}

	/** @throws InvalidRequestException */
	private static function text(string $field, mixed $value, int $max): string {
		if (!is_string($value)) {
			throw InvalidRequestException::because(Reason::BadValue, "$field must be text");
		}
		if (mb_strlen($value) > $max) {
			throw InvalidRequestException::because(Reason::TooLarge, "$field must be at most $max characters");
		}
		return $value;
	}
}
