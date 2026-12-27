<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Support\ActingUser;
use OCP\Activity\IManager;

/** Core's activity manager outside a session: it knows only the actor an app names. */
trait FakeActor {
	private ?string $actor = null;

	private function actingUser(): ActingUser {
		$activity = $this->createStub(IManager::class);
		$activity->method('getCurrentUserId')->willReturnCallback(fn (): string => $this->actor ?? throw new \UnexpectedValueException('The token is invalid'));
		$activity->method('setCurrentUserId')->willReturnCallback(function (?string $userId = null): void {
			$this->actor = $userId;
		});
		return new ActingUser($activity);
	}
}
