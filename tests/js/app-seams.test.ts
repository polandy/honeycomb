// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { APP_SEAMS } from '../../src/app/app-seams.ts'

afterEach(() => {
	document.body.replaceChildren()
	vi.useRealTimers()
})

describe('APP_SEAMS', () => {
	it('groups each server call under the seam its feature takes', () => {
		expect(Object.keys(APP_SEAMS.flags())).toEqual(['save', 'lookup', 'takeOver', 'saveSidecarEtags'])
		expect(Object.keys(APP_SEAMS.viewState())).toEqual(['loadViewState', 'saveViewState'])
		expect(Object.keys(APP_SEAMS.positions())).toEqual(['loadPositions', 'savePosition'])
		expect(Object.keys(APP_SEAMS.library())).toEqual(['listLibraryFolders', 'checkLibraryRoot', 'scanLibrary', 'markFolderDone', 'reopenFolder', 'markFoldersDone', 'reopenFolders'])
		expect(Object.keys(APP_SEAMS.sidecars())).toEqual(['lookupSidecars', 'lookupEmbeddedXmp', 'saveSidecars', 'lookupXmpCache', 'saveXmpCache', 'now'])
		expect(Object.keys(APP_SEAMS.move())).toEqual(['probeTargets', 'movePictures'])
		expect(Object.keys(APP_SEAMS.copy())).toEqual(['probe', 'start', 'list', 'get', 'stop', 'undo'])
		expect(Object.keys(APP_SEAMS.tags())).toEqual(['loadTagList'])
		expect(Object.keys(APP_SEAMS.immich())).toEqual(['listConnections', 'status'])
		expect(Object.keys(APP_SEAMS.immichCull())).toEqual(['assets', 'counts', 'saveDecisions', 'imageUrl'])
		expect(Object.keys(APP_SEAMS.immichAlbums())).toEqual(['albums', 'summary', 'done', 'reopen', 'tally'])
		expect(Object.keys(APP_SEAMS.immichPositions())).toEqual(['loadPositions', 'savePosition'])
		expect(Object.keys(APP_SEAMS.immichWrite())).toEqual(['candidates', 'check', 'write', 'imageUrl'])
	})

	// spec: DUPLICATES-006.5
	it('hands the Duplicates page the run calls, the folder pairs, the pair rule and the cleanup calls', () => {
		const duplicates = APP_SEAMS.duplicates()

		expect(Object.keys(duplicates)).toEqual(['groups', 'run', 'start', 'stop', 'dismiss', 'folderPairs', 'pairRule', 'cleanup', 'recentCleanups'])
		expect(Object.keys(duplicates.folderPairs!)).toEqual(['pairs'])
		expect(Object.keys(duplicates.pairRule!)).toEqual(['save', 'preview'])
		expect(Object.keys(duplicates.cleanup!)).toEqual(['merge', 'trash', 'restore', 'emptyFolders', 'trashFolder'])
		expect(Object.keys(duplicates.recentCleanups!)).toEqual(['list', 'restore'])
		expect(Object.keys(duplicates.cleanup!.merge)).toEqual(['lookupSidecars', 'lookupEmbeddedXmp', 'saveSidecars', 'saveFlags', 'now'])
	})

	it('reads the browser: its address, storage and clocks', () => {
		expect(Object.keys(APP_SEAMS.location())).toEqual(['read', 'write', 'push', 'entry', 'back'])
		expect(APP_SEAMS.storage()).toBe(window.localStorage)
		expect(APP_SEAMS.clock()).toBeGreaterThanOrEqual(0)
		vi.useFakeTimers()
		vi.setSystemTime(new Date('2026-11-24T12:00:00Z'))
		expect(APP_SEAMS.now()).toBe(Date.parse('2026-11-24T12:00:00Z') / 1000)
	})

	// spec: SETTINGS-001.27
	it('takes the admin flag from the element the server renders', () => {
		expect(APP_SEAMS.admin()).toBe(false)

		const root = document.createElement('div')
		root.id = 'honeycomb'
		root.dataset.admin = 'true'
		document.body.append(root)
		expect(APP_SEAMS.admin()).toBe(true)
	})
	// spec: DELETE-002.37, APP-001.29
	it('takes the protected originals switch from the element the server renders, off when missing', () => {
		const root = document.createElement('div')
		root.id = 'honeycomb'
		document.body.append(root)
		expect(APP_SEAMS.originalsProtected()).toBe(false)

		root.dataset.protectOriginals = 'true'
		expect(APP_SEAMS.originalsProtected()).toBe(true)
		root.dataset.protectOriginals = 'false'
		expect(APP_SEAMS.originalsProtected()).toBe(false)
	})

	// spec: DELETE-002.39
	it('takes the permanent deletion switch from the element the server renders, on when missing', () => {
		const root = document.createElement('div')
		root.id = 'honeycomb'
		document.body.append(root)
		expect(APP_SEAMS.permanentDelete()).toBe(true)

		root.dataset.permanentDelete = 'false'
		expect(APP_SEAMS.permanentDelete()).toBe(false)
		root.dataset.permanentDelete = 'true'
		expect(APP_SEAMS.permanentDelete()).toBe(true)
	})
})
