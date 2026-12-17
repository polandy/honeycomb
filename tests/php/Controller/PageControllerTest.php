<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\PageController;
use OCA\Honeycomb\Service\App\AppVisits;
use OCA\Honeycomb\Service\App\ClientErrorLog;
use OCA\Honeycomb\Service\App\ScriptManifest;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCP\App\IAppManager;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\Config\IUserConfig;
use OCP\IAppConfig;
use OCP\IGroupManager;
use OCP\IRequest;
use OCP\IURLGenerator;
use OCP\IUser;
use OCP\IUserSession;
use OCP\ServerVersion;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;
use ReflectionMethod;

final class PageControllerTest extends TestCase {
	use ProtectsOriginals;

	/** @var list<string> the users whose visit was stored */
	private array $visited = [];

	/** The stored `client_error_log` value; null is a missing key. */
	private ?string $clientErrorLog = null;

	// spec: IMAGES-001.16
	public function testIndexRemembersThatTheUserOpenedHoneycomb(): void {
		$this->controller()->index();
		$this->controller(signedIn: false)->index();

		$this->assertSame(['alice'], $this->visited);
	}

	// spec: APP-001.1
	public function testIndexRendersTheMainTemplateForTheUser(): void {
		$response = $this->controller()->index();

		$this->assertSame(Application::APP_ID, $response->getApp());
		$this->assertSame('main', $response->getTemplateName());
		$this->assertSame(TemplateResponse::RENDER_AS_USER, $response->getRenderAs());
	}

	// spec: APP-001.10
	public function testEachPageLoadsItsBuiltScriptByItsHashedName(): void {
		$controller = $this->controller();

		$this->assertSame('honeycomb-main-Ab1_cD2e', $controller->index()->getParams()['script']);
		$this->assertSame('honeycomb-statistics-Qr7_St6u', $controller->statistics()->getParams()['script']);
	}

	// spec: XMP-009.19
	public function testOrphanedSidecarsLeadsToItsViewInTheApp(): void {
		$response = $this->controller()->orphanedSidecars();

		$this->assertSame('/index.php/apps/honeycomb/#open=orphaned-sidecars', $response->getRedirectURL());
	}

	// spec: XMP-009.19
	public function testOrphanedSidecarsIsAnAddressForEveryUser(): void {
		$method = new ReflectionMethod(PageController::class, 'orphanedSidecars');

		$this->assertSame(['verb' => 'GET', 'url' => '/orphaned-sidecars'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: DUPLICATES-004.1
	public function testDuplicatesLeadsToItsPageInTheApp(): void {
		$method = new ReflectionMethod(PageController::class, 'duplicates');

		$this->assertSame('/index.php/apps/honeycomb/#open=duplicates', $this->controller()->duplicates()->getRedirectURL());
		$this->assertSame(['verb' => 'GET', 'url' => '/duplicates'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: SELFOLDERS-001.1
	public function testSelectionFoldersLeadsToItsPageInTheApp(): void {
		$method = new ReflectionMethod(PageController::class, 'selectionFolders');

		$this->assertSame('/index.php/apps/honeycomb/#open=selection-folders', $this->controller()->selectionFolders()->getRedirectURL());
		$this->assertSame(['verb' => 'GET', 'url' => '/selection-folders'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: STATS-001.40
	public function testStatisticsIsAPageOfItsOwnForEveryUser(): void {
		$method = new ReflectionMethod(PageController::class, 'statistics');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => 'GET', 'url' => '/statistics'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
		$this->assertSame('statistics', $this->controller()->statistics()->getTemplateName());
	}

	// spec: SETTINGS-001.27
	public function testIndexTellsThePageWhetherTheUserIsAnAdmin(): void {
		$this->assertTrue($this->controller(admin: true)->index()->getParams()['admin']);
		$this->assertFalse($this->controller(admin: false)->index()->getParams()['admin']);
		$this->assertFalse($this->controller(admin: true, signedIn: false)->index()->getParams()['admin']);
	}

	// spec: APP-001.29
	public function testIndexTellsThePageWhetherTheOriginalsAreProtected(): void {
		$this->assertFalse($this->controller()->index()->getParams()['protectOriginals']);
		$this->protectOriginals = 'yes';
		$this->assertTrue($this->controller()->index()->getParams()['protectOriginals']);
	}

	// spec: DELETE-002.39
	public function testIndexTellsThePageWhetherPermanentDeletionIsAllowed(): void {
		$this->assertTrue($this->controller()->index()->getParams()['permanentDelete']);
		$this->allowPermanentDelete = 'no';
		$this->assertFalse($this->controller()->index()->getParams()['permanentDelete']);
	}

	// spec: APP-001.37, APP-001.41, APP-004.15
	public function testEveryPageTellsTheBrowserWhetherToReportErrorsAndItsVersions(): void {
		foreach (['index', 'statistics'] as $page) {
			$this->clientErrorLog = null;
			$this->assertSame(['clientErrorLog' => true, 'version' => '0.6.0', 'nextcloudVersion' => '32.0.3'], array_intersect_key($this->controller()->$page()->getParams(), ['clientErrorLog' => 0, 'version' => 0, 'nextcloudVersion' => 0]), $page);
			$this->clientErrorLog = 'no';
			$this->assertFalse($this->controller()->$page()->getParams()['clientErrorLog'], $page);
		}
	}

	/** The controller over the built script manifest of the fixtures, for a user who is an admin or not. */
	private function controller(bool $admin = false, bool $signedIn = true): PageController {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('getAppPath')->willReturn(__DIR__ . '/../../fixtures/script-manifest/built');
		$apps->method('getAppVersion')->willReturn('0.6.0');
		$clientErrorConfig = $this->createStub(IAppConfig::class);
		$clientErrorConfig->method('getValueString')->willReturnCallback(fn (string $app, string $key, string $default = ''): string => $this->clientErrorLog ?? $default);
		$server = $this->createStub(ServerVersion::class);
		$server->method('getVersionString')->willReturn('32.0.3');
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($signedIn ? $user : null);
		$groups = $this->createStub(IGroupManager::class);
		$groups->method('isAdmin')->willReturnCallback(static fn (string $uid): bool => $admin && $uid === 'alice');
		$config = $this->createStub(IUserConfig::class);
		$config->method('setValueBool')->willReturnCallback(function (string $userId): bool {
			$this->visited[] = $userId;
			return true;
		});
		$urls = $this->createStub(IURLGenerator::class);
		$urls->method('linkToRoute')->willReturnMap([['honeycomb.page.index', [], '/index.php/apps/honeycomb/']]);
		return new PageController(Application::APP_ID, $this->createStub(IRequest::class), new ScriptManifest($apps), $session, $groups, new AppVisits($config), $this->originalsGuard(), $urls, new ClientErrorLog($clientErrorConfig, new NullLogger()), $apps, $server);
	}

	// spec: APP-001.1
	public function testIndexIsTheAppRootForEveryUser(): void {
		$method = new ReflectionMethod(PageController::class, 'index');

		$routes = $method->getAttributes(FrontpageRoute::class);
		$this->assertCount(1, $routes);
		$this->assertSame(['verb' => 'GET', 'url' => '/'], $routes[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
	}

	// spec: SERIES-003.26
	public function testIndexAllowsTheHashWorkers(): void {
		$controller = $this->controller();

		$policy = $controller->index()->getContentSecurityPolicy();

		$this->assertNotNull($policy);
		$this->assertStringContainsString("worker-src 'self'", $policy->buildPolicy());
	}

	// spec: SERIES-004.36
	public function testSimilarityLeadsToItsViewInTheApp(): void {
		$response = $this->controller()->similarity();

		$this->assertSame('/index.php/apps/honeycomb/#open=similarity', $response->getRedirectURL());
	}

	// spec: SERIES-004.36
	public function testSimilarityIsAnAddressForEveryUser(): void {
		$method = new ReflectionMethod(PageController::class, 'similarity');

		$this->assertSame(['verb' => 'GET', 'url' => '/similarity'], $method->getAttributes(FrontpageRoute::class)[0]->getArguments());
		$this->assertCount(1, $method->getAttributes(NoAdminRequired::class));
		$this->assertCount(1, $method->getAttributes(NoCSRFRequired::class));
	}
}
