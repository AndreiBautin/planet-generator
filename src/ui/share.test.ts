import { afterEach, expect, it, vi } from 'vitest'

import { shareLink } from './share'

afterEach(() => vi.unstubAllGlobals())

it('copies the exact planet link without opening an available system share picker', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  const share = vi.fn()
  vi.stubGlobal('navigator', { clipboard: { writeText }, share })
  const url = 'http://127.0.0.1:5185/?seed=wmfc5fy&shot=g,25,20,60,4,13,-8'
  expect(await shareLink(url)).toBe('Link copied')
  expect(writeText).toHaveBeenCalledExactlyOnceWith(url)
  expect(share).not.toHaveBeenCalled()
})

it('gives a usable fallback when clipboard access is refused', async () => {
  const share = vi.fn()
  vi.stubGlobal('navigator', {
    clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    share,
  })
  expect(await shareLink('http://127.0.0.1:5185/?seed=wmfc5fy')).toBe(
    'Copy the link from the address bar',
  )
  expect(share).not.toHaveBeenCalled()
})

it('handles a browser with no clipboard API without launching native Share', async () => {
  const share = vi.fn()
  vi.stubGlobal('navigator', { share })
  expect(await shareLink('http://127.0.0.1:5185/')).toBe('Copy the link from the address bar')
  expect(share).not.toHaveBeenCalled()
})
