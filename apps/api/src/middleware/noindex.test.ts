import { describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'
import { noindexHeader } from './noindex.js'

function fakeRes() {
  const headers = new Map<string, string>()
  const res = {
    setHeader: (name: string, value: string) => {
      headers.set(name.toLowerCase(), value)
      return res
    },
  } as unknown as Response
  return { res, headers }
}

describe('noindexHeader (SEO-16)', () => {
  it('define X-Robots-Tag: noindex e chama next() sem alterar o corpo', () => {
    const { res, headers } = fakeRes()
    const next = vi.fn()

    noindexHeader({} as Request, res, next)

    expect(headers.get('x-robots-tag')).toBe('noindex')
    expect(next).toHaveBeenCalledTimes(1)
    expect(next).toHaveBeenCalledWith()
  })

  it('não toca em CORS nem define Content-Type próprio', () => {
    const { res, headers } = fakeRes()
    noindexHeader({} as Request, res, vi.fn())

    expect([...headers.keys()]).toEqual(['x-robots-tag'])
  })
})
