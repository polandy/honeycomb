<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Service\Trash\RawKeep;
use OCA\Honeycomb\Service\Trash\TrashService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class TrashController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private TrashService $trash,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * Moves each picture's files into the trash bin while its rows say `$expect`, a RAW only while the JPEG `$keep` names lies beside it, and reports every file (ADR 0013, ADR 0040).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'POST', url: '/api/v1/trash')]
	#[UserRateLimit(limit: WriteRateLimit::LIMIT, period: WriteRateLimit::PERIOD_SECONDS)]
	public function trash(array $pictures = [], mixed $expect = null, mixed $keep = null, mixed $rawSubfolder = null, mixed $renderedSubfolder = null): Response {
		return $this->api->forUser(function (IUser $user) use ($pictures, $expect, $keep, $rawSubfolder, $renderedSubfolder): Response {
			$rules = PairingRules::fromRequest(null, null, $rawSubfolder, $renderedSubfolder);
			return new JSONResponse(['pictures' => $this->trash->trash($user, $pictures, $expect, RawKeep::of($keep, $pictures), rules: $rules)]);
		});
	}
}
