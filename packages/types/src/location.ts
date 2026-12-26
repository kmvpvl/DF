import type {
    LocationOpeningHours,
    LocationStatus,
    LocationWeekday,
} from './company.js';

export interface LocationSchedule {
    timezone: string;
    openingHours?: LocationOpeningHours | null;
    isManuallyPaused?: boolean;
    pausedUntil?: string | Date | null;
    openingBufferMinutes?: number;
    closingCutoffMinutes?: number;
}

const WEEKDAYS: LocationWeekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function localParts(date: Date, timezone: string): {
    weekday: LocationWeekday;
    year: number;
    month: number;
    day: number;
    hour: number;
    minute: number;
} {
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: timezone,
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    }).formatToParts(date);
    const values = Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, part.value]));
    const weekdayIndex = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(values.weekday);
    return {
        weekday: WEEKDAYS[weekdayIndex] ?? 'mon',
        year: Number(values.year),
        month: Number(values.month),
        day: Number(values.day),
        hour: Number(values.hour),
        minute: Number(values.minute),
    };
}

function parseTime(time: string): { hour: number; minute: number } | null {
    const match = /^(\d{2}):(\d{2})$/.exec(time);
    if (!match) return null;
    return { hour: Number(match[1]), minute: Number(match[2]) };
}

function zonedDate(dateParts: { year: number; month: number; day: number; hour: number; minute: number }, timezone: string): Date {
    const utcGuess = Date.UTC(dateParts.year, dateParts.month - 1, dateParts.day, dateParts.hour, dateParts.minute);
    let candidate = new Date(utcGuess);
    for (let attempt = 0; attempt < 3; attempt += 1) {
        const parts = localParts(candidate, timezone);
        const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
        const wanted = utcGuess;
        const delta = wanted - asUtc;
        candidate = new Date(candidate.getTime() + delta);
        if (delta === 0) break;
    }
    return candidate;
}

export function getNextLocationOpening(location: LocationSchedule, from: Date = new Date(), includeBuffer = false): Date | null {
    if (!location.openingHours) return null;
    const timezone = location.timezone || 'Europe/Belgrade';
    const start = localParts(from, timezone);
    const bufferMinutes = includeBuffer ? (location.openingBufferMinutes ?? 45) : 0;
    for (let offset = 0; offset < 8; offset += 1) {
        const dayDate = new Date(Date.UTC(start.year, start.month - 1, start.day + offset, 12));
        const dayParts = localParts(dayDate, timezone);
        const day = location.openingHours[dayParts.weekday];
        if (!day?.isOpen) continue;
        const time = parseTime(day.openTime);
        if (!time) continue;
        const opening = zonedDate({
            year: dayParts.year,
            month: dayParts.month,
            day: dayParts.day,
            ...time,
        }, timezone);
        const accepting = new Date(opening.getTime() + bufferMinutes * 60 * 1000);
        if (accepting.getTime() >= from.getTime()) return accepting;
    }
    return null;
}

export function getLocationStatus(location: LocationSchedule, now: Date = new Date(), includeBuffer = true): LocationStatus {
    const timezone = location.timezone || 'Europe/Belgrade';
    const local = localParts(now, timezone);
    const pausedUntil = location.pausedUntil ? new Date(location.pausedUntil) : null;
    if (location.isManuallyPaused && (!pausedUntil || pausedUntil.getTime() > now.getTime())) {
        const opensAt = pausedUntil
            ? new Date(pausedUntil.getTime() + (includeBuffer ? (location.openingBufferMinutes ?? 45) : 0) * 60 * 1000)
            : getNextLocationOpening(location, now, includeBuffer);
        return { isOpen: false, opensAt, closesAt: null };
    }

    const day = location.openingHours?.[local.weekday];
    if (!day?.isOpen) {
        return { isOpen: false, opensAt: getNextLocationOpening(location, now, includeBuffer), closesAt: null };
    }
    const openTime = parseTime(day.openTime);
    const closeTime = parseTime(day.closeTime);
    if (!openTime || !closeTime) {
        return { isOpen: false, opensAt: getNextLocationOpening(location, now, includeBuffer), closesAt: null };
    }
    const open = zonedDate({ year: local.year, month: local.month, day: local.day, ...openTime }, timezone);
    let close = zonedDate({ year: local.year, month: local.month, day: local.day, ...closeTime }, timezone);
    if (close.getTime() <= open.getTime()) {
        close = new Date(close.getTime() + 24 * 60 * 60 * 1000);
    }
    const bufferUntil = new Date(open.getTime() + (location.openingBufferMinutes ?? 45) * 60 * 1000);
    const cutoff = new Date(close.getTime() - (location.closingCutoffMinutes ?? 30) * 60 * 1000);

    if (now.getTime() < open.getTime() || now.getTime() < bufferUntil.getTime() ||
        now.getTime() >= cutoff.getTime()) {
        return { isOpen: false, opensAt: getNextLocationOpening(location, now, includeBuffer), closesAt: close };
    }
    return { isOpen: true, opensAt: open, closesAt: close };
}

export function normalizeLocationDeliveryTime(location: LocationSchedule, candidate: Date, _now: Date = new Date()): Date {
    const status = getLocationStatus(location, candidate, true);
    if (status.isOpen) return candidate;
    return status.opensAt ?? candidate;
}
