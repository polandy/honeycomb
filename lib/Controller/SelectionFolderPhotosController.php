<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\SelectionFolders\PairPhotos;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/**
 * The files of a pair the temporary selection-folders tool opens (SELFOLDERS-003.6, ADR 0104).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class SelectionFolderPhotosController extends Controller {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private PairPhotos $photos,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Answers the entry of each listed file the user can read; a POST, so the ids stay a list of numbers.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/selection-folders/photos')]
	public function open(array $fileIds = []): Response {
		return $this->api->forUser(fn (IUser $user): Response => new JSONResponse(['entries' => $this->photos->of($user, $fileIds)]));
	}
}
