<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Duplicates\FolderKinds;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DuplicateFolderKindsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private FolderKinds $kinds,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The user's folder-kind overrides with their detected kind (DUPLICATES-008.7).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/folder-kinds')]
	public function kinds(): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['overrides' => $this->kinds->overrides($user)]));
	}

	/**
	 * Sets the kind of the folder at `$path`, or removes its override for a null kind (DUPLICATES-008.7).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/duplicates/folder-kinds')]
	public function put(mixed $path = null, mixed $kind = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->kinds->put($user, $path, $kind)));
	}
}
