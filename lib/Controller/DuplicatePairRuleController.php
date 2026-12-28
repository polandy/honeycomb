<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Duplicates\PairRulePreviewer;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DuplicatePairRuleController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private PairRules $rules,
		private PairRulePreviewer $previewer,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Stores the rule of the pair of folders `$a` and `$b`: keep `$keep`, or none (DUPLICATES-007.9).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/duplicates/folders/rule')]
	public function put(mixed $a = null, mixed $b = null, mixed $keep = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->rules->put($user, $a, $b, $keep)));
	}

	/**
	 * What keeping `$keep` between the folders `$a` and `$b` would do, changing nothing (DUPLICATES-007.10).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/folders/preview')]
	public function preview(mixed $a = null, mixed $b = null, mixed $keep = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->previewer->preview($user, $a, $b, $keep)));
	}
}
