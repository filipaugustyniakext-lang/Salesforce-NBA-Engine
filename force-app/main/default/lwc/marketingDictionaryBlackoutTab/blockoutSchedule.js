const DAY_MS = 86400000;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
];

/** ISO date (YYYY-MM-DD) to a whole-day number, independent of time zones and DST. */
export function toDayNumber(iso) {
    if (!iso) return null;
    const [year, month, day] = String(iso).slice(0, 10).split('-').map(Number);
    if (!year || !month || !day) return null;
    return Math.round(Date.UTC(year, month - 1, day) / DAY_MS);
}

export function dayNumberOf(year, monthIndex, day) {
    return Math.round(Date.UTC(year, monthIndex, day) / DAY_MS);
}

export function partsOf(dayNumber) {
    const date = new Date(dayNumber * DAY_MS);
    return {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth(),
        day: date.getUTCDate(),
        weekday: date.getUTCDay()
    };
}

export function toIso(dayNumber) {
    return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

export function todayNumber(now = new Date()) {
    return dayNumberOf(now.getFullYear(), now.getMonth(), now.getDate());
}

export function daysInMonth(year, monthIndex) {
    return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function scheduleFrequencyOf(rec) {
    if (!rec?.Is_Recurring_Annually__c) return 'One-Time';
    return rec.Schedule_Frequency__c || 'Monthly';
}

/** Returns a predicate telling whether the blockout occurs on a given day number. */
export function occurrenceMatcher(rec) {
    const start = toDayNumber(rec?.Blackout_Date__c);
    if (start === null) return () => false;
    const endValue = toDayNumber(rec.Blackout_End_Date__c);

    if (!rec.Is_Recurring_Annually__c) {
        const end = endValue !== null && endValue >= start ? endValue : start;
        return (day) => day >= start && day <= end;
    }

    const legacy = !rec.Schedule_Frequency__c;
    const frequency = scheduleFrequencyOf(rec);
    const interval = Math.max(1, Math.floor(Number(rec.Schedule_Interval__c) || (legacy ? 12 : 1)));
    const hasEnd = endValue !== null && (rec.Schedule_End_Type__c === 'OnDate' || legacy);
    const end = hasEnd ? endValue : Infinity;
    const startParts = partsOf(start);

    const selected = new Set(
        String(rec.Schedule_Days_Of_Week__c || '')
            .split(';')
            .map((d) => WEEKDAYS.indexOf(d.trim()))
            .filter((i) => i >= 0)
    );

    if (frequency === 'Monthly') {
        const lastDay = rec.Schedule_Monthly_Mode__c === 'LastDay';
        const monthDay = Number(rec.Schedule_Month_Day__c) || startParts.day;
        const startMonth = startParts.year * 12 + startParts.month;
        return (day) => {
            if (day < start || day > end) return false;
            const p = partsOf(day);
            if ((p.year * 12 + p.month - startMonth) % interval !== 0) return false;
            const length = daysInMonth(p.year, p.month);
            // Days past the end of a short month fall on that month's last day.
            return p.day === (lastDay ? length : Math.min(monthDay, length));
        };
    }

    if (frequency === 'Weekly') {
        if (!selected.size) selected.add(startParts.weekday);
        const startWeek = start - startParts.weekday;
        return (day) => {
            if (day < start || day > end) return false;
            const weekday = partsOf(day).weekday;
            const week = (day - weekday - startWeek) / 7;
            return week % interval === 0 && selected.has(weekday);
        };
    }

    return (day) => {
        if (day < start || day > end) return false;
        if ((day - start) % interval !== 0) return false;
        return !selected.size || selected.has(partsOf(day).weekday);
    };
}

export function countOccurrences(rec, from, to) {
    const start = toDayNumber(rec?.Blackout_Date__c);
    if (start === null) return 0;
    const matches = occurrenceMatcher(rec);
    let count = 0;
    for (let day = Math.max(from, start); day <= to; day++) {
        if (matches(day)) count++;
    }
    return count;
}

export function occursInYear(rec, year) {
    const start = toDayNumber(rec?.Blackout_Date__c);
    if (start === null) return false;
    const matches = occurrenceMatcher(rec);
    const from = Math.max(dayNumberOf(year, 0, 1), start);
    const to = dayNumberOf(year, 11, 31);
    for (let day = from; day <= to; day++) {
        if (matches(day)) return true;
    }
    return false;
}

/** Monday-first grid of whole weeks covering the month. */
export function monthGrid(year, monthIndex) {
    const first = dayNumberOf(year, monthIndex, 1);
    const last = dayNumberOf(year, monthIndex, daysInMonth(year, monthIndex));
    const offset = (partsOf(first).weekday + 6) % 7;
    const gridStart = first - offset;
    const weeks = Math.ceil((last - gridStart + 1) / 7);
    const rows = [];
    for (let w = 0; w < weeks; w++) {
        const row = [];
        for (let d = 0; d < 7; d++) row.push(gridStart + w * 7 + d);
        rows.push(row);
    }
    return rows;
}
