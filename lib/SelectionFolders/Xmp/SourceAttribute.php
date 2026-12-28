<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** An attribute where it stands in the text, its value as written. */
final readonly class SourceAttribute {
	/**
	 * @param int $start where the white space before the name starts
	 * @param int $end just after the closing quote
	 */
	public function __construct(
		public string $name,
		public string $value,
		public string $quote,
		public int $start,
		public int $valueStart,
		public int $valueEnd,
		public int $end,
	) {
	}

	/** The prefix it declares, '' for the default namespace, null for an attribute that declares none. */
	public function declares(): ?string {
		return match (true) {
			$this->name === 'xmlns' => '',
			str_starts_with($this->name, 'xmlns:') => substr($this->name, strlen('xmlns:')),
			default => null,
		};
	}

	/** Whether it is a property of a description, not a declaration, `rdf:` or `xml:` attribute. */
	public function isProperty(): bool {
		return !in_array(SourceElement::prefixOf($this->name), ['', 'xmlns', 'rdf', 'xml'], true);
	}
}
