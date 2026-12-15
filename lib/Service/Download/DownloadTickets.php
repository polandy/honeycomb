<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

use OCP\AppFramework\Utility\ITimeFactory;
use OCP\ISession;
use OCP\Security\ISecureRandom;

/** Single-use tickets in the user's session that let a plain GET start a checked download (DOWNLOAD-001.18, ADR 0109). */
final class DownloadTickets {
	/** How long an unused ticket can start its download. */
	public const int LIFETIME_SECONDS = 60;
	/** How long the session keeps a ticket's state for the page to read. */
	public const int KEPT_SECONDS = 120;
	public const int TICKET_LENGTH = 32;
	public const string SESSION_KEY = 'honeycomb-download-tickets';

	public function __construct(
		private ISession $session,
		private ISecureRandom $random,
		private ITimeFactory $time,
	) {
	}

	/** A fresh ticket for the checked `$pictures` of user `$uid`. */
	public function issue(string $uid, mixed $pictures): string {
		$ticket = $this->random->generate(self::TICKET_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$tickets = $this->tickets();
		$tickets[$ticket] = ['uid' => $uid, 'issued' => $this->time->getTime(), 'pictures' => json_encode($pictures, JSON_THROW_ON_ERROR), 'state' => TicketState::Waiting->value];
		$this->save($tickets);
		return $ticket;
	}

	/**
	 * The ticket's pictures, once, while it is fresh; null for a used, expired, unknown or foreign ticket.
	 * @return ?array<array-key, mixed>
	 */
	public function take(string $uid, string $ticket): ?array {
		$tickets = $this->tickets();
		$record = $tickets[$ticket] ?? null;
		if ($record === null || $record['uid'] !== $uid || $record['pictures'] === null || $this->expired($record['issued'])) {
			return null;
		}
		$tickets[$ticket]['pictures'] = null;
		$this->save($tickets);
		return (array)json_decode($record['pictures'], true, 512, JSON_THROW_ON_ERROR);
	}

	/** Records how the ticket's download went; a foreign or unknown ticket stays as it is. */
	public function settle(string $uid, string $ticket, TicketState $state): void {
		$tickets = $this->tickets();
		if (($tickets[$ticket]['uid'] ?? null) !== $uid) {
			return;
		}
		$tickets[$ticket]['state'] = $state->value;
		$this->save($tickets);
	}

	/** Where the ticket stands; an unused ticket past its lifetime, an unknown or a foreign one is expired. */
	public function state(string $uid, string $ticket): TicketState {
		$record = $this->tickets()[$ticket] ?? null;
		if ($record === null || $record['uid'] !== $uid || ($record['pictures'] !== null && $this->expired($record['issued']))) {
			return TicketState::Expired;
		}
		return TicketState::from($record['state']);
	}

	private function expired(int $issued): bool {
		return $this->time->getTime() >= $issued + self::LIFETIME_SECONDS;
	}

	/** @return array<string, array{uid: string, issued: int, pictures: ?string, state: string}> */
	private function tickets(): array {
		$stored = $this->session->get(self::SESSION_KEY);
		if (!is_string($stored)) {
			return [];
		}
		/** @var array<string, array{uid: string, issued: int, pictures: ?string, state: string}> */
		return (array)json_decode($stored, true);
	}

	/** @param array<string, array{uid: string, issued: int, pictures: ?string, state: string}> $tickets */
	private function save(array $tickets): void {
		$now = $this->time->getTime();
		$kept = array_filter($tickets, static fn (array $record): bool => $now < $record['issued'] + self::KEPT_SECONDS);
		$this->session->set(self::SESSION_KEY, json_encode($kept, JSON_THROW_ON_ERROR | JSON_FORCE_OBJECT));
	}
}
