<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Duplicates\Lookalikes;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Image\ImageNotFoundException;
use OCA\Honeycomb\Service\Image\ImageNotReadableException;
use OCA\Honeycomb\Service\Support\UserTurn;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class LookalikesController extends Controller {
	/** What a user does one at a time, over all pages (DUPLICATES-009). */
	private const string TASK = 'lookalikes';
	/** A page's id, as `src/shared/page-session.ts` makes it. */
	private const string PAGE = '/^[0-9a-f]{32}\z/';

	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private Lookalikes $lookalikes,
		private UserTurn $turn,
		private UserPhotos $photos,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The copies of the photo `$fileId` from every library root and its similar photos in `$scope`, changing nothing; one look-up of the user at a time, `$page` naming the page that asks (DUPLICATES-009).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[UserRateLimit(limit: ReadRateLimit::LIMIT, period: ReadRateLimit::PERIOD_SECONDS)]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/photos/{fileId}/lookalikes', requirements: ['fileId' => '\d+'])]
	public function lookalikes(int $fileId, ?string $scope = null, ?string $page = null): Response {
		return $this->api->forUser(function (IUser $user) use ($fileId, $scope, $page): Response {
			$lookalikeScope = LookalikeScope::fromRequest($scope);
			if ($page !== null && preg_match(self::PAGE, $page) !== 1) {
				throw InvalidRequestException::because(Reason::BadValue, 'page must be 32 lower-case hex digits');
			}
			$photo = $this->photos->photo($this->photos->userFolder($user), $fileId);
			if ($photo === null) {
				throw new ImageNotFoundException("No image file $fileId in the user's files");
			}
			if (!$photo->isReadable()) {
				throw new ImageNotReadableException("Image file $fileId is not readable");
			}
			return new JSONResponse($this->turn->run(
				self::TASK,
				$user->getUID(),
				$page,
				fn (\Closure $proceed): array => $this->lookalikes->of($user, $photo, $lookalikeScope, $proceed),
			));
		});
	}
}
