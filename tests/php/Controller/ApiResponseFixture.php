<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\Controller\ApiResponse;
use OCP\IRequest;
use OCP\IUserSession;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

/** Builds the `ApiResponse` of a controller test with a quiet logger and a fixed reference. */
final class ApiResponseFixture {
	public const string REFERENCE = 'a1b2c3d4';

	public static function make(IUserSession $session, IRequest $request, ?LoggerInterface $logger = null): ApiResponse {
		$random = new class implements ISecureRandom {
			#[\Override]
			public function generate(int $length, string $characters = ISecureRandom::CHAR_ALPHANUMERIC): string {
				return ApiResponseFixture::REFERENCE;
			}
		};
		return new ApiResponse($session, $logger ?? new NullLogger(), $random, $request);
	}
}
