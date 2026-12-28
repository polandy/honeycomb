<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Service\Folder\FolderContents;
use OCA\Honeycomb\Service\Folder\FolderTrash;
use OCA\Honeycomb\Service\Trash\RestoreResult;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/**
 * *Delete folder…*: the folder's counts, the trash and the restore (DELETE-007, ADR 0118).
 * @psalm-suppress UnusedClass Routed by its attributes.
 */
final class FolderTrashController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private FolderTrash $trash,
		private FolderContents $contents,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * What the folder holds, for the confirm, counted with the `rawExtensions[]` and `renderedExtensions[]` sent.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/folders/{id}/contents-count')]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	public function contentsCount(int $id): Response {
		return $this->api->forUser(function (IUser $user) use ($id): Response {
			$extensions = PairingExtensions::fromRequest($this->request->getParam('rawExtensions'), $this->request->getParam('renderedExtensions'));
			return new JSONResponse($this->contents->count($user, $id, $extensions));
		});
	}

	/**
	 * Moves the folder to the trash bin after checking it again; answers `trashed`, `partial` or why it stays.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/folders/{id}/trash')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function trash(int $id): Response {
		return $this->api->forUser(function (IUser $user) use ($id): Response {
			$answer = $this->trash->trash($user, $id);
			return new JSONResponse($answer->body(), $answer->outcome->status());
		});
	}

	/**
	 * Brings the trashed folder back to its place; answers `restored` or why not.
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/folders/{id}/restore')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function restore(int $id): Response {
		return $this->api->forUser(function (IUser $user) use ($id): Response {
			$result = $this->trash->restore($user, $id);
			return match ($result) {
				RestoreResult::Restored => new JSONResponse(['result' => $result->value]),
				RestoreResult::NotInTrash => new JSONResponse(['error' => $result->value], Http::STATUS_NOT_FOUND),
				RestoreResult::NotPermitted => new JSONResponse(['error' => $result->value], Http::STATUS_FORBIDDEN),
				RestoreResult::Failed, RestoreResult::Skipped => new JSONResponse(['error' => $result->value], Http::STATUS_INTERNAL_SERVER_ERROR),
				default => new JSONResponse(['error' => $result->value], Http::STATUS_CONFLICT),
			};
		});
	}
}
