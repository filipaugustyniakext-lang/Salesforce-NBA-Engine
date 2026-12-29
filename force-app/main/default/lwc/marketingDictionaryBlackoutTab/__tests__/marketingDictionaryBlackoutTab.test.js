import { createElement } from 'lwc';
import MarketingDictionaryBlackoutTab from 'c/marketingDictionaryBlackoutTab';
import getBlackoutWindows from '@salesforce/apex/MarketingDictionaryManagerController.getBlackoutWindows';
import saveBlackoutWindow from '@salesforce/apex/MarketingDictionaryManagerController.saveBlackoutWindow';
import getChannelDictionaryRecords from '@salesforce/apex/MarketingDictionaryController.getChannelDictionaryRecords';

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
    for (let i = 0; i < 8; i++) await Promise.resolve();
};
const all = (element, selector) => Array.from(element.shadowRoot.querySelectorAll(selector));
const q = (element, selector) => element.shadowRoot.querySelector(selector);

const records = [
    {
        Id: '1', Name: 'New Year', Blackout_Date__c: '2026-01-01', Blackout_End_Date__c: null,
        Blackout_Type__c: 'Public Holiday', Is_Recurring_Annually__c: true,
        Description__c: 'Holiday', Assigned_Channels__c: 'Email',
        Schedule_Frequency__c: 'Monthly', Schedule_Interval__c: 12, Schedule_Start_Time__c: '00:00:00.000',
        Schedule_Days_Of_Week__c: null, Schedule_Monthly_Mode__c: 'OnDay', Schedule_Month_Day__c: 1,
        Schedule_End_Type__c: 'Never'
    },
    {
        Id: '2', Name: 'Maintenance', Blackout_Date__c: '2026-03-15', Blackout_End_Date__c: '2026-03-16',
        Blackout_Type__c: 'Maintenance Window', Is_Recurring_Annually__c: false,
        Description__c: 'Once', Assigned_Channels__c: 'Email;Push'
    }
];

async function mount(data = records) {
    const element = createElement('c-marketing-dictionary-blackout-tab', { is: MarketingDictionaryBlackoutTab });
    document.body.appendChild(element);
    getBlackoutWindows.emit(data);
    getChannelDictionaryRecords.emit([{ Id: 'c1', Name: 'Email', Is_Active__c: true, Channel_Icon__c: 'utility:email' }]);
    await flush();
    return element;
}

describe('c-marketing-dictionary-blackout-tab', () => {
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.clearAllMocks();
    });

    it('uses Blockout Windows labelling on the main tab content', async () => {
        const element = await mount();
        expect(q(element, 'h2').textContent).toContain('Blockout Windows');
        expect(all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date')).toBeTruthy();
    });

    it('shows Recurring and One-Time tabs with counts, Recurring first', async () => {
        const element = await mount();
        const tabs = all(element, 'a[role="tab"]');
        expect(tabs.map(tab => tab.textContent.replace(/\s+/g, '').trim())).toEqual([
            'Recurring1',
            'One-Time1'
        ]);
        expect(tabs[0].getAttribute('aria-selected')).toBe('true');
        expect(element.shadowRoot.textContent).toContain('New Year');
        expect(element.shadowRoot.textContent).toContain('Every 12 months on day 1');
        expect(element.shadowRoot.textContent).not.toContain('Maintenance');
        expect(all(element, 'th').map(th => th.textContent.trim()).join(' ')).not.toContain('Recurring');
    });

    it('switches to One-Time and shows only non-recurring rows', async () => {
        const element = await mount();
        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        expect(element.shadowRoot.textContent).toContain('Maintenance');
        expect(element.shadowRoot.textContent).not.toContain('New Year');
        expect(q(element, 'p.slds-text-body_small.slds-text-color_weak.slds-m-top_x-small').textContent)
            .toContain('1 one-time date');
    });

    it('opens the Publish Schedule form from Recurring, and a date range form from One-Time', async () => {
        const element = await mount();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        expect(q(element, '.bo-schedule')).not.toBeNull();
        expect(q(element, 'section.slds-modal').classList.contains('slds-modal_medium')).toBe(true);
        expect(element.shadowRoot.textContent).toContain('Publish Schedule');
        expect(element.shadowRoot.textContent).toContain('Scheduled Day(s)');
        expect(q(element, 'lightning-button-group.bo-day-button-group')).not.toBeNull();
        expect(all(element, 'lightning-button-group.bo-day-button-group lightning-button')).toHaveLength(7);
        all(element, 'lightning-button').find(btn => btn.label === 'Cancel').click();
        await flush();

        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        expect(q(element, '.bo-schedule')).toBeNull();
        expect(q(element, 'lightning-input[data-field="Blackout_Date__c"]')).not.toBeNull();
    });

    it('switches Frequency to Monthly and shows On day controls', async () => {
        const element = await mount();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        all(element, 'button[data-frequency="Monthly"]').find(Boolean).click();
        await flush();
        expect(element.shadowRoot.textContent).toContain('Month(s)');
        expect(element.shadowRoot.textContent).not.toContain('Scheduled Day(s)');
        expect(q(element, 'lightning-radio-group.bo-monthly-mode')).not.toBeNull();
        expect(q(element, 'lightning-combobox.bo-month-day')).not.toBeNull();
    });

    it('after saving from the One-Time tab, stays on One-Time', async () => {
        saveBlackoutWindow.mockResolvedValue('3');
        const element = await mount();
        all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').click();
        await flush();
        all(element, 'lightning-button').find(btn => btn.label === 'Add Blockout Date').click();
        await flush();
        const name = q(element, 'lightning-input[data-field="Name"]');
        name.value = 'Ad hoc';
        Object.defineProperty(name, 'dataset', { configurable: true, get: () => ({ field: 'Name' }) });
        name.dispatchEvent(new CustomEvent('change'));
        const start = q(element, 'lightning-input[data-field="Blackout_Date__c"]');
        start.value = '2026-06-01';
        Object.defineProperty(start, 'dataset', { configurable: true, get: () => ({ field: 'Blackout_Date__c' }) });
        start.dispatchEvent(new CustomEvent('change'));
        await flush();
        all(element, '.slds-modal__footer lightning-button').find(btn => btn.label === 'Save').click();
        await flush();
        expect(saveBlackoutWindow).toHaveBeenCalled();
        expect(saveBlackoutWindow.mock.calls[0][0].record.Is_Recurring_Annually__c).toBe(false);
        expect(all(element, 'a[role="tab"]').find(tab => tab.title === 'One-Time').getAttribute('aria-selected')).toBe('true');
    });
});

const change = (el, value) => el.dispatchEvent(new CustomEvent('change', { detail: { value } }));
const button = (element, label) => all(element, 'lightning-button').find(btn => btn.label === label);
const filter = (element, name) => q(element, `lightning-combobox[data-filter="${name}"]`);

describe('c-marketing-dictionary-blackout-tab filters and calendar', () => {
    beforeEach(() => {
        jest.useFakeTimers({ now: new Date(2026, 2, 10, 12), doNotFake: ['nextTick', 'queueMicrotask', 'setTimeout', 'setImmediate', 'clearTimeout'] });
    });
    afterEach(() => {
        while (document.body.firstChild) document.body.removeChild(document.body.firstChild);
        jest.useRealTimers();
        jest.clearAllMocks();
    });

    const day = (element, iso) => q(element, `.bo-cal-day[data-date="${iso}"]`);
    const eventsOn = (element, iso) => Array.from(day(element, iso).querySelectorAll('.bo-cal-event')).map(e => e.textContent.trim());

    async function openCalendar(data) {
        const element = await mount(data);
        change(q(element, '.bo-view-toggle'), 'calendar');
        await flush();
        return element;
    }

    it('filters the table by channel, type, year and description search, and clears filters', async () => {
        const element = await mount();
        change(filter(element, 'channel'), 'Push');
        await flush();
        expect(element.shadowRoot.textContent).toContain('No recurring blockout dates match the selected filters.');
        button(element, 'Clear').click();
        await flush();
        expect(filter(element, 'channel').value).toBe('all');
        expect(all(element, 'tbody tr')).toHaveLength(1);

        change(filter(element, 'type'), 'Other');
        await flush();
        expect(all(element, 'tbody tr')).toHaveLength(0);
        change(filter(element, 'type'), 'Public Holiday');
        change(filter(element, 'year'), '2027');
        await flush();
        expect(all(element, 'tbody tr')).toHaveLength(1);

        const search = q(element, '.bo-search-input');
        search.value = 'holiday';
        search.dispatchEvent(new CustomEvent('change'));
        await flush();
        expect(all(element, 'tbody tr')).toHaveLength(1);
    });

    it('keeps the schedule filter and list tabs in step', async () => {
        const element = await mount();
        change(filter(element, 'schedule'), 'One-Time');
        await flush();
        expect(q(element, 'a[title="One-Time"]').getAttribute('aria-selected')).toBe('true');
        expect(element.shadowRoot.textContent).toContain('Maintenance');
        q(element, 'a[title="Recurring"]').click();
        await flush();
        expect(filter(element, 'schedule').value).toBe('all');
        expect(element.shadowRoot.textContent).toContain('New Year');
    });

    it('shows summary cards', async () => {
        const element = await mount();
        const value = key => q(element, `[data-kpi="${key}"] .bo-kpi__value`).textContent;
        expect(value('total')).toBe('2');
        expect(value('upcoming')).toBe('2');
        expect(value('year')).toBe('4');
        expect(value('channels')).toBe('2');
    });

    it('combines every listed year when Cal Year is All', async () => {
        const element = await mount();
        const value = () => q(element, '[data-kpi="year"] .bo-kpi__value').textContent;
        const label = () => q(element, '[data-kpi="year"] .bo-kpi__label').textContent;
        expect(label()).toBe('Calendar Years 2026–2027');
        expect(value()).toBe('4');

        change(filter(element, 'year'), '2027');
        await flush();
        expect(label()).toBe('Calendar Year 2027');
        expect(value()).toBe('1');
        change(filter(element, 'year'), '2026');
        await flush();
        expect(value()).toBe('3');
        change(filter(element, 'year'), 'all');
        await flush();
        expect(value()).toBe('4');

        change(q(element, '.bo-view-toggle'), 'calendar');
        change(filter(element, 'year'), '2027');
        await flush();
        expect(value()).toBe('1');
        button(element, 'Clear').click();
        await flush();
        expect(value()).toBe('4');
    });

    it('renders a Monday-first calendar with one-time and recurring occurrences', async () => {
        const element = await openCalendar();
        expect(q(element, '.bo-cal-title').textContent).toBe('March 2026');
        expect(q(element, '.bo-cal-weekday').textContent).toBe('Mon');
        expect(q(element, '.bo-cal-day').dataset.date).toBe('2026-02-23');
        expect(day(element, '2026-03-10').classList.contains('bo-cal-day_today')).toBe(true);
        expect(day(element, '2026-03-14').classList.contains('bo-cal-day_weekend')).toBe(true);
        expect(eventsOn(element, '2026-03-15')).toEqual(['Maintenance']);
        expect(eventsOn(element, '2026-03-16')).toEqual(['Maintenance']);
        expect(eventsOn(element, '2026-03-17')).toEqual([]);
        expect(q(element, 'a[role="tab"]')).toBeNull();

        change(filter(element, 'year'), '2027');
        await flush();
        expect(q(element, '.bo-cal-title').textContent).toBe('March 2027');
        button(element, 'Prev').click();
        button(element, 'Prev').click();
        await flush();
        expect(q(element, '.bo-cal-title').textContent).toBe('January 2027');
        expect(eventsOn(element, '2027-01-01')).toEqual(['New Year']);
        button(element, 'Prev').click();
        await flush();
        expect(filter(element, 'year').value).toBe('2026');
        button(element, 'Today').click();
        await flush();
        expect(q(element, '.bo-cal-title').textContent).toBe('March 2026');
    });

    it('adds a blockout from a calendar day and can switch it to recurring', async () => {
        const element = await openCalendar();
        day(element, '2026-03-12').click();
        await flush();
        expect(q(element, 'lightning-input[data-field="Blackout_Date__c"]').value).toBe('2026-03-12');
        expect(q(element, '.bo-schedule')).toBeNull();
        expect(all(element, '.channel-btn-active')).toHaveLength(1);
        change(q(element, '.bo-kind-toggle'), 'recurring');
        await flush();
        expect(q(element, '.bo-schedule')).not.toBeNull();
        expect(q(element, 'lightning-button[data-day="Thursday"]').variant).toBe('brand');
    });

    it('edits and deletes from a calendar badge', async () => {
        const element = await openCalendar();
        day(element, '2026-03-15').querySelector('.bo-cal-event').click();
        await flush();
        expect(q(element, '.slds-modal__title').textContent).toBe('Edit Blockout');
        expect(q(element, '.bo-kind-toggle')).toBeNull();
        q(element, '.bo-modal-delete').click();
        await flush();
        expect(q(element, 'section[role="alertdialog"]').textContent).toContain('Maintenance');
    });

    it('collapses busy days behind a more link', async () => {
        const many = [1, 2, 3, 4, 5].map(i => ({ ...records[1], Id: `m${i}`, Name: `Item ${i}` }));
        const element = await openCalendar(many);
        expect(eventsOn(element, '2026-03-15')).toHaveLength(3);
        const more = day(element, '2026-03-15').querySelector('.bo-cal-more');
        expect(more.textContent).toBe('+2 more');
        more.click();
        await flush();
        expect(eventsOn(element, '2026-03-15')).toHaveLength(5);
        expect(q(element, 'section.slds-modal')).toBeNull();
    });
});
