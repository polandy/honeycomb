<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Decision\FlagService;
use OCA\Honeycomb\Service\Flag\FlagLookup;
use OCA\Honeycomb\Service\Source\FolderPictureSource;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class FlagController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private FlagService $flags,
		private FolderPictureSource $source,
		private FlagLookup $lookup,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Writes the whole states given of the files the user may flag, in the page's save order when given (ADR 0040, 0116).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/flags')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function save(array $flags = [], ?array $order = null): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->source->decide($user, $flags, $order)));
	}

	/**
	 * Answers the flags of the photos given the user reaches (DECISIONS-001.45).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/flags/lookup')]
	public function lookup(array $fileIds = []): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['flags' => $this->lookup->lookup($user, $fileIds)]));
	}

	/**
	 * Inserts the flags given of the files the user reaches that have none yet (ADR 0040).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/flags/take-over')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function takeOver(array $flags = []): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->flags->takeOver($user, $flags)));
	}

	/**
	 * Records the sidecar ETags given on the rows of the files the user may flag (ADR 0056).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'PUT', url: '/api/v1/flags/sidecar-etags')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function sidecarEtags(array $etags = []): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse($this->flags->sidecarEtags($user, $etags)));
	}
}
