<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Trash\RawsListing;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class LibraryRawsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private RawsListing $raws,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The pairs of the done folders of `$folder`, the root by default, and with `$subfolders=1` of every library folder below it, whose RAWs are still to decide (DELETE-006.4; ADR 0115).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/library/raws')]
	public function raws(string $root, string $folder = '', string $subfolders = '0'): Response {
		return $this->api->forUser(function (IUser $user) use ($root, $folder, $subfolders): Response {
			$this->roots->ensureInside($user, $root);
			return new JSONResponse($this->raws->list($user, $root, $folder, $subfolders === '1'));
		});
	}
}
