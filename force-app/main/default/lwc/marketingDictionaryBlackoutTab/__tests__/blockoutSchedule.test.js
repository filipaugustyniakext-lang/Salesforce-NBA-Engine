import { countOccurrences, occurrenceMatcher, occursInYear, toDayNumber, toIso } from '../blockoutSchedule';

const on = (rec, iso) => occurrenceMatcher(rec)(toDayNumber(iso));
const base = { Is_Recurring_Annually__c: true, Schedule_Interval__c: 1, Schedule_End_Type__c: 'Never' };

describe('blockoutSchedule', () => {
    it('round-trips ISO dates', () => {
        expect(toIso(toDayNumber('2028-02-29'))).toBe('2028-02-29');
    });

    it('expands one-time ranges inclusively', () => {
        const rec = { Blackout_Date__c: '2026-12-30', Blackout_End_Date__c: '2027-01-02' };
        expect(on(rec, '2026-12-29')).toBe(false);
        expect(on(rec, '2027-01-02')).toBe(true);
        expect(on(rec, '2027-01-03')).toBe(false);
        expect(occursInYear(rec, 2027)).toBe(true);
        expect(occursInYear(rec, 2028)).toBe(false);
    });

    it('expands daily schedules with an interval and weekdays', () => {
        const rec = { ...base, Blackout_Date__c: '2026-03-02', Schedule_Frequency__c: 'Daily', Schedule_Interval__c: 2, Schedule_Days_Of_Week__c: 'Monday;Tuesday;Wednesday' };
        expect(on(rec, '2026-03-02')).toBe(true);
        expect(on(rec, '2026-03-03')).toBe(false);
        expect(on(rec, '2026-03-04')).toBe(true);
        expect(on(rec, '2026-03-06')).toBe(false);
    });

    it('expands weekly schedules and honours the end date', () => {
        const rec = {
            ...base, Blackout_Date__c: '2026-03-04', Schedule_Frequency__c: 'Weekly', Schedule_Interval__c: 2,
            Schedule_Days_Of_Week__c: 'Monday;Friday', Schedule_End_Type__c: 'OnDate', Blackout_End_Date__c: '2026-03-20'
        };
        expect(on(rec, '2026-03-02')).toBe(false);
        expect(on(rec, '2026-03-06')).toBe(true);
        expect(on(rec, '2026-03-13')).toBe(false);
        expect(on(rec, '2026-03-16')).toBe(true);
        expect(on(rec, '2026-03-20')).toBe(true);
        expect(on(rec, '2026-03-30')).toBe(false);
    });

    it('expands monthly schedules, including short months and last day', () => {
        const rec = { ...base, Blackout_Date__c: '2026-01-31', Schedule_Frequency__c: 'Monthly', Schedule_Monthly_Mode__c: 'OnDay', Schedule_Month_Day__c: 31 };
        expect(on(rec, '2026-02-28')).toBe(true);
        expect(on(rec, '2026-03-31')).toBe(true);
        const last = { ...rec, Schedule_Monthly_Mode__c: 'LastDay', Schedule_Interval__c: 3 };
        expect(on(last, '2026-04-30')).toBe(true);
        expect(on(last, '2026-02-28')).toBe(false);
    });

    it('treats legacy recurring records as annual', () => {
        const rec = { Is_Recurring_Annually__c: true, Blackout_Date__c: '2025-05-01' };
        expect(on(rec, '2027-05-01')).toBe(true);
        expect(countOccurrences(rec, toDayNumber('2026-01-01'), toDayNumber('2026-12-31'))).toBe(1);
    });
});
