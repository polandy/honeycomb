<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The visual hash of one file version, as the browser computed it (ADR 0024). */
final readonly class VisualHash {
	/** The longest etag stored, the width of its column; Nextcloud's are 13 or 32 characters. */
	public const int MAX_ETAG_LENGTH = 40;
	/** A 64-bit dHash, as `src/logic/visual-hash.ts` writes it. */
	private const string HASH_PATTERN = '/^[0-9a-f]{16}$/';
	/** The largest method number, the range of its column. */
	public const int MAX_METHOD = 255;
	/** The hash is read in two halves of 32 bits, each safe in a PHP integer. */
	private const int HALF_DIGITS = 8;
	private const int HALF_BITS = 32;

	public function __construct(
		public int $fileId,
		public string $etag,
		public int $method,
		public string $hash,
		public ?string $updatedBy = null,
	) {
	}

	/** The hash noted as saved by `$uid`. */
	public function by(string $uid): self {
		return new self($this->fileId, $this->etag, $this->method, $this->hash, $uid);
	}

	/**
	 * The hash in a request item, all four fields required.
	 * @throws InvalidRequestException for a missing or malformed field
	 */
	public static function fromRequest(mixed $item): self {
		if (!is_array($item)) {
			throw InvalidRequestException::because(Reason::NotAnObject, 'A visual hash item must be an object');
		}
		$fileId = $item['fileId'] ?? null;
		$etag = $item['etag'] ?? null;
		$method = $item['method'] ?? null;
		$hash = $item['hash'] ?? null;
		if (!is_int($fileId) || $fileId < 1) {
			throw InvalidRequestException::because(Reason::BadFileId, 'fileId must be a positive integer');
		}
		if (!is_string($etag) || $etag === '' || strlen($etag) > self::MAX_ETAG_LENGTH) {
			throw InvalidRequestException::because(Reason::BadEtag, "etag of file $fileId must be 1 to " . self::MAX_ETAG_LENGTH . ' characters');
		}
		if (!self::isMethod($method)) {
			throw InvalidRequestException::because(Reason::BadValue, "method of file $fileId must be an integer from 1 to " . self::MAX_METHOD);
		}
		if (!is_string($hash) || preg_match(self::HASH_PATTERN, $hash) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, "hash of file $fileId must be 16 lower-case hex digits");
		}
		return new self($fileId, $etag, $method, $hash);
	}

	/**
	 * The hash as the listing gives it.
	 * @return array{method: int, hash: string}
	 */
	public function listed(): array {
		return ['method' => $this->method, 'hash' => $this->hash];
	}

	/** The bits in which two 64-bit hashes differ. */
	public static function bitsApart(string $a, string $b): int {
		return self::halvesApart(self::halves($a), self::halves($b));
	}

	/**
	 * A hash as two integers of 32 bits, each safe in a PHP integer.
	 * @return array{int, int}
	 */
	public static function halves(string $hash): array {
		return [(int)hexdec(substr($hash, 0, self::HALF_DIGITS)), (int)hexdec(substr($hash, self::HALF_DIGITS, self::HALF_DIGITS))];
	}

	/**
	 * The bits in which two hashes, each as two halves, differ.
	 * @param array{int, int} $a
	 * @param array{int, int} $b
	 */
	public static function halvesApart(array $a, array $b): int {
		return substr_count(decbin($a[0] ^ $b[0]), '1') + substr_count(decbin($a[1] ^ $b[1]), '1');
	}

	/** A hash as one 64-bit integer, its sign the first bit: the smallest form for comparing a whole library. */
	public static function toInteger(string $hash): int {
		[$high, $low] = self::halves($hash);
		return $high << self::HALF_BITS | $low;
	}

	/** The bits in which two hashes, each as one integer, differ. */
	public static function integersApart(int $a, int $b): int {
		return substr_count(decbin($a ^ $b), '1');
	}

	/**
	 * Whether a value is a method number a hash can be stored with.
	 * @psalm-assert-if-true int $method
	 */
	public static function isMethod(mixed $method): bool {
		return is_int($method) && $method >= 1 && $method <= self::MAX_METHOD;
	}
}
