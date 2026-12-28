<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\Domain\FolderSet;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Source\FolderPictureSource;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\JSONResponse;
use OCP\AppFramework\Http\Response;
use OCP\IRequest;
use OCP\IUser;

/** @psalm-suppress UnusedClass Routed by its attributes. */
final class EntryController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ApiResponse $api,
		private FolderPictureSource $source,
		private LibraryRootsGuard $roots,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The entries of `path`, with `subfolders=1` of every folder below but the `excluded[]` ones; the extension lists and subfolder names pair its files into the pictures that are capped (ADR 0082).
	 *
	 * @return Response<*, *>
	 */
	#[NoAdminRequired]
	#[FrontpageRoute(verb: 'GET', url: '/api/v1/entries')]
	public function index(string $path = '', bool $subfolders = false): Response {
		return $this->api->forUser(function (IUser $user) use ($path, $subfolders): Response {
			$this->roots->ensureInside($user, $path);
			$excluded = FolderSet::folderPaths($this->request->getParam('excluded', []))
				?? throw InvalidRequestException::because(Reason::BadPath, 'excluded must list at most ' . FolderSet::MAX_FOLDERS . ' folder paths without ..');
			return new JSONResponse($this->source->listing($user, ['path' => $path, 'subfolders' => $subfolders, 'excluded' => $excluded, 'pairing' => $this->pairing()]));
		});
	}

	private function pairing(): PairingRules {
		return PairingRules::fromRequest(
			$this->request->getParam('rawExtensions'),
			$this->request->getParam('renderedExtensions'),
			$this->request->getParam('rawSubfolder'),
			$this->request->getParam('renderedSubfolder'),
		);
	}
}
