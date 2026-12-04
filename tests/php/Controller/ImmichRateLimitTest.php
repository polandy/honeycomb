<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\Controller\ImmichController;
use OCA\Honeycomb\Controller\ReadRateLimit;
use OCA\Honeycomb\Controller\WriteRateLimit;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use PHPUnit\Framework\TestCase;
use ReflectionMethod;

final class ImmichRateLimitTest extends TestCase {
	// spec: IMMICH-004.41
	public function testEveryRouteThatCallsImmichOrSavesIsRateLimited(): void {
		$limits = array_map(static fn (string $method): array => array_map(static fn (\ReflectionAttribute $limit): array => $limit->getArguments(), (new ReflectionMethod(ImmichController::class, $method))->getAttributes(UserRateLimit::class)), ['decisions', 'write', 'counts', 'assets', 'writeCheck', 'image', 'writeCandidates', 'status', 'connections']);

		$limit = [['limit' => WriteRateLimit::LIMIT, 'period' => WriteRateLimit::PERIOD_SECONDS]];
		$image = [['limit' => ReadRateLimit::IMAGE_LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS]];
		$read = [['limit' => ReadRateLimit::LIMIT, 'period' => ReadRateLimit::PERIOD_SECONDS]];
		$this->assertSame([$limit, $limit, $read, $read, $read, $image, [], [], []], $limits);
	}
}
