<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

use OCA\Honeycomb\Service\Download\DownloadTickets;
use OCA\Honeycomb\Service\Download\TicketState;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Security\ISecureRandom;
use PHPUnit\Framework\TestCase;

final class DownloadTicketsTest extends TestCase {
	private const int ISSUED = 1_796_810_400;
	private const array PICTURES = [[1, 2], [3]];

	private int $now = self::ISSUED;
	private int $drawn = 0;
	private MemorySession $session;

	#[\Override]
	protected function setUp(): void {
		$this->session = new MemorySession();
	}

	private function tickets(): DownloadTickets {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(function (int $length, string $characters): string {
			$this->assertSame(DownloadTickets::TICKET_LENGTH, $length);
			$this->assertSame(ISecureRandom::CHAR_ALPHANUMERIC, $characters);
			return 'ticket' . ++$this->drawn;
		});
		return new DownloadTickets($this->session, $random, $time);
	}

	// spec: DOWNLOAD-001.18
	public function testATicketGivesItsPicturesOnceAndWaitsUntilSettled(): void {
		$tickets = $this->tickets();
		$ticket = $tickets->issue('alice', self::PICTURES);

		$this->assertSame(TicketState::Waiting, $tickets->state('alice', $ticket));
		$this->assertSame(self::PICTURES, $tickets->take('alice', $ticket));
		$this->assertNull($tickets->take('alice', $ticket));
		$this->assertSame(TicketState::Waiting, $tickets->state('alice', $ticket));

		$tickets->settle('alice', $ticket, TicketState::Started);
		$this->assertSame(TicketState::Started, $tickets->state('alice', $ticket));
	}

	// spec: DOWNLOAD-001.18
	public function testATicketExpiresUnusedAfterItsLifetime(): void {
		$tickets = $this->tickets();
		$ticket = $tickets->issue('alice', self::PICTURES);

		$this->now = self::ISSUED + DownloadTickets::LIFETIME_SECONDS - 1;
		$this->assertSame(TicketState::Waiting, $tickets->state('alice', $ticket));
		$this->now = self::ISSUED + DownloadTickets::LIFETIME_SECONDS;
		$this->assertSame(TicketState::Expired, $tickets->state('alice', $ticket));
		$this->assertNull($tickets->take('alice', $ticket));
	}

	// spec: DOWNLOAD-001.18
	public function testAnotherUserOrAnUnknownTicketGetsNothing(): void {
		$tickets = $this->tickets();
		$ticket = $tickets->issue('alice', self::PICTURES);

		$this->assertNull($tickets->take('bob', $ticket));
		$this->assertSame(TicketState::Expired, $tickets->state('bob', $ticket));
		$tickets->settle('bob', $ticket, TicketState::Failed);
		$this->assertNull($tickets->take('alice', 'unknown'));
		$this->assertSame(TicketState::Expired, $tickets->state('alice', 'unknown'));
		$this->assertSame(self::PICTURES, $tickets->take('alice', $ticket));
	}

	public function testEachTicketIsItsOwnAndOldOnesLeaveTheSession(): void {
		$tickets = $this->tickets();
		$first = $tickets->issue('alice', [[1]]);
		$second = $tickets->issue('alice', [[2]]);

		$this->assertNotSame($first, $second);
		$this->assertSame([[2]], $tickets->take('alice', $second));
		$this->assertSame([[1]], $tickets->take('alice', $first));

		$this->now = self::ISSUED + DownloadTickets::KEPT_SECONDS;
		$third = $tickets->issue('alice', [[3]]);
		$this->assertSame(TicketState::Expired, $tickets->state('alice', $first));
		$this->assertSame([$third], array_keys((array)json_decode((string)$this->session->get(DownloadTickets::SESSION_KEY), true)));
	}
}
