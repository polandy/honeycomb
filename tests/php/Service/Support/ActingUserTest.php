<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Tests\Service\FakeActor;
use PHPUnit\Framework\TestCase;

final class ActingUserTest extends TestCase {
	use FakeActor;

	// spec: DELETE-005.56
	public function testTheUserIsTheActorDuringTheWorkAndNobodyAfter(): void {
		$seen = $this->actingUser()->run('alice', fn (): ?string => $this->actor);

		$this->assertSame('alice', $seen);
		$this->assertNull($this->actor);
	}

	// spec: DELETE-005.56
	public function testAnActorNamedBeforeIsPutBack(): void {
		$acting = $this->actingUser();

		$seen = $acting->run('carol', function () use ($acting): array {
			$inner = $acting->run('alice', fn (): ?string => $this->actor);
			return [$inner, $this->actor];
		});

		$this->assertSame(['alice', 'carol'], $seen);
	}

	// spec: DELETE-005.56
	public function testTheActorIsPutBackAfterWorkThatThrows(): void {
		$failure = new \RuntimeException('boom');

		$this->expectExceptionObject($failure);
		try {
			$this->actingUser()->run('alice', static fn (): never => throw $failure);
		} finally {
			$this->assertNull($this->actor);
		}
	}
}
