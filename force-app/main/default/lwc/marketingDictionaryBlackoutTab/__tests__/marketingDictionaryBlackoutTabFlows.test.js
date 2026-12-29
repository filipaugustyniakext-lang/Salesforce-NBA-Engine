import { createElement } from 'lwc';
import MarketingDictionaryBlackoutTab from 'c/marketingDictionaryBlackoutTab';
import { refreshApex } from '@salesforce/apex';
import getBlackoutWindows from '@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows';
import saveBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow';
import deleteBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutWindow';
import getChannelDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords';

jest.mock('@salesforce/apex', () => ({ refreshApex: jest.fn(() => Promise.resolve()) }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryManagerController.deleteBlackoutWindow', () => ({ default: jest.fn() }), { virtual: true });
jest.mock('@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords', () => {
    const { createApexTestWireAdapter } = require('@salesforce/sfdx-lwc-jest');
    return { default: createApexTestWireAdapter(jest.fn()) };
}, { virtual: true });

const flush = async () => {
    for (let i = 0; i < 10; i++) await Promise.resolve();
};
const all = (el, sel) => Array.from(el.shadowRoot.querySelectorAll(sel));
const q = (el, sel) => el.shadowRoot.querySelector(sel);
const button = (el, label) => all(el, 'lightning-button').find(b => b.label === label);
const text = (el) => el.shadowRoot.textContent;
const pick = (target, value) => target.dispatchEvent(new CustomEvent('change', { detail: { value } }));
const filter = (el, name) => q(el, `lightning-combobox[data-filter="${name}"]`);
const field = (el, name) => q(el, `[data-field="${name}"]`);
const setField = (el, name, value) => {
    const input = field(el, name);
    input.value = value;
    input.dispatchEvent(new CustomEvent('change', { detail: { value } }));
};
const rowNames = (el) => all(el, 'tbody .vid-row span').map(s => s.textContent);
const day = (el, iso) => q(el, `.bo-cal-day[data-date="${iso}"]`);
const eventsOn = (el, iso) => Array.from(day(el, iso).querySelectorAll('.bo-cal-event')).map(e => e.textContent.trim());
const modalAction = (el, label) => all(el, '.slds-modal__footer lightning-button').find(b => b.label === label);

const channels = [
    { Id: 'c1', Name: 'Email', Is_Active__c: true, Channel_Icon__c: 'utility:email' },
    { Id: 'c2', Name: 'SMS', Is_Active__c: true },
    { Id: 'c3', Name: 'Push', Is_Active__c: false }
];

const recurring = (Id, Name, extra) => ({
    Id, Name, Blackout_Date__c: '2026-03-02', Blackout_Type__c: 'Public Holiday',
    Is_Recurring_Annually__c: true, Assigned_Channels__c: 'Email',
    Schedule_Frequency__c: 'Weekly', Schedule_Interval__c: 1, Schedule_Start_Time__c: '00:00:00.000',
    Schedule_Days_Of_Week__c: 'Monday', Schedule_End_Type__c: 'Never', ...extra
});
const oneTime = (Id, Name, extra) => ({
    Id, Name, Blackout_Date__c: '2026-03-12', Blackout_Type__c: 'Maintenance Window',
    Is_Recurring_Annually__c: false, Assigned_Channels__c: 'SMS', ...extra
});

async function mount(data, catalogue = channels) {
    const el = createElement('c-marketing-dictionary-blackout-tab', { is: MarketingDictionaryBlackoutTab });
    el.toasts = [];
    el.addEventListener('lightning__showtoast', e => el.toasts.push(e.detail));
    document.body.appendChild(el);
    getBlackoutWindows.emit(data);
    getChannelDictionaryRecords.emit(catalogue);
    await flush();
    return el;
}

async function showCalendar(el) {
    pick(q(el, '.bo-view-toggle'), 'calendar');
    await flush();
}

describe('Blockout Windows flows', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: new Date(2026, 2, 10, 12), doNotFake: ['nextTick', 'queueMicrotask', 'setTimeout', 'setImmediate', 'clearTimeout'] });
        refreshApex.mockImplementation(() => Promise.resolve());
    });
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.useRealTimers();
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    describe('filters', () => {
        const data = [
            recurring('r1', 'Alpha'),
            recurring('r2', 'Bravo', { Schedule_Frequency__c: 'Daily', Schedule_Days_Of_Week__c: 'Thursday', Blackout_Type__c: 'Other', Assigned_Channels__c: 'SMS' }),
            oneTime('o1', 'Charlie', { Description__c: 'Server patch' })
        ];

        it('narrows by frequency and reports the filtered count', async () => {
            const el = await mount(data);
            pick(filter(el, 'schedule'), 'Daily');
            await flush();
            expect(rowNames(el)).toEqual(['Bravo']);
            expect(text(el)).toContain('Showing 1 of 2 recurring matching the selected filters');
            pick(filter(el, 'schedule'), 'Recurring');
            await flush();
            expect(rowNames(el)).toEqual(['Alpha', 'Bravo']);
            pick(filter(el, 'schedule'), '');
            await flush();
            expect(filter(el, 'schedule').value).toBe('all');
        });

        it('reports search results and empty search matches', async () => {
            const el = await mount(data);
            const search = q(el, '.bo-search-input');
            search.value = 'alp';
            search.dispatchEvent(new CustomEvent('change'));
            await flush();
            expect(text(el)).toContain('Showing 1 of 2 recurring matching "alp"');
            search.value = 'zzz';
            search.dispatchEvent(new CustomEvent('change'));
            await flush();
            expect(text(el)).toContain('No recurring blockout dates match "zzz".');
            search.value = '';
            search.dispatchEvent(new CustomEvent('change'));
            await flush();
            expect(button(el, 'Clear').disabled).toBe(true);
        });

        it('applies the same filters to the calendar', async () => {
            const el = await mount(data);
            await showCalendar(el);
            expect(eventsOn(el, '2026-03-12')).toEqual(['Bravo', 'Charlie']);
            pick(filter(el, 'channel'), 'Email');
            await flush();
            expect(eventsOn(el, '2026-03-12')).toEqual([]);
            expect(eventsOn(el, '2026-03-09')).toEqual(['Alpha']);
            pick(filter(el, 'channel'), 'all');
            pick(filter(el, 'type'), 'Maintenance Window');
            await flush();
            expect(q(el, '.bo-cal-summary').textContent).toBe('1 blockout day in March 2026');
            pick(filter(el, 'type'), 'all');
            pick(filter(el, 'schedule'), 'One-Time');
            await flush();
            pick(q(el, '.bo-view-toggle'), 'table');
            await flush();
            expect(rowNames(el)).toEqual(['Charlie']);
        });

        it('lists catalogue and record channels and keeps a selected channel', async () => {
            const el = await mount([oneTime('o1', 'Legacy', { Assigned_Channels__c: 'Fax' })]);
            expect(filter(el, 'channel').options.map(o => o.value)).toEqual(['all', 'Email', 'Fax', 'Push', 'SMS']);
            pick(filter(el, 'channel'), 'Fax');
            await flush();
            getBlackoutWindows.emit([]);
            await flush();
            expect(filter(el, 'channel').options.map(o => o.value)).toContain('Fax');
        });

        it('keeps a year reached through calendar navigation in the year list', async () => {
            const el = await mount([oneTime('o1', 'Future', { Blackout_Date__c: '2027-12-30', Blackout_End_Date__c: '2027-12-31' })]);
            await showCalendar(el);
            pick(filter(el, 'year'), '2027');
            await flush();
            for (let i = 0; i < 10; i++) button(el, 'Next').click();
            await flush();
            expect(q(el, '.bo-cal-title').textContent).toBe('January 2028');
            expect(filter(el, 'year').options.map(o => o.value)).toEqual(['all', '2026', '2027', '2028']);
        });
    });

    describe('calendar', () => {
        it('shows start times, type tones and tooltips on badges', async () => {
            const el = await mount([
                recurring('r1', 'Afternoon', { Schedule_Start_Time__c: 14 * 3600000, Description__c: 'Quiet' }),
                oneTime('o1', 'Unknown', { Blackout_Date__c: '2026-03-09', Blackout_Type__c: 'Custom', Assigned_Channels__c: '' })
            ]);
            await showCalendar(el);
            const badges = day(el, '2026-03-09').querySelectorAll('.bo-cal-event');
            expect(badges[0].textContent.trim()).toBe('2:00 PM Afternoon');
            expect(badges[0].title).toContain('Channels: Email');
            expect(badges[0].title).toContain('Quiet');
            expect(badges[0].classList.contains('bo-tone_holiday')).toBe(true);
            expect(badges[1].classList.contains('bo-tone_other')).toBe(true);
            expect(badges[1].title).not.toContain('Channels');
        });

        it('collapses an expanded day again', async () => {
            const el = await mount([1, 2, 3, 4].map(i => oneTime(`o${i}`, `Item ${i}`)));
            await showCalendar(el);
            day(el, '2026-03-12').querySelector('.bo-cal-more').click();
            await flush();
            day(el, '2026-03-12').querySelector('.bo-cal-more').click();
            await flush();
            expect(eventsOn(el, '2026-03-12')).toHaveLength(3);
        });

        it('opens a new blockout from the day number and from the header', async () => {
            const el = await mount([]);
            await showCalendar(el);
            day(el, '2026-03-20').querySelector('.bo-cal-daynum').click();
            await flush();
            expect(field(el, 'Blackout_Date__c').value).toBe('2026-03-20');
            button(el, 'Cancel').click();
            await flush();

            button(el, 'Add Blockout Date').click();
            await flush();
            expect(q(el, '.bo-kind-toggle').value).toBe('oneTime');
            setField(el, 'Name', 'Kept');
            await flush();
            pick(q(el, '.bo-kind-toggle'), 'recurring');
            await flush();
            expect(field(el, 'Name').value).toBe('Kept');
            expect(q(el, 'lightning-button[data-day="Monday"]').variant).toBe('brand');
            pick(q(el, '.bo-kind-toggle'), 'oneTime');
            await flush();
            expect(q(el, '.bo-schedule')).toBeNull();
            button(el, 'Cancel').click();
            await flush();

            pick(filter(el, 'schedule'), 'Weekly');
            await flush();
            button(el, 'Add Blockout Date').click();
            await flush();
            expect(q(el, '.bo-kind-toggle').value).toBe('recurring');
        });
    });

    describe('table', () => {
        it('summarises each schedule type', async () => {
            const el = await mount([
                recurring('1', 'A', { Schedule_Frequency__c: 'Daily', Schedule_Start_Time__c: '09:30' }),
                recurring('2', 'B', { Schedule_Frequency__c: 'Daily', Schedule_Interval__c: 2, Schedule_Days_Of_Week__c: null, Schedule_Start_Time__c: '10:00:00' }),
                recurring('3', 'C', { Schedule_Interval__c: 2, Schedule_Days_Of_Week__c: null, Schedule_Start_Time__c: null }),
                recurring('4', 'D', { Schedule_Frequency__c: 'Monthly', Schedule_Monthly_Mode__c: 'LastDay', Schedule_End_Type__c: 'OnDate', Blackout_End_Date__c: '2026-05-22' }),
                recurring('5', 'E', { Schedule_Frequency__c: null, Schedule_Interval__c: null, Blackout_Date__c: '2026-03-23' }),
                recurring('6', 'F', { Schedule_Frequency__c: 'Yearly', Blackout_Date__c: '2026-03-21' }),
                recurring('7', 'G', { Schedule_Frequency__c: 'Yearly', Blackout_Date__c: null }),
                recurring('8', 'H', { Schedule_Frequency__c: 'Monthly', Schedule_Monthly_Mode__c: null, Blackout_Date__c: null, Assigned_Channels__c: 'A;B;C;D;E' })
            ]);
            const body = text(el);
            expect(body).toContain('Daily on Mon at 9:30 AM');
            expect(body).toContain('Every 2 days at 10:00 AM');
            expect(body).toContain('Every 2 weeks, from Mar 2nd 2026');
            expect(body).toContain('Monthly on the last day at 12:00 AM, from Mar 2nd 2026, until May 22nd 2026');
            expect(body).toContain('Every 12 months on day 23');
            expect(body).toContain('Annually on Mar 21');
            expect(body).toContain('Recurring at 12:00 AM');
            expect(body).toContain('A, B, C +2');
        });

        it('sorts by column and toggles direction', async () => {
            const el = await mount([
                recurring('1', 'beta', { Blackout_Date__c: '2026-01-01' }),
                recurring('2', 'Alpha', { Blackout_Date__c: '2026-02-01', Assigned_Channels__c: null }),
                recurring('3', 'Gamma', { Blackout_Date__c: '2026-02-01' })
            ]);
            expect(rowNames(el)).toEqual(['beta', 'Alpha', 'Gamma']);
            expect(text(el)).toContain('—');
            q(el, 'th[data-col="Name"]').click();
            await flush();
            expect(rowNames(el)).toEqual(['Alpha', 'beta', 'Gamma']);
            q(el, 'th[data-col="Name"]').click();
            await flush();
            expect(rowNames(el)).toEqual(['Gamma', 'beta', 'Alpha']);
            expect(q(el, 'th[data-col="Name"] lightning-icon').iconName).toBe('utility:arrowdown');
        });

        it('shows empty states for both lists', async () => {
            const el = await mount([]);
            expect(text(el)).toContain('No recurring blockout dates defined.');
            q(el, 'a[title="One-Time"]').click();
            await flush();
            expect(text(el)).toContain('No one-time blockout dates defined.');
        });

        it('refreshes and reports refresh and load errors', async () => {
            const el = await mount([]);
            button(el, 'Refresh').click();
            await flush();
            expect(refreshApex).toHaveBeenCalledTimes(1);
            refreshApex.mockRejectedValueOnce({ body: { message: 'Offline' } });
            button(el, 'Refresh').click();
            await flush();
            refreshApex.mockRejectedValueOnce(new Error('x'));
            button(el, 'Refresh').click();
            await flush();
            getBlackoutWindows.error();
            await flush();
            expect(el.toasts.map(t => t.message)).toEqual(['Offline', 'Refresh failed.', 'Failed to load blockout dates.']);
            expect(q(el, '.bo-loading')).toBeNull();
        });
    });

    describe('editor', () => {
        const edit = async (el, id) => {
            all(el, 'lightning-button-icon').find(b => b.dataset.id === id && b.alternativeText === 'Edit').click();
            await flush();
        };

        it('normalises legacy and partial recurring records', async () => {
            const el = await mount([
                recurring('1', 'Legacy', { Schedule_Frequency__c: null, Schedule_Interval__c: null, Schedule_Start_Time__c: null, Blackout_End_Date__c: '2028-01-01' }),
                recurring('2', 'Legacy open', { Schedule_Frequency__c: null, Blackout_Date__c: null }),
                recurring('3', 'Monthly', { Schedule_Frequency__c: 'Monthly', Schedule_Monthly_Mode__c: null, Schedule_Month_Day__c: null, Schedule_Interval__c: null, Schedule_End_Type__c: null }),
                recurring('4', 'Monthly open', { Schedule_Frequency__c: 'Monthly', Schedule_Month_Day__c: null, Blackout_Date__c: null }),
                recurring('5', 'Weekly', { Schedule_Days_Of_Week__c: null })
            ]);
            await edit(el, '1');
            expect(q(el, '.bo-stepper__input').value).toBe('12');
            expect(q(el, '.bo-month-day').value).toBe('2');
            expect(field(el, 'Blackout_End_Date__c').value).toBe('2028-01-01');
            expect(field(el, 'Schedule_Start_Time__c').value).toBe('00:00:00.000');
            await edit(el, '2');
            expect(q(el, '.bo-month-day').value).toBe('1');
            expect(field(el, 'Schedule_End_Type__c').value).toBe('Never');
            await edit(el, '3');
            expect(q(el, '.bo-month-day').value).toBe('2');
            expect(q(el, '.bo-stepper__input').value).toBe('1');
            await edit(el, '4');
            expect(q(el, '.bo-month-day').value).toBe('1');
            await edit(el, '5');
            expect(q(el, 'lightning-button[data-day="Monday"]').variant).toBe('brand');
        });

        it('edits and saves a recurring schedule', async () => {
            saveBlackoutWindow.mockResolvedValue('r1');
            const el = await mount([recurring('r1', 'Weekly one')]);
            await edit(el, 'r1');
            q(el, '[data-delta="1"]').click();
            q(el, '[data-delta="1"]').click();
            q(el, '[data-delta="-1"]').click();
            await flush();
            const interval = q(el, '.bo-stepper__input');
            expect(interval.value).toBe('2');
            interval.value = '0';
            interval.dispatchEvent(new CustomEvent('change'));
            await flush();
            expect(interval.value).toBe('1');
            interval.value = '3';
            interval.dispatchEvent(new CustomEvent('change'));

            q(el, 'lightning-button[data-day="Friday"]').click();
            await flush();
            q(el, 'lightning-button[data-day="Monday"]').click();
            await flush();
            expect(q(el, 'lightning-button[data-day="Monday"]').variant).toBe('neutral');

            setField(el, 'Schedule_Start_Time__c', '08:15');
            setField(el, 'Schedule_End_Type__c', 'OnDate');
            await flush();
            setField(el, 'Blackout_End_Date__c', '2026-12-31');
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            expect(saveBlackoutWindow.mock.calls[0][0].record).toMatchObject({
                Schedule_Interval__c: 3,
                Schedule_Days_Of_Week__c: 'Friday',
                Schedule_Start_Time__c: '08:15:00.000',
                Blackout_End_Date__c: '2026-12-31',
                Assigned_Channels__c: 'Email;Push'
            });
            expect(q(el, 'section.slds-modal')).toBeNull();
        });

        it('switches frequencies and monthly modes', async () => {
            const el = await mount([recurring('r1', 'Switch', { Schedule_End_Type__c: 'OnDate', Blackout_End_Date__c: '2026-12-31' })]);
            await edit(el, 'r1');
            q(el, '[data-frequency="Daily"]').click();
            await flush();
            expect(text(el)).toContain('Day(s)');
            q(el, '[data-frequency="Monthly"]').click();
            await flush();
            expect(q(el, '.bo-month-day').value).toBe('2');
            pick(q(el, '.bo-month-day'), '15');
            await flush();
            expect(q(el, '.bo-month-day').value).toBe('15');
            pick(q(el, '.bo-monthly-mode'), 'LastDay');
            await flush();
            expect(q(el, '.bo-month-day')).toBeNull();
            pick(q(el, '.bo-monthly-mode'), 'OnDay');
            await flush();
            expect(q(el, '.bo-month-day').value).toBe('2');
            q(el, '[data-frequency="Weekly"]').click();
            await flush();
            expect(q(el, 'lightning-button[data-day="Monday"]').variant).toBe('brand');
            setField(el, 'Schedule_Start_Time__c', '07:00');
            await flush();
            setField(el, 'Schedule_End_Type__c', 'Never');
            setField(el, 'Schedule_Start_Time__c', '');
            await flush();
            expect(field(el, 'Blackout_End_Date__c')).toBeNull();
            expect(field(el, 'Schedule_Start_Time__c').value).toBe('00:00:00.000');
        });

        it('validates required schedule fields', async () => {
            const el = await mount([]);
            button(el, 'Add Blockout Date').click();
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            setField(el, 'Name', 'New');
            setField(el, 'Blackout_Date__c', '2026-04-01');
            q(el, 'lightning-button[data-day="Monday"]').click();
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            q(el, 'lightning-button[data-day="Monday"]').click();
            setField(el, 'Schedule_End_Type__c', 'OnDate');
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            expect(el.toasts.map(t => t.message)).toEqual([
                'Name and Start Date are required.',
                'Select at least one scheduled day.',
                'End date is required when End is On.'
            ]);
            expect(saveBlackoutWindow).not.toHaveBeenCalled();
        });

        it('validates one-time ranges and reports save failures', async () => {
            const el = await mount([oneTime('o1', 'Once')]);
            q(el, 'a[title="One-Time"]').click();
            await flush();
            await edit(el, 'o1');
            setField(el, 'Blackout_End_Date__c', '2026-03-01');
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            setField(el, 'Blackout_End_Date__c', '');
            await flush();
            saveBlackoutWindow.mockRejectedValueOnce({ body: { message: 'Nope' } });
            modalAction(el, 'Save').click();
            await flush();
            saveBlackoutWindow.mockRejectedValueOnce(new Error('x'));
            modalAction(el, 'Save').click();
            await flush();
            expect(el.toasts.map(t => t.message)).toEqual(['End Date must be on or after Start Date.', 'Nope', 'Save failed.']);
        });
    });

    describe('channels', () => {
        const tile = (el, name) => q(el, `.channel-btn[data-value="${name}"]`);
        const selectAll = (el, checked) => {
            const box = q(el, '.custom-master-checkbox');
            box.checked = checked;
            box.dispatchEvent(new CustomEvent('change'));
        };

        it('toggles channels and keeps inactive ones locked', async () => {
            const el = await mount([]);
            button(el, 'Add Blockout Date').click();
            await flush();
            expect(tile(el, 'Push').classList.contains('channel-btn-disabled')).toBe(true);
            tile(el, 'Email').click();
            await flush();
            expect(tile(el, 'Email').classList.contains('channel-btn-inactive')).toBe(true);
            expect(q(el, '.custom-master-checkbox').checked).toBe(false);
            tile(el, 'Email').click();
            await flush();
            expect(q(el, '.custom-master-checkbox').checked).toBe(true);
            tile(el, 'Push').dispatchEvent(new CustomEvent('click'));
            await flush();
            expect(tile(el, 'Push').classList.contains('channel-btn-disabled')).toBe(true);
            selectAll(el, false);
            await flush();
            expect(all(el, '.channel-btn-inactive')).toHaveLength(2);
            selectAll(el, true);
            await flush();
            expect(all(el, '.channel-btn-active')).toHaveLength(2);
            el.handleChannelAvailabilityChange('c2', false);
            await flush();
            expect(tile(el, 'SMS').classList.contains('channel-btn-disabled')).toBe(true);
        });

        it('requires a channel and handles a missing catalogue', async () => {
            const el = await mount([], [{ Id: 'c1', Name: 'Email', Is_Active__c: true }]);
            q(el, 'a[title="One-Time"]').click();
            await flush();
            button(el, 'Add Blockout Date').click();
            await flush();
            setField(el, 'Name', 'Solo');
            setField(el, 'Blackout_Date__c', '2026-04-01');
            selectAll(el, false);
            await flush();
            modalAction(el, 'Save').click();
            await flush();
            expect(el.toasts[0].message).toBe('Select at least one channel for this blockout date.');

            getChannelDictionaryRecords.emit(channels);
            await flush();
            expect(all(el, '.channel-btn-active')).toHaveLength(2);
            getChannelDictionaryRecords.emit([]);
            await flush();
            expect(text(el)).toContain('No channels found in the dictionary.');
        });

        it('restores saved channels when the catalogue reloads and logs load errors', async () => {
            const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
            const el = await mount([recurring('r1', 'Saved', { Assigned_Channels__c: 'SMS' })]);
            all(el, 'lightning-button-icon').find(b => b.alternativeText === 'Edit').click();
            await flush();
            getChannelDictionaryRecords.emit(channels);
            await flush();
            expect(tile(el, 'SMS').classList.contains('channel-btn-active')).toBe(true);
            expect(tile(el, 'Email').classList.contains('channel-btn-inactive')).toBe(true);
            getChannelDictionaryRecords.error();
            await flush();
            expect(spy).toHaveBeenCalled();
        });
    });

    describe('delete', () => {
        const askDelete = async (el) => {
            all(el, 'lightning-button-icon').find(b => b.alternativeText === 'Delete').click();
            await flush();
        };

        it('cancels, deletes and reports delete failures', async () => {
            const el = await mount([recurring('r1', 'Gone')]);
            await askDelete(el);
            modalAction(el, 'Cancel').click();
            await flush();
            expect(q(el, 'section[role="alertdialog"]')).toBeNull();

            deleteBlackoutWindow.mockResolvedValueOnce();
            await askDelete(el);
            modalAction(el, 'Delete').click();
            await flush();
            expect(deleteBlackoutWindow).toHaveBeenCalledWith({ recordId: 'r1' });

            deleteBlackoutWindow.mockRejectedValueOnce({ body: { message: 'Locked' } });
            await askDelete(el);
            modalAction(el, 'Delete').click();
            await flush();
            deleteBlackoutWindow.mockRejectedValueOnce(new Error('x'));
            await askDelete(el);
            modalAction(el, 'Delete').click();
            await flush();
            expect(el.toasts.map(t => t.message)).toEqual(['Blockout deleted.', 'Locked', 'Delete failed.']);
        });
    });
});
