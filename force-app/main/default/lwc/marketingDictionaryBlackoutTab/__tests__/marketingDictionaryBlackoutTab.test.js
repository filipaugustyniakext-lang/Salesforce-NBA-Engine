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
