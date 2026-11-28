import { describe, expect, it } from 'vitest'

import { parseConfig } from './config'

describe('configuration', () => {
  it('uses only the declared public Worker override and otherwise stays same-origin', () => {
    expect(parseConfig({}, false).config.survivalApi).toBe('')
    for (const url of [
      'https://terra.andreibautin94.chatgpt.site',
      'https://terra.andreibautin94.chatgpt.site/',
    ])
      expect(parseConfig({ VITE_TERRA_API_BASE: url }, false).config.survivalApi).toBe(
        'https://terra.andreibautin94.chatgpt.site/',
      )
    for (const value of ['https://elsewhere.test/', 42, 'javascript:bad']) {
      const result = parseConfig({ VITE_TERRA_API_BASE: value }, false)
      expect(result.config.survivalApi).toBe('')
      expect(result.warnings).toHaveLength(1)
    }
  })
  it('defaults to warn in a build and debug in development', () => {
    expect(parseConfig({}, false).config.logLevel).toBe('warn')
    expect(parseConfig({}, true).config.logLevel).toBe('debug')
  })

  it('takes a known level', () => {
    expect(parseConfig({ VITE_LOG_LEVEL: 'error' }, false)).toEqual({
      config: {
        logLevel: 'error',
        serviceWorker: true,
        assetBase: '/',
        developer: false,
        build: 'dev',
        survivalApi: '',
      },
      warnings: [],
    })
  })

  it('turns the developer tools on only in development, never from a variable', () => {
    const hopeful = { DEV: true, VITE_DEVELOPER: 'true', MODE: 'development', developer: true }
    expect(parseConfig(hopeful, false).config.developer).toBe(false)
    expect(parseConfig({}, true).config.developer).toBe(true)
  })

  it('registers the service worker in a build and never in development', () => {
    expect(parseConfig({}, false).config.serviceWorker).toBe(true)
    expect(parseConfig({}, true).config.serviceWorker).toBe(false)
  })

  it('takes the asset base from the build, with its trailing slash, and falls back to the root', () => {
    expect(parseConfig({ BASE_URL: '/planet-generator/' }, false).config.assetBase).toBe(
      '/planet-generator/',
    )
    expect(parseConfig({ BASE_URL: '/planet-generator' }, false).config.assetBase).toBe(
      '/planet-generator/',
    )
    expect(parseConfig({ BASE_URL: 'nonsense' }, false).config.assetBase).toBe('/')
    expect(parseConfig({}, false).config.assetBase).toBe('/')
  })

  /* A typo must never silently enable debug logging in a build. */
  it('falls back with a warning on a value it does not know', () => {
    const result = parseConfig({ VITE_LOG_LEVEL: 'verbose' }, false)
    expect(result.config.logLevel).toBe('warn')
    expect(result.warnings).toHaveLength(1)
  })

  it('shows the commit a build was made from, short, and never anything else', () => {
    expect(parseConfig({ VITE_BUILD: '07d421a9f3c2' }, false).config.build).toBe('07d421a')
    expect(parseConfig({ VITE_BUILD: '<script>' }, false).config.build).toBe('dev')
    expect(parseConfig({}, false).config.build).toBe('dev')
  })
})
