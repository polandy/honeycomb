<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ListingAnchor;
use OCA\Honeycomb\Immich\ListingCursors;
use OCA\Honeycomb\Immich\ListingFilters;
use OCA\Honeycomb\Tests\FakeHmac;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;

final class ListingCursorsTest extends TestCase {
	use AssertsImmichFailure;

	private const int RECEIVED_BEFORE = 1_795_000_000;

	public function testACursorOpensToImmichsCursorAndTheTimeOfTheFirstPage(): void {
		$filters = new ListingFilters(['kinds' => ['photo']]);
		$cursor = $this->cursors()->issue('alice-phone', $filters, 'eyJvZmZzZXQiOjEwMH0', self::RECEIVED_BEFORE);

		$this->assertEquals(['immich' => 'eyJvZmZzZXQiOjEwMH0', 'receivedBefore' => self::RECEIVED_BEFORE, 'anchor' => null, 'newer' => false], $this->cursors()->open($cursor, 'alice-phone', $filters));
		$this->assertMatchesRegularExpression('/^[A-Za-z0-9_-]+\.[0-9a-f]+$/', $cursor);
	}

	// spec: IMMICH-002.34
	public function testACursorFromAnAssetKeepsItsAnchorAndWhetherItPagesTheNewerEntries(): void {
		$filters = new ListingFilters([]);
		$anchor = new ListingAnchor('00000000-0000-4000-8000-000000000006', self::RECEIVED_BEFORE - 600);
		$cursor = $this->cursors()->issue('alice-phone', $filters, null, self::RECEIVED_BEFORE, $anchor, true);

		$this->assertEquals(['immich' => null, 'receivedBefore' => self::RECEIVED_BEFORE, 'anchor' => $anchor, 'newer' => true], $this->cursors()->open($cursor, 'alice-phone', $filters));
	}

	// spec: IMMICH-002.5
	public function testACursorOfAnotherConnectionOrOtherFiltersIsABadRequest(): void {
		$filters = new ListingFilters(['kinds' => ['photo']]);
		$cursor = $this->cursors()->issue('alice-phone', $filters, 'eyJvZmZzZXQiOjEwMH0', self::RECEIVED_BEFORE);

		$this->assertFailsWith(ImmichError::Request, fn () => $this->cursors()->open($cursor, 'alice-camera', $filters));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->cursors()->open($cursor, 'alice-phone', new ListingFilters(['kinds' => ['video']])));
	}

	// spec: IMMICH-002.5
	public function testAForgedOrBrokenCursorIsABadRequest(): void {
		$filters = new ListingFilters([]);
		$cursor = $this->cursors()->issue('alice-phone', $filters, 'eyJvZmZzZXQiOjEwMH0', self::RECEIVED_BEFORE);
		[$payload, $signature] = explode('.', $cursor);
		$forged = rtrim(strtr(base64_encode((string)json_encode(['c' => 'alice-phone', 'f' => $filters->fingerprint(), 'i' => 'eyJvZmZzZXQiOjB9', 't' => self::RECEIVED_BEFORE + 60])), '+/', '-_'), '=');

		foreach (["$forged.$signature", $payload, "$payload.", '.', '!!.00', 'bm90IGpzb24.' . bin2hex($this->sign('bm90IGpzb24'))] as $bad) {
			$this->assertFailsWith(ImmichError::Request, fn () => $this->cursors()->open($bad, 'alice-phone', $filters));
		}
	}

	// spec: IMMICH-002.5
	public function testACursorSignedWithAnotherInstanceSecretIsABadRequest(): void {
		$filters = new ListingFilters([]);
		$cursor = $this->cursors('another secret')->issue('alice-phone', $filters, null, self::RECEIVED_BEFORE);

		$this->assertFailsWith(ImmichError::Request, fn () => $this->cursors()->open($cursor, 'alice-phone', $filters));
	}

	private function cursors(string $secret = 'instance secret'): ListingCursors {
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(fn (string $message): string => $this->sign($message, $secret));
		return new ListingCursors($crypto);
	}

	/** Raw bytes, as Nextcloud's `ICrypto::calculateHMAC` answers. */
	private function sign(string $message, string $secret = 'instance secret'): string {
		return FakeHmac::of($message, $secret, true);
	}
}
