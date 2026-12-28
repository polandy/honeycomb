<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Search;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\SearchPosition;
use OCA\Honeycomb\Service\Search\SearchCursors;
use OCA\Honeycomb\Tests\FakeHmac;
use OCP\Security\ICrypto;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SearchCursorsTest extends TestCase {
	private function cursors(string $secret = 'secret'): SearchCursors {
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message, $secret, true));
		return new SearchCursors($crypto);
	}

	/** A cursor signed as the route signs it, around `$payload`. */
	private static function signed(string $payload): string {
		$encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');
		return $encoded . '.' . FakeHmac::of($encoded);
	}

	// spec: SEARCH-004.2
	public function testACursorHoldsThePositionItWasIssuedFor(): void {
		$position = new SearchPosition(2, '/Photos/Ä b', 'IMG_0998.JPG');

		$this->assertEquals($position, $this->cursors()->open($this->cursors()->issue($position, 'run'), 'run'));
		$this->assertEquals(new SearchPosition(0), $this->cursors()->open($this->cursors()->issue(new SearchPosition(0), 'run'), 'run'));
	}

	/** @return array<string, array{string}> */
	public static function badCursors(): array {
		return [
			'not signed' => ['eyJmIjoicnVuIn0'],
			'empty payload' => ['.abc'],
			'no JSON' => [self::signed('{no json')],
			'no object' => [self::signed('3')],
			'a negative root' => [self::signed('{"f":"run","r":-1,"p":null,"a":""}')],
			'a folder that is no string' => [self::signed('{"f":"run","r":0,"p":3,"a":""}')],
			'no name to go on after' => [self::signed('{"f":"run","r":0,"p":null}')],
		];
	}

	// spec: SEARCH-004.8
	#[DataProvider('badCursors')]
	public function testACursorTheRouteDidNotMakeIsABadCursor(string $cursor): void {
		$this->assertBadCursor(fn () => $this->cursors()->open($cursor, 'run'));
	}

	// spec: SEARCH-004.8
	public function testACursorOfAnotherRunOrKeyIsABadCursor(): void {
		$cursor = $this->cursors()->issue(new SearchPosition(0, '/Photos'), 'dolo');

		$this->assertBadCursor(fn () => $this->cursors()->open($cursor, 'img'));
		$this->assertBadCursor(fn () => $this->cursors('other')->open($cursor, 'dolo'));
		$this->assertBadCursor(fn () => $this->cursors()->open($cursor . '0', 'dolo'));
	}

	// spec: SEARCH-004.8
	public function testAnotherPositionUnderASignedCursorsSignatureIsABadCursor(): void {
		[, $signature] = explode('.', $this->cursors()->issue(new SearchPosition(0, '/Photos'), 'run'));
		[$other] = explode('.', $this->cursors()->issue(new SearchPosition(1, '/Private'), 'run'));

		$this->assertBadCursor(fn () => $this->cursors()->open("$other.$signature", 'run'));
	}

	private function assertBadCursor(\Closure $open): void {
		try {
			$open();
			$this->fail('the cursor was opened');
		} catch (InvalidRequestException $e) {
			$this->assertSame(Reason::BadCursor, $e->reason);
		}
	}
}
