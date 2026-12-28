<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Search\SearchService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class SearchController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private SearchService $search,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * One page of the photos whose base name matches `q` below the library roots, `root` or `path`, from `cursor` on (SEARCH-004).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/search')]
	public function index(string $q = '', string $root = '', string $path = '', string $cursor = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->search->page($user, $q, $root, $path, $cursor)));
	}
}
