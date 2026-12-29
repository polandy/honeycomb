<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\DuplicatePage;
use OCA\Honeycomb\Domain\Store\KeptCopies;
use OCA\Honeycomb\Service\Duplicates\DuplicateDismissals;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Trash\CleanupTrash;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class DuplicatesController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private DuplicateFinder $finder,
		private LibraryRootsGuard $roots,
		private DuplicateDismissals $dismissals,
		private CleanupTrash $trash,
		private KeptCopies $kept,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * One page of the duplicate groups of the library roots, or of the copies at or below `$path`, changing nothing (DUPLICATES-002).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/duplicates')]
	public function groups(string $path = '', int $offset = 0, int $limit = DuplicatePage::MAX_LIMIT): Response {
		return $this->api->forUser(function (IUser $user) use ($path, $offset, $limit): Response {
			DuplicatePage::check($offset, $limit);
			if ($path !== '') {
				$this->roots->ensureInside($user, $path);
			}
			$page = DuplicatePage::of($this->finder->groups($user, $path), $offset, $limit);
			return new JSONResponse($page->withKept($this->kept->of($user, $page->copies())));
		});
	}

	/**
	 * Marks the group `$id` *Not duplicates*: it stays out of the listing until one of its files changes (DUPLICATES-005.7).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/duplicates/dismissals')]
	public function dismiss(string $id): Response {
		return $this->api->forUser(function (IUser $user) use ($id): Response {
			$this->dismissals->dismiss($user->getUID(), $id);
			return new JSONResponse(['dismissed' => $id]);
		});
	}

	/**
	 * Moves each group's removed copies into the trash bin once its keeper is checked again, reports every file and logs them under the run's key (DUPLICATES-006).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/duplicates/trash')]
	public function trash(array $groups = [], string $run = ''): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->trash->trash($user, $groups, $run)));
	}
}
