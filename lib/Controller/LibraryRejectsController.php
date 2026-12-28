<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Trash\RejectsListing;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class LibraryRejectsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private RejectsListing $rejects,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The rejected pictures of `$folder`, the root by default, and with `$subfolders=1` of every library folder below it (DELETE-005.4; ADR 0090).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/library/rejects')]
	public function rejects(string $root, string $folder = '', string $subfolders = '0'): Response {
		return $this->api->forUser(function (IUser $user) use ($root, $folder, $subfolders): Response {
			$this->roots->ensureInside($user, $root);
			return new JSONResponse($this->rejects->list($user, $root, $folder, $subfolders === '1'));
		});
	}
}
