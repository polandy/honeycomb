<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Service\Duplicates\Lookalikes;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class LookalikesController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private Lookalikes $lookalikes,
	) {
		parent::__construct($appName, $request);
	}

	/** The copies of the photo `$fileId` from every library root and its similar photos in `$scope`, changing nothing (DUPLICATES-009). */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/photos/{fileId}/lookalikes', requirements: ['fileId' => '\d+'])]
	public function lookalikes(int $fileId, ?string $scope = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->lookalikes->of($user, $fileId, LookalikeScope::fromRequest($scope))));
	}
}
