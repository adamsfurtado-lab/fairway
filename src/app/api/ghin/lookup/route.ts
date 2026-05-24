import { NextRequest, NextResponse } from 'next/server'

// WARNING: unofficial endpoint, may break
const GHIN_URL = 'https://api2.ghin.com/api/v1/golfers/search'

const TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

interface CacheEntry {
  value: GhinSuccessResult | GhinErrorResult
  expiresAt: number
}

interface GhinSuccessResult {
  index: number
  last_updated: string
  source: 'ghin'
}

interface GhinErrorResult {
  error: string
  fallback: 'manual'
}

interface GhinApiResponse {
  golfers: Array<{
    handicap_index: number
    last_revision_date: string
  }>
}

const cache = new Map<string, CacheEntry>()

function getCached(key: string): GhinSuccessResult | GhinErrorResult | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function setCached(key: string, value: GhinSuccessResult | GhinErrorResult): void {
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS })
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ghin = request.nextUrl.searchParams.get('ghin') ?? ''

  if (!/^\d{5,8}$/.test(ghin)) {
    return NextResponse.json({ error: 'Invalid GHIN number', fallback: 'manual' })
  }

  const cached = getCached(ghin)
  if (cached) return NextResponse.json(cached)

  let data: GhinApiResponse
  try {
    const url = new URL(GHIN_URL)
    url.searchParams.set('per_page', '1')
    url.searchParams.set('source', 'golfer_lookup')
    url.searchParams.set('golfer_id', ghin)
    url.searchParams.set('include_inactive_associations', 'false')
    url.searchParams.set('status', 'Active')

    const res = await fetch(url.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    })
    data = (await res.json()) as GhinApiResponse
  } catch {
    const result: GhinErrorResult = { error: 'GHIN service unavailable', fallback: 'manual' }
    return NextResponse.json(result)
  }

  const golfer = data.golfers?.[0]
  if (!golfer) {
    const result: GhinErrorResult = { error: 'GHIN not found', fallback: 'manual' }
    setCached(ghin, result)
    return NextResponse.json(result)
  }

  const result: GhinSuccessResult = {
    index: golfer.handicap_index,
    last_updated: golfer.last_revision_date,
    source: 'ghin',
  }
  setCached(ghin, result)
  return NextResponse.json(result)
}
