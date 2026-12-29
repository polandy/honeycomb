<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileIds;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\WorkerLease;

/**
 * Reads the pictures of a delete-rejected run from a request and a run from its stored form (ADR 0108).
 * @psalm-import-type RunPicture from RejectsTrashRun
 */
final class RejectsTrashRunForm {
	/**
	 * The pictures of a start request: each with a positive id, its folder, its files' ids and ETags and its size; every file id once.
	 * @param array<array-key, mixed> $pictures
	 * @return non-empty-list<RunPicture>
	 * @throws InvalidRequestException for a malformed list; nothing is stored
	 */
	public static function pictures(array $pictures): array {
		if (!array_is_list($pictures) || $pictures === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'pictures must be a non-empty list');
		}
		if (count($pictures) > Limits::PICTURES) {
			throw InvalidRequestException::because(Reason::TooMany, 'At most ' . Limits::PICTURES . ' pictures');
		}
		try {
			$parsed = array_map(self::picture(...), $pictures);
		} catch (\UnexpectedValueException) {
			throw InvalidRequestException::because(Reason::BadValue, 'Each picture must have a positive id, a folder, a size, a non-empty list of files with a positive fileId and an etag, and, if any, keep a non-empty list of positive file ids, flag a flag without keep, subfolders two folder names');
		}
		FileIds::eachOnce(array_merge(...array_map(static fn (array $picture): array => [...array_column($picture['files'], 'fileId'), ...($picture['keep'] ?? [])], $parsed)));
		if (count(array_unique(array_column($parsed, 'id'))) !== count($parsed)) {
			throw InvalidRequestException::because(Reason::Duplicate, 'Each picture id may appear only once');
		}
		return $parsed;
	}

	/**
	 * The run from its stored form.
	 * @param array<array-key, mixed> $stored
	 * @param list<?string> $ends the ends a run may have
	 * @throws \UnexpectedValueException for anything that is no stored run
	 */
	public static function parse(array $stored, int $version, array $ends): RejectsTrashRun {
		/** @var mixed $pictures */
		$pictures = $stored['pictures'] ?? null;
		/** @var mixed $results */
		$results = $stored['results'] ?? null;
		/** @var mixed $end */
		$end = $stored['end'] ?? null;
		/** @var mixed $reason */
		$reason = $stored['reason'] ?? null;
		/** @var mixed $id */
		$id = $stored['id'] ?? null;
		/** @var mixed $stop */
		$stop = $stored['stop'] ?? null;
		/** @var mixed $tries */
		$tries = $stored['tries'] ?? null;
		if (($stored['version'] ?? null) !== $version || !is_string($id) || !is_array($pictures) || !is_array($results) || !is_bool($stop) || !is_int($tries)
			|| !in_array($end, $ends, true) || !($reason === null || is_string($reason))) {
			throw new \UnexpectedValueException('No stored delete-rejected run');
		}
		/** @var ?string $end */
		return new RejectsTrashRun($id, array_values(array_map(self::picture(...), $pictures)), self::results($results), self::ints($stored['queued'] ?? null), self::ints($stored['permanent'] ?? null), self::ints($stored['log'] ?? null), $stop, $end, $reason, WorkerLease::fromStored($stored['lease'] ?? null), $tries);
	}

	/**
	 * @return RunPicture
	 * @throws \UnexpectedValueException
	 */
	private static function picture(mixed $picture): array {
		$picture = is_array($picture) ? $picture : [];
		/** @var mixed $id */
		$id = $picture['id'] ?? null;
		/** @var mixed $folder */
		$folder = $picture['folder'] ?? null;
		/** @var mixed $bytes */
		$bytes = $picture['bytes'] ?? null;
		/** @var mixed $files */
		$files = $picture['files'] ?? null;
		if (!is_int($id) || $id < 1 || !is_string($folder) || !is_int($bytes) || $bytes < 0 || !is_array($files) || !array_is_list($files) || $files === []) {
			throw new \UnexpectedValueException('A picture lacks a field');
		}
		$parsed = [];
		/** @var mixed $file */
		foreach ($files as $file) {
			/** @var mixed $fileId */
			$fileId = is_array($file) ? $file['fileId'] ?? null : null;
			/** @var mixed $etag */
			$etag = is_array($file) ? $file['etag'] ?? null : null;
			if (!is_int($fileId) || $fileId < 1 || !is_string($etag) || $etag === '') {
				throw new \UnexpectedValueException('A file lacks a field');
			}
			$parsed[] = ['fileId' => $fileId, 'etag' => $etag];
		}
		$parsedPicture = ['id' => $id, 'folder' => $folder, 'files' => $parsed, 'bytes' => $bytes];
		$parsedPicture += self::subfolders($picture);
		if (array_key_exists('flag', $picture)) {
			return $parsedPicture + self::chosen($picture);
		}
		if (!array_key_exists('keep', $picture)) {
			return $parsedPicture;
		}
		/** @var mixed $keep */
		$keep = $picture['keep'];
		if (!is_array($keep) || !array_is_list($keep) || $keep === [] || array_filter($keep, static fn (mixed $fileId): bool => !is_int($fileId) || $fileId < 1) !== []) {
			throw new \UnexpectedValueException('keep must be a non-empty list of file ids');
		}
		/** @var list<int> $keep */
		return $parsedPicture + ['keep' => $keep];
	}

	/**
	 * The subfolder names of the pairing a RAW and its JPEG lie in, if any.
	 * @param array<array-key, mixed> $picture
	 * @return array{subfolders?: array{string, string}}
	 * @throws \UnexpectedValueException
	 */
	private static function subfolders(array $picture): array {
		if (!array_key_exists('subfolders', $picture)) {
			return [];
		}
		/** @var mixed $names */
		$names = $picture['subfolders'];
		try {
			$subfolders = is_array($names) && array_is_list($names) && count($names) === 2 ? PairingRules::fromRequest(null, null, $names[0], $names[1])->subfolders : null;
		} catch (InvalidRequestException) {
			$subfolders = null;
		}
		return $subfolders === null ? throw new \UnexpectedValueException('subfolders must be two folder names') : ['subfolders' => $subfolders];
	}

	/**
	 * What makes a picture a chosen one: the flag it showed, and the flags its rows had at the start, which only a stored run has (ADR 0138).
	 * @param array<array-key, mixed> $picture
	 * @return array{flag: string, rows: array<int, string>}
	 * @throws \UnexpectedValueException
	 */
	private static function chosen(array $picture): array {
		/** @var mixed $flag */
		$flag = $picture['flag'];
		/** @var mixed $rows */
		$rows = $picture['rows'] ?? [];
		if (array_key_exists('keep', $picture) || !is_string($flag) || Flag::tryFrom($flag) === null || !is_array($rows)) {
			throw new \UnexpectedValueException('A chosen picture has a flag and nothing to keep');
		}
		$parsed = [];
		/** @var mixed $row */
		foreach ($rows as $fileId => $row) {
			if (!is_int($fileId) || !is_string($row) || Flag::tryFrom($row) === null) {
				throw new \UnexpectedValueException('A stored row is no flag');
			}
			$parsed[$fileId] = $row;
		}
		return ['flag' => $flag, 'rows' => $parsed];
	}

	/**
	 * @param array<array-key, mixed> $results
	 * @return array<int, array<int, string>>
	 */
	private static function results(array $results): array {
		$parsed = [];
		/** @var mixed $files */
		foreach ($results as $id => $files) {
			if (!is_int($id) || !is_array($files)) {
				throw new \UnexpectedValueException('A stored answer is no picture');
			}
			/** @var mixed $result */
			foreach ($files as $fileId => $result) {
				if (!is_int($fileId) || !is_string($result) || TrashResult::tryFrom($result) === null) {
					throw new \UnexpectedValueException('A stored answer is no trash result');
				}
				$parsed[$id][$fileId] = $result;
			}
		}
		return $parsed;
	}

	/** @return list<int> */
	private static function ints(mixed $values): array {
		if (!is_array($values) || !array_is_list($values)) {
			throw new \UnexpectedValueException('A stored list is no list');
		}
		/** @var mixed $value */
		foreach ($values as $value) {
			if (!is_int($value)) {
				throw new \UnexpectedValueException('A stored list holds no id');
			}
		}
		/** @var list<int> $values */
		return $values;
	}
}
