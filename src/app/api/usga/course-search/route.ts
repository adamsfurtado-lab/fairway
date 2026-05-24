import { NextRequest, NextResponse } from 'next/server'

// WARNING: unofficial endpoint
const USGA_URL = 'https://ncrdb.usga.org/courseTeeSearch/Search'

const TTL_MS = 60 * 60 * 1000 // 1 hour

const FALLBACK_ERROR = 'Course search unavailable — enter manually'

interface CacheEntry {
  value: CourseSearchResponse
  expiresAt: number
}

interface Course {
  name: string
  rating: number
  slope: number
  par: number
  city: string
  state: string
}

interface CourseSearchResponse {
  courses: Course[]
  error?: string
}

interface UsgaApiCourse {
  CourseName?: string
  name?: string
  CourseRating?: number
  rating?: number
  SlopeRating?: number
  slope?: number
  Par?: number
  par?: number
  City?: string
  city?: string
  State?: string
  state?: string
}

const cache = new Map<string, CacheEntry>()

function getCached(key: string): CourseSearchResponse | null {
  const entry = cache.get(key)
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    cache.delete(key)
    return null
  }
  return entry.value
}

function setCached(key: string, value: CourseSearchResponse): void {
  cache.set(key, { value, expiresAt: Date.now() + TTL_MS })
}

function parseCourse(raw: UsgaApiCourse): Course | null {
  const name = raw.CourseName ?? raw.name ?? ''
  const rating = raw.CourseRating ?? raw.rating ?? 0
  const slope = raw.SlopeRating ?? raw.slope ?? 0
  const par = raw.Par ?? raw.par ?? 0
  const city = raw.City ?? raw.city ?? ''
  const state = raw.State ?? raw.state ?? ''
  if (!name) return null
  return { name, rating, slope, par, city, state }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim()

  if (q.length < 3) {
    return NextResponse.json({ courses: [], error: 'Query too short' })
  }

  const cacheKey = q.toLowerCase()
  const cached = getCached(cacheKey)
  if (cached) return NextResponse.json(cached)

  let rawCourses: UsgaApiCourse[]
  try {
    const url = new URL(USGA_URL)
    url.searchParams.set('CourseName', q)
    url.searchParams.set('City', '')
    url.searchParams.set('State', '')
    url.searchParams.set('ZipCode', '')
    url.searchParams.set('CountryCode', 'USA')
    url.searchParams.set('AssociationID', '')
    url.searchParams.set('page', '1')
    url.searchParams.set('per_page', '20')

    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Accept: 'application/json',
        Referer: 'https://ncrdb.usga.org/',
      },
    })
    const body: unknown = await res.json()
    rawCourses = Array.isArray(body) ? (body as UsgaApiCourse[]) : []
  } catch {
    const result: CourseSearchResponse = { courses: [], error: FALLBACK_ERROR }
    return NextResponse.json(result)
  }

  const courses = rawCourses.map(parseCourse).filter((c): c is Course => c !== null)

  if (courses.length === 0) {
    const result: CourseSearchResponse = { courses: [], error: FALLBACK_ERROR }
    setCached(cacheKey, result)
    return NextResponse.json(result)
  }

  const result: CourseSearchResponse = { courses }
  setCached(cacheKey, result)
  return NextResponse.json(result)
}
