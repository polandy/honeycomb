<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Controller\ImmichCopyController;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Tests\Immich\FakeLocalFiles;
use OCA\Honeycomb\Tests\Immich\FakeLogger;
use OCA\Honeycomb\Tests\Service\ImmichCopy\CopiesFromImmich;
use OCP\AppFramework\Http;
use OCP\IAppConfig;
use OCP\IRequest;
use OCP\IUserSession;
use PHPUnit\Framework\TestCase;

/** The three copy routes of *Move to Nextcloud* for the user's own connection (IMMICH-008). */
final class ImmichCopyControllerTest extends TestCase {
	use CopiesFromImmich;

	private const string PATH = '/run/secrets/honeycomb/connections.json';

	#[\Override]
	protected function setUp(): void {
		$this->setUpCopy();
	}

	// spec: IMMICH-008.2, IMMICH-008.11, IMMICH-008.12
	public function testItReadsTheFactsChecksTheNamesAndCopiesAPicture(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
		$controller = $this->controller();
		$picture = ['folder' => '2026/Trip', 'name' => 'trip_1234', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']], 'sidecar' => null];

		$facts = $controller->facts('alice-phone', [self::JPEG]);
		$checked = $controller->check('alice-phone', '/Photos', [['folder' => '2026/Trip', 'name' => 'trip_1234', 'files' => [['extension' => 'JPG', 'size' => 22, 'checksum' => self::checksumOf('jpeg bytes of the shot')]], 'sidecar' => null]]);
		$copied = $controller->copyPicture('alice-phone', '/Photos', $picture, null, 'suffix');

		$this->assertSame(Http::STATUS_OK, $facts->getStatus());
		/** @var array{assets: list<array{name: string}>} $read */
		$read = json_decode($facts->render(), true);
		$this->assertSame('DSCF1234.JPG', $read['assets'][0]['name']);
		$this->assertSame(['writable' => true, 'pictures' => [['state' => 'new', 'suffix' => null, 'suffixState' => null]]], json_decode($checked->render(), true));
		$this->assertSame(['status' => 'verified', 'folder' => 'Photos/2026/Trip', 'files' => ['trip_1234.JPG'], 'suffix' => null], json_decode($copied->render(), true));
		$this->assertSame('jpeg bytes of the shot', $this->bytes['Photos/2026/Trip/trip_1234.JPG']);
	}

	// spec: IMMICH-008.25
	public function testAnotherUsersConnectionAndABadRequestAreRefused(): void {
		$controller = $this->controller();

		$this->assertSame(Http::STATUS_NOT_FOUND, $controller->facts('handed-over', [self::JPEG])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->facts('alice-phone', 'not a list')->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $controller->copyPicture('alice-phone', '/Photos', null, null, 'replace')->getStatus());
		$this->assertSame([], $this->filePaths());
	}

	// spec: IMMICH-009.16, IMMICH-009.19
	public function testTheRemovalAnswersPerAssetAndIsRefusedMalformedOrWhileTheOriginalsAreProtected(): void {
		$this->asset(self::JPEG, 'DSCF1234.JPG', 'jpeg bytes of the shot');
		$this->immichRoute('DELETE /assets', static fn (): array => [204, '', 'application/json']);
		$this->controller()->copyPicture('alice-phone', '/Photos', ['folder' => '2026/Trip', 'name' => 'trip_1234', 'files' => [['assetId' => self::JPEG, 'extension' => 'JPG']], 'sidecar' => null], null, 'suffix');

		$malformed = $this->controller()->remove('alice-phone', [self::JPEG, self::JPEG]);
		$this->protect = true;
		$protected = $this->controller()->remove('alice-phone', [self::JPEG]);
		$this->protect = false;
		$removed = $this->controller()->remove('alice-phone', [self::JPEG]);

		$this->immichRoute('POST /trash/restore/assets', static fn (): array => [200, '{"count":1}', 'application/json']);
		$restored = $this->controller()->restore('alice-phone', [self::JPEG]);

		$this->assertSame(['results' => [['assetId' => self::JPEG, 'state' => 'restored']]], json_decode($restored->render(), true));
		$this->assertSame(Http::STATUS_NOT_FOUND, $this->controller()->restore('handed-over', [self::JPEG])->getStatus());
		$this->assertSame(Http::STATUS_BAD_REQUEST, $malformed->getStatus());
		$this->assertSame([Http::STATUS_FORBIDDEN, 'protected'], [$protected->getStatus(), json_decode($protected->render(), true)['error'] ?? null]);
		$this->assertSame(['results' => [['assetId' => self::JPEG, 'state' => 'removed']]], json_decode($removed->render(), true));
		$this->assertCount(1, array_filter($this->immichRequests, static fn (array $request): bool => $request['method'] === 'DELETE'));
	}

	private function controller(): ImmichCopyController {
		$session = $this->createStub(IUserSession::class);
		$session->method('getUser')->willReturn($this->alice());
		$files = new FakeLocalFiles();
		$files->files[self::PATH] = json_encode(['version' => 1, 'connections' => [
			['id' => 'alice-phone', 'user' => 'alice', 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/alice-phone.key'],
			['id' => 'handed-over', 'user' => 'bob', 'label' => 'Camera', 'url' => 'http://immich-server:2283', 'keyFile' => '/keys/handed-over.key'],
		]], JSON_THROW_ON_ERROR);
		$config = $this->createStub(IAppConfig::class);
		$config->method('getValueString')->willReturnCallback(static fn (string $app, string $key): string => $key === 'connections_file' ? self::PATH : '');
		$connections = new Connections($config, $files, new ConnectionsFileShape(), new FakeLogger());
		return new ImmichCopyController(Application::APP_ID, $this->createStub(IRequest::class), ApiResponseFixture::make($session, $this->createStub(IRequest::class)), $connections, $this->facts(), $this->checker(), $this->copier(), $this->remover(), $this->restorer());
	}
}
