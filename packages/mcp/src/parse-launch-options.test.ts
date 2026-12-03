import { describe, expect, it } from 'vitest'
import { parseLaunchOptions } from './parse-launch-options'

describe('parseLaunchOptions', () => {
  it('serves stdio by default, with HTTP defaults on loopback', () => {
    expect(parseLaunchOptions([])).toEqual({
      http: false,
      host: '127.0.0.1',
      port: 3000,
      loopback: true,
    })
  })

  it('reads --http, --host and --port', () => {
    expect(parseLaunchOptions(['--http', '--host', '0.0.0.0', '--port', '8080'])).toEqual({
      http: true,
      host: '0.0.0.0',
      port: 8080,
      loopback: false,
    })
  })

  it('reads --allowed-hosts as a list of hostnames', () => {
    expect(parseLaunchOptions(['--allowed-hosts', 'mcp.example.com,[::1]']).allowedHosts).toEqual([
      'mcp.example.com',
      '[::1]',
    ])
  })

  it('refuses an allowed host with a port', () => {
    expect(() => parseLaunchOptions(['--allowed-hosts', 'mcp.example.com:443'])).toThrow(
      /allowed-hosts/,
    )
  })

  it.each([['0'], ['65536'], ['http']])('refuses the port %s', (port) => {
    expect(() => parseLaunchOptions(['--port', port])).toThrow(/^Invalid options:/)
  })

  it('refuses an unknown option', () => {
    expect(() => parseLaunchOptions(['--htp'])).toThrow(/--htp/)
  })
})
