<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Service\Export\ExportService;
use OCA\Honeycomb\Service\Export\ExportUpload;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class ExportController extends Controller {
	private const string FILE = 'file';

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private ExportService $exports,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Stores the uploaded JPEG `file` as a new file in `folder`, under `name` or its next free counter, and answers it (ADR 0124).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/exports')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function create(string $folder = '', string $name = ''): Response {
		return $this->api->forUser(function (IUser $user) use ($folder, $name): Response {
			$upload = ExportUpload::path($this->request->getUploadedFile(self::FILE), $this->request->getHeader('Content-Length'), (string)ini_get('post_max_size'));
			return new JSONResponse($this->exports->store($user, $folder, $name, $upload)->toArray(), Http::STATUS_CREATED);
		});
	}
}
