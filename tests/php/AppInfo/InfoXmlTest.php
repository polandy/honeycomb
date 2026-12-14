<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\AppInfo;

use DOMDocument;
use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\BackgroundJob\SweepVanishedRows;
use OCA\Honeycomb\Migration\ReinstallBeforeBaseline;
use OCA\Honeycomb\Tests\Fixture;
use PHPUnit\Framework\TestCase;
use SimpleXMLElement;

final class InfoXmlTest extends TestCase {
	private const REPOSITORY = __DIR__ . '/../../../';
	private const DOCS_URL = 'https://github.com/polandy/honeycomb/blob/main/';
	private const SCREENSHOT_URL = 'https://raw.githubusercontent.com/polandy/honeycomb-assets/main/';

	private SimpleXMLElement $info;

	#[\Override]
	protected function setUp(): void {
		$this->info = new SimpleXMLElement($this->readRepositoryFile('appinfo/info.xml'));
	}

	/** @return list<SimpleXMLElement> */
	private function nodes(string $path): array {
		$found = $this->info->xpath($path);
		$this->assertIsArray($found, $path);
		return array_values($found);
	}

	private function node(string $path): SimpleXMLElement {
		$found = $this->nodes($path);
		$this->assertCount(1, $found, $path);
		return $found[0];
	}

	public function testIdMatchesTheApplication(): void {
		$this->assertSame(Application::APP_ID, (string)$this->info->id);
		$this->assertSame('Honeycomb', (string)$this->info->namespace);
	}

	// spec: APP-001.2
	public function testSupportsNextcloud35Only(): void {
		$nextcloud = $this->node('/info/dependencies/nextcloud');
		$this->assertSame('35', (string)$nextcloud['min-version']);
		$this->assertSame('35', (string)$nextcloud['max-version']);
	}

	// spec: APP-001.2
	public function testRequiresPhp83(): void {
		$this->assertSame('8.3', (string)$this->node('/info/dependencies/php')['min-version']);
	}

	// spec: APP-001.1
	public function testNavigationOpensTheMainPage(): void {
		$this->assertSame('honeycomb.page.index', (string)$this->node('/info/navigations/navigation/route'));
	}

	// spec: DECISIONS-001.11
	public function testRegistersTheCleanUpJob(): void {
		$this->assertSame(SweepVanishedRows::class, (string)$this->nodes('/info/background-jobs/job')[0]);
	}

	// spec: DECISIONS-001.39
	public function testRunsTheReinstallStepBeforeTheMigrations(): void {
		$this->assertSame(ReinstallBeforeBaseline::class, (string)$this->node('/info/repair-steps/pre-migration/step'));
	}

	public function testVersionMatchesPackageJson(): void {
		/** @var array{version: string} $package */
		$package = json_decode($this->readRepositoryFile('package.json'), true, flags: JSON_THROW_ON_ERROR);
		$this->assertSame($package['version'], (string)$this->info->version);
	}

	public function testValidatesAgainstTheAppStoreSchema(): void {
		$document = new DOMDocument();
		$document->load(self::REPOSITORY . 'appinfo/info.xml');
		$this->assertTrue($document->schemaValidate(self::REPOSITORY . 'tests/fixtures/appstore/info.xsd'));
	}

	public function testIsListedUnderMultimedia(): void {
		$this->assertSame(['multimedia'], array_map('strval', $this->nodes('/info/category')));
	}

	public function testDocumentationLinksPointToFilesOnMain(): void {
		foreach (['user', 'admin', 'developer'] as $audience) {
			$url = (string)$this->node('/info/documentation/' . $audience);
			$this->assertStringStartsWith(self::DOCS_URL, $url, $audience);
			$this->assertFileExists(self::REPOSITORY . substr($url, strlen(self::DOCS_URL)), $audience);
		}
	}

	public function testShowsScreenshotsFromTheAssetsRepository(): void {
		$screenshots = $this->nodes('/info/screenshot');
		$this->assertGreaterThanOrEqual(2, count($screenshots));
		foreach ($screenshots as $screenshot) {
			$this->assertMatchesRegularExpression('#^' . preg_quote(self::SCREENSHOT_URL, '#') . '[a-z0-9/-]+\.png$#', (string)$screenshot);
		}
	}

	private function readRepositoryFile(string $path): string {
		return Fixture::read(self::REPOSITORY . $path);
	}
}
