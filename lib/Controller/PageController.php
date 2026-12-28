<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\App\ClientErrorLog;
use OCA\Honeycomb\Service\App\ScriptManifest;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCP\App\IAppManager;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\ContentSecurityPolicy;
use OCP\AppFramework\Http\RedirectResponse;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\ServerVersion;

/**
 * @psalm-suppress UnusedClass Routed by its attributes.
 * @psalm-type PageResponse = TemplateResponse<200, array<string, mixed>>
 * @psalm-type ViewRedirect = RedirectResponse<303, array<string, mixed>>
 */
final class PageController extends Controller {
	public function __construct(
		string $appName,
		IRequest $request,
		private ScriptManifest $scripts,
		private IUserSession $userSession,
		private IGroupManager $groups,
		private AppVisits $visits,
		private OriginalsGuard $originals,
		private IURLGenerator $urls,
		private ClientErrorLog $clientErrors,
		private IAppManager $apps,
		private ServerVersion $server,
	) {
		parent::__construct($appName, $request);
	}

	/**
	 * The app page, its hashed script (APP-001.10) and whether the user is an admin (SETTINGS-001.27) the originals are protected (APP-001.29) and permanent deletion is allowed (DELETE-002.39), and whether to report browser errors (APP-001.37); records the visit (IMAGES-001.16).
	 *
	 * @return PageResponse
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/')]
	public function index(): TemplateResponse {
		$user = $this->userSession->getUser();
		if ($user !== null) {
			$this->visits->record($user);
		}
		return $this->withHashWorkers(new TemplateResponse(Application::APP_ID, 'main', [
			'script' => $this->scripts->script(ScriptManifest::MAIN),
			'admin' => $this->isAdmin(),
			'protectOriginals' => $this->originals->isOn(),
			'permanentDelete' => $this->originals->permanentAllowed(),
			...$this->clientErrorData(),
		]));
	}

	/**
	 * The old address of the Similarity page leads to its view inside the app (SERIES-004.36).
	 *
	 * @return ViewRedirect
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/similarity')]
	public function similarity(): RedirectResponse {
		return new RedirectResponse($this->urls->linkToRoute('honeycomb.page.index') . '#open=similarity');
	}

	/**
	 * The statistics page of the user's culling (STATS-001.40) and whether to report browser errors (APP-001.37).
	 *
	 * @return PageResponse
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/statistics')]
	public function statistics(): TemplateResponse {
		return new TemplateResponse(Application::APP_ID, 'statistics', [
			'script' => $this->scripts->script(ScriptManifest::STATISTICS),
			...$this->clientErrorData(),
		]);
	}

	/**
	 * The old address of the Orphaned sidecars page leads to its view inside the app (XMP-009.19).
	 *
	 * @return ViewRedirect
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/orphaned-sidecars')]
	public function orphanedSidecars(): RedirectResponse {
		return new RedirectResponse($this->urls->linkToRoute('honeycomb.page.index') . '#open=orphaned-sidecars');
	}

	/**
	 * The address of the Duplicates page leads to its view inside the app (DUPLICATES-004.1).
	 *
	 * @return ViewRedirect
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/duplicates')]
	public function duplicates(): RedirectResponse {
		return new RedirectResponse($this->urls->linkToRoute('honeycomb.page.index') . '#open=duplicates');
	}

	/**
	 * The address of the temporary Selection folders page leads to its view inside the app (SELFOLDERS-001.1).
	 *
	 * @return ViewRedirect
	 */
	#[NoAdminRequired]
	#[NoCSRFRequired]
	#[FrontpageRoute(verb: 'GET', url: '/selection-folders')]
	public function selectionFolders(): RedirectResponse {
		return new RedirectResponse($this->urls->linkToRoute('honeycomb.page.index') . '#open=selection-folders');
	}

	/** @return array{clientErrorLog: bool, version: string, nextcloudVersion: string} what the browser needs to report its errors (ADR 0087) */
	private function clientErrorData(): array {
		return ['clientErrorLog' => $this->clientErrors->isOn(), 'version' => $this->apps->getAppVersion(Application::APP_ID), 'nextcloudVersion' => $this->server->getVersionString()];
	}

	private function isAdmin(): bool {
		$user = $this->userSession->getUser();
		return $user !== null && $this->groups->isAdmin($user->getUID());
	}

	/**
	 * Lets the page start the hash workers of its own origin (SERIES-003.26, SERIES-004.13).
	 *
	 * @param PageResponse $response
	 * @return PageResponse
	 */
	private function withHashWorkers(TemplateResponse $response): TemplateResponse {
		$policy = new ContentSecurityPolicy();
		$policy->addAllowedWorkerSrcDomain("'self'");
		$response->setContentSecurityPolicy($policy);
		return $response;
	}
}
