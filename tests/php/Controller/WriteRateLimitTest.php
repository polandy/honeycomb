<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\UserRateLimit;
use PHPUnit\Framework\TestCase;
use ReflectionClass;
use ReflectionMethod;

final class WriteRateLimitTest extends TestCase {
	/** The routes that are not `GET` but only read, each `Controller::method`. */
	private const array READING = [
		'CopyController::plan',
		'DownloadController::check',
		'DownloadController::download',
		'EmbeddedXmpController::lookup',
		'FlagController::lookup',
		'ImageController::warm',
		'ImmichCopyController::check',
		'ImmichCopyController::facts',
		'ImmichController::assets',
		'ImmichController::counts',
		'ImmichController::writeCheck',
		'MoveController::targets',
		'SelectionFolderPhotosController::open',
		'SeriesController::lookup',
		'SidecarController::lookup',
		'XmpCacheController::lookup',
	];

	/** @return array<string, ReflectionMethod> every routed method that is not `GET`, by `Controller::method` */
	private static function changingRoutes(): array {
		$routes = [];
		foreach (new \FilesystemIterator(__DIR__ . '/../../../lib/Controller') as $file) {
			$name = $file instanceof \SplFileInfo ? 'OCA\\Honeycomb\\Controller\\' . $file->getBasename('.php') : '';
			if (!str_ends_with($name, 'Controller') || !class_exists($name)) {
				continue;
			}
			$class = new ReflectionClass($name);
			foreach ($class->getMethods(ReflectionMethod::IS_PUBLIC) as $method) {
				$verbs = array_map(static fn ($attribute): mixed => $attribute->getArguments()['verb'] ?? 'GET', $method->getAttributes(FrontpageRoute::class));
				$route = $class->getShortName() . '::' . $method->getName();
				if (array_diff($verbs, ['GET']) !== [] && !in_array($route, self::READING, true)) {
					$routes[$route] = $method;
				}
			}
		}
		ksort($routes);
		return $routes;
	}

	// spec: APP-001.9, FOLDERS-006.8
	public function testLimitsEveryWritingRouteToSixHundredRequestsAMinutePerUser(): void {
		$limits = array_map(static fn (ReflectionMethod $method): array => array_map(static fn ($limit): array => $limit->getArguments(), $method->getAttributes(UserRateLimit::class)), self::changingRoutes());

		$this->assertSame([
			'CleanupController::cleanup' => [['limit' => 600, 'period' => 60]],
			'ClientErrorController::report' => [['limit' => 10, 'period' => 60]],
			'CopyController::start' => [['limit' => 600, 'period' => 60]],
			'CopyController::stop' => [['limit' => 600, 'period' => 60]],
			'CopyController::undo' => [['limit' => 600, 'period' => 60]],
			'DuplicateCleanupsController::restore' => [['limit' => 600, 'period' => 60]],
			'DuplicateCleanupsController::trashFolder' => [['limit' => 600, 'period' => 60]],
			'DuplicateFolderKindsController::put' => [['limit' => 600, 'period' => 60]],
			'DuplicatePairRuleController::put' => [['limit' => 600, 'period' => 60]],
			'DuplicateRunController::start' => [['limit' => 600, 'period' => 60]],
			'DuplicateRunController::stop' => [['limit' => 600, 'period' => 60]],
			'DuplicatesController::dismiss' => [['limit' => 600, 'period' => 60]],
			'DuplicatesController::trash' => [['limit' => 600, 'period' => 60]],
			'ExportController::create' => [['limit' => 600, 'period' => 60]],
			'FlagController::save' => [['limit' => 600, 'period' => 60]],
			'FlagController::sidecarEtags' => [['limit' => 600, 'period' => 60]],
			'FlagController::takeOver' => [['limit' => 600, 'period' => 60]],
			'FolderController::create' => [['limit' => 600, 'period' => 60]],
			'FolderTrashController::restore' => [['limit' => 600, 'period' => 60]],
			'FolderTrashController::trash' => [['limit' => 600, 'period' => 60]],
			'HashRunController::queue' => [['limit' => 600, 'period' => 60]],
			'ImmichController::albumDone' => [['limit' => 600, 'period' => 60]],
			'ImmichController::albumReopen' => [['limit' => 600, 'period' => 60]],
			'ImmichController::decisions' => [['limit' => 600, 'period' => 60]],
			'ImmichController::write' => [['limit' => 600, 'period' => 60]],
			'ImmichCopyController::copyPicture' => [['limit' => 600, 'period' => 60]],
			'ImmichCopyController::remove' => [['limit' => 600, 'period' => 60]],
			'ImmichCopyController::restore' => [['limit' => 600, 'period' => 60]],
			'LibraryController::keepRaws' => [['limit' => 600, 'period' => 60]],
			'LibraryController::markAllDone' => [['limit' => 600, 'period' => 60]],
			'LibraryController::markDone' => [['limit' => 600, 'period' => 60]],
			'LibraryController::reopen' => [['limit' => 600, 'period' => 60]],
			'LibraryController::reopenAll' => [['limit' => 600, 'period' => 60]],
			'LibraryController::scan' => [['limit' => 600, 'period' => 60]],
			'MoveController::move' => [['limit' => 600, 'period' => 60]],
			'OrphanedSidecarController::dismiss' => [['limit' => 600, 'period' => 60]],
			'OrphanedSidecarController::run' => [['limit' => 600, 'period' => 60]],
			'OrphanedSidecarController::start' => [['limit' => 600, 'period' => 60]],
			'OrphanedSidecarController::stop' => [['limit' => 600, 'period' => 60]],
			'PositionController::save' => [['limit' => 600, 'period' => 60]],
			'QualityController::save' => [['limit' => 300, 'period' => 60]],
			'RejectsRunController::dismiss' => [['limit' => 600, 'period' => 60]],
			'RejectsRunController::permanent' => [['limit' => 600, 'period' => 60]],
			'RejectsRunController::retry' => [['limit' => 600, 'period' => 60]],
			'RejectsRunController::start' => [['limit' => 600, 'period' => 60]],
			'RejectsRunController::step' => [['limit' => 600, 'period' => 60]],
			'RejectsRunController::stop' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::dismiss' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::pause' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::remove' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::resume' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::retry' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::run' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::start' => [['limit' => 600, 'period' => 60]],
			'SelectionFolderTagsController::stop' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::dismissRun' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::pause' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::resume' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::run' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::setFolder' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::setPair' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::start' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::stop' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::trash' => [['limit' => 600, 'period' => 60]],
			'SelectionFoldersController::trashFolder' => [['limit' => 600, 'period' => 60]],
			'SeriesController::save' => [['limit' => 600, 'period' => 60]],
			'SettingsController::save' => [['limit' => 600, 'period' => 60]],
			'SettingsController::saveList' => [['limit' => 600, 'period' => 60]],
			'SidecarController::save' => [['limit' => 600, 'period' => 60]],
			'TrashController::trash' => [['limit' => 600, 'period' => 60]],
			'TrashRestoreController::restore' => [['limit' => 600, 'period' => 60]],
			'ViewStateController::save' => [['limit' => 600, 'period' => 60]],
			'VisualHashController::save' => [['limit' => 300, 'period' => 60]],
			'XmpCacheController::clear' => [['limit' => 600, 'period' => 60]],
			'XmpCacheController::save' => [['limit' => 600, 'period' => 60]],
		], $limits);
	}
}
