// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PhotoLoupeProps } from './photo-loupe-props.ts'

import { useEndShown } from './use-end-shown.ts'

/** The loupe's paging and its end card; `show` asks the screen for the picture at an index. */
export function useLoupePaging(props: Readonly<Pick<PhotoLoupeProps, 'index' | 'pictures' | 'folderEnd' | 'results'>>, show: (index: number) => void) {
	const endShown = useEndShown(() => props.index, () => props.folderEnd?.folder, () => props.pictures)

	/** Shows the picture at `index` if there is one. */
	function go(index: number) {
		endShown.value = false
		if (index >= 0 && index < props.pictures.length && index !== props.index) {
			show(index)
		}
	}

	/** Pages forward; past the last photo shows the end card, which only its buttons act on (BROWSE-003.2, SEARCH-003.16). */
	function forward() {
		if (props.index < props.pictures.length - 1 || (props.folderEnd === null && props.results === null)) {
			go(props.index + 1)
		} else {
			endShown.value = true
		}
	}

	return { endShown, go, forward }
}
