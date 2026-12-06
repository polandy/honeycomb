<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCP\Files\Search\ISearchComparison;

/** One condition of a folder search; the OCP has the interface only (ADR 0038). */
final class SearchComparison implements ISearchComparison {
	private const string FILE_ID = 'fileid';
	private const string NAME = 'name';

	/** @var array<string, mixed> */
	private array $hints = [];

	/** @param string|list<int> $value */
	private function __construct(
		private readonly string $type,
		private readonly string $field,
		private readonly string|array $value,
	) {
	}

	/**
	 * `fileid IN (...)`.
	 * @param list<int> $fileIds
	 */
	public static function fileIdIn(array $fileIds): self {
		return new self(self::COMPARE_IN, self::FILE_ID, $fileIds);
	}

	/** `name LIKE $pattern`, `%` matching any run of characters. */
	public static function nameLike(string $pattern): self {
		return new self(self::COMPARE_LIKE, self::NAME, $pattern);
	}

	#[\Override]
	public function getType(): string {
		return $this->type;
	}

	#[\Override]
	public function getField(): string {
		return $this->field;
	}

	#[\Override]
	public function getExtra(): string {
		return '';
	}

	/** @return string|list<int> */
	#[\Override]
	public function getValue(): string|array {
		return $this->value;
	}

	#[\Override]
	public function getQueryHint(string $name, mixed $default): mixed {
		return $this->hints[$name] ?? $default;
	}

	#[\Override]
	public function setQueryHint(string $name, mixed $value): void {
		$this->hints[$name] = $value;
	}
}
