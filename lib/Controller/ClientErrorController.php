<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\ClientError;
use OCA\Honeycomb\Service\App\ClientErrorLog;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class ClientErrorController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private ClientErrorLog $log,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Writes one unexpected browser error to the server log, scrubbed; nothing is stored (ADR 0087, APP-004.13–.16).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/client-errors')]
	#[UserRateLimit(limit: WriteRateLimit::CLIENT_ERROR_LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function report(mixed $name = null, mixed $message = null, mixed $stack = null, mixed $version = null, mixed $count = null): Response {
		return $this->api->forUser(function (IUser $user) use ($name, $message, $stack, $version, $count): Response {
			if ($this->log->isOn()) {
				$this->log->write($user, ClientError::fromRequest($name, $message, $stack, $version, $count));
			}
			return new Response(Http::STATUS_NO_CONTENT);
		});
	}
}
