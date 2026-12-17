<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The page that sent a flag save and the number of that save among the page's saves (ADR 0116). */
final readonly class SaveOrder {
	/** How long an order is kept: longer than any save waits for its answer. */
	public const int KEPT_SECONDS = 3_600;
	private const string SESSION = '/^[A-Za-z0-9-]{1,32}$/';

	public function __construct(
		public string $session,
		public int $seq,
		/** When the server saw the save, for the clean-up. */
		public int $seenAt,
	) {
	}

	/**
	 * The order of a save request, seen `$now`, or null for a save without one.
	 * @throws InvalidRequestException for an order that is no object, or a bad session or number
	 */
	public static function fromRequest(mixed $order, int $now): ?self {
		if ($order === null) {
			return null;
		}
		$session = is_array($order) ? $order['session'] ?? null : null;
		$seq = is_array($order) ? $order['seq'] ?? null : null;
		if (!is_string($session) || preg_match(self::SESSION, $session) !== 1 || !is_int($seq) || $seq < 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'order must be {session: 1 to 32 letters, digits or -, seq: a positive integer}');
		}
		return new self($session, $seq, $now);
	}

	/** Whether this stored order is a newer save of the same page than `$other`, so `$other` must not write. */
	public function supersedes(self $other): bool {
		return $this->session === $other->session && $this->seq > $other->seq;
	}
}
