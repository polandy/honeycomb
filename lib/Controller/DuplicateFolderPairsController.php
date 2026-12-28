<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\DuplicatePage;
use OCA\Honeycomb\Domain\FolderPairPage;
use OCA\Honeycomb\Service\Duplicates\FolderPairFinder;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DuplicateFolderPairsController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private FolderPairFinder $pairs,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * One page of the folder pairs of the library roots, or of the copies at or below `$path`, changing nothing (DUPLICATES-008).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates/folders')]
	public function pairs(string $path = '', int $offset = 0, int $limit = DuplicatePage::MAX_LIMIT): Response {
		return $this->api->forUser(function (IUser $user) use ($path, $offset, $limit): Response {
			DuplicatePage::check($offset, $limit);
			if ($path !== '') {
				$this->roots->ensureInside($user, $path);
			}
			return new JSONResponse(FolderPairPage::of($this->pairs->pairs($user, $path), $offset, $limit));
		});
	}
}
